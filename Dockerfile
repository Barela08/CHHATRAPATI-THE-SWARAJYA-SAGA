# syntax=docker/dockerfile:1.7
# ============================================================================
# Swarajya: Rise of the Mavlas — A Product of HackifyPro
# Multi-stage production container (Static Vite/React build + Express/WS shard)
#
# Build (Edge CDN base URL optional at build time):
#   docker build --build-arg VITE_CDN_BASE_PATH=https://cdn.swarajya.example/ -t swarajya-shard:latest .
#
# NOTE: Do NOT pass secrets (SUPABASE_SERVICE_ROLE_KEY, FIREBASE_PRIVATE_KEY,
#       WEBHOOK_SECRET, SUPABASE_POOLER_URL) as Docker build args. Inject them
#       exclusively at runtime via Kubernetes Secrets / Secret Manager.
# ============================================================================

FROM node:22-alpine AS builder
WORKDIR /app

# Install dependencies with deterministic lockfile when present
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install --no-audit --no-fund; fi

# Copy build sources (excludes .env*, .git, tests via .dockerignore)
COPY index.html metadata.json tsconfig.json vite.config.ts ./
COPY src ./src
COPY public* ./

# Optional CDN base path for immutable content-hashed Vite bundles
ARG VITE_CDN_BASE_PATH=/
ARG VITE_CDN_ASSETS_BASE_URL=
ARG VITE_MULTIPLAYER_WS_URL=
ARG VITE_SENTRY_DSN=
ENV VITE_CDN_BASE_PATH=${VITE_CDN_BASE_PATH} \
    VITE_CDN_ASSETS_BASE_URL=${VITE_CDN_ASSETS_BASE_URL} \
    VITE_MULTIPLAYER_WS_URL=${VITE_MULTIPLAYER_WS_URL} \
    VITE_SENTRY_DSN=${VITE_SENTRY_DSN}

RUN npm run build

# Separate clean production dependencies layer
FROM node:22-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev --no-audit --no-fund; fi

# ============================================================================
# Runtime image — non-root, minimal attack surface, Node 22 native TS execution
# ============================================================================
FROM node:22-alpine AS runtime
LABEL org.opencontainers.image.title="Swarajya: Rise of the Mavlas" \
      org.opencontainers.image.vendor="HackifyPro" \
      org.opencontainers.image.description="Authoritative 20Hz WebSocket shard & static SPA runtime"

WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    DRAIN_GRACE_MS=10000 \
    NODE_OPTIONS="--max-old-space-size=512"

# Dedicated unprivileged user/group
RUN addgroup -S swarajya && adduser -S -G swarajya -u 10001 swarajya

COPY --from=prod-deps --chown=swarajya:swarajya /app/node_modules ./node_modules
COPY --from=builder --chown=swarajya:swarajya /app/dist ./dist
COPY --chown=swarajya:swarajya package.json server.ts ./
COPY --chown=swarajya:swarajya server ./server

USER swarajya
EXPOSE 3000

# Kubernetes / Docker health probe aligned to real /api/health endpoint
HEALTHCHECK --interval=15s --timeout=4s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Node 22 executes server.ts directly (strictly import type, no enums/param props)
STOPSIGNAL SIGTERM
CMD ["node", "server.ts"]

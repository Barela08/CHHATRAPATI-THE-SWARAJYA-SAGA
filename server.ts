import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { createHealthHandler } from './server/health';
import { SwarajyaRoomLoop } from './server/roomLoop';
import { createWebhookVerifyHandler, verifyWebhookRequest } from './server/webhooks';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function hasServerEnv(name: string): boolean {
  const val = process.env[name];
  return typeof val === 'string' && val.trim().length > 0;
}

/** Re-exported helper kept compatible with unit tests */
export function verifyWebhookSignature(
  rawBody: Buffer,
  timestampHeader: string | undefined,
  signatureHeader: string | undefined,
  secret: string,
  nowUnixSec = Math.floor(Date.now() / 1000)
) {
  return verifyWebhookRequest(rawBody, timestampHeader, signatureHeader, undefined, secret, nowUnixSec);
}

export async function createAppServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const httpServer = http.createServer(app);
  const roomLoop = new SwarajyaRoomLoop(httpServer, '/ws');

  // Preserve raw body specifically for HMAC-SHA256 webhook verification
  app.post(
    '/api/webhooks/verify',
    express.raw({ type: 'application/json', limit: '256kb' }),
    createWebhookVerifyHandler()
  );

  app.use(express.json({ limit: '256kb' }));

  // Continuous Health Check Endpoint (WS rooms, PgBouncer port 6543, CDN, Sentry)
  app.get('/api/health', createHealthHandler(() => roomLoop.getStats()));

  // Public read-only runtime feature flags
  app.get('/api/feature-flags', (_req: Request, res: Response) => {
    res.json({
      flags: {
        jasoosiStealthMode: true,
        tacticalUndoStack: true,
        authoritativeMultiplayer: true, // Live /ws roomLoop active
        webgpuComputeGrass: false,
        cdnPhotogrammetryStreaming: hasServerEnv('VITE_CDN_ASSETS_BASE_URL'),
        actorVoicePackCdn: false,
        sentryTelemetry: hasServerEnv('VITE_SENTRY_DSN'),
        expandedFortsPreview: true,
      },
      updatedAtIso: new Date().toISOString(),
    });
  });

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h', etag: true }));
    app.use((req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use(async (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  return { app, httpServer, roomLoop };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createAppServer().then(({ httpServer, roomLoop }) => {
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Swarajya HTTP + WebSocket (/ws) server listening on http://localhost:${PORT}`);
    });
    let shuttingDown = false;
    const shutdown = () => {
      if (shuttingDown) return;
      shuttingDown = true;
      const graceMs = isProduction ? Math.max(0, Number(process.env.DRAIN_GRACE_MS || 10000)) : 0;
      roomLoop.beginDrain(1200);
      setTimeout(() => {
        roomLoop.dispose();
        httpServer.close(() => process.exit(0));
      }, graceMs).unref();
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  });
}

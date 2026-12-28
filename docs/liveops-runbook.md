# LiveOps, Multi-Region Scaling & SRE Runbook
**Product:** Swarajya: Rise of the Mavlas (*CHHATRAPATI: THE SWARAJYA SAGA*) — **A Product of HackifyPro**

> **Honesty & Readiness Notice:** This runbook governs production deployment and LiveOps using the repository's real server modules (`server.ts`, `server/roomLoop.ts`, `server/health.ts`, `server/webhooks.ts`), offline fort baker (`scripts/bake-fort.mjs`), and SQL migrations (`supabase/migrations/0001_initial_schema.sql` through `003_security_2fa_flags.sql`). External cloud infrastructure (Edge CDN origin, Kubernetes cluster, PgBouncer pooler, Firebase Auth/Realtime failover, Sentry DSN, and actor-recorded Marathi/Hindi `.ogg` voice packs) requires live credentials stored outside git in a secret manager.

---

## 1. Architecture & Non-Negotiable Production Invariants

| Layer | Component | Key Guarantee |
| --- | --- | --- |
| **Edge Static & 3D Assets** | Global CDN (`deploy/cdn-edge-headers.json`) | Brotli/Gzip, `immutable` 1-year caching for `/assets/*`, `.glb`, `.ktx2`, `.f32.bin`, `.ogg`; `no-cache` on `/index.html`; `Access-Control-Allow-Origin` + `Cross-Origin-Resource-Policy: cross-origin` for WebGL/WebGPU textures. |
| **Authoritative 20Hz Shards** | `server/roomLoop.ts` (`/ws`) | Strictly **Mavla-only roles** (`vanguard`, `jasoos_scout`, `cliff_climber`, `sea_raider`). Chhatrapati Shivaji Maharaj is strictly AI-controlled. Sticky fort-lobby routing (`$arg_room` hash + `SWARAJYA_SHARD` cookie). Graceful `SIGTERM` drain broadcasts `server_drain` so clients reconnect cleanly. |
| **Database & Pooling** | Supabase PostgreSQL + PgBouncer | `SUPABASE_POOLER_URL` MUST target transaction pooler **port `6543`** (`?pgbouncer=true`). Strict RLS enabled on `public.feature_flags` (public read-only) and `public.security_audit_events` (`service_role` only). |
| **Auth & Security** | Firebase Auth + 2FA + Webhooks | Players support instant guest quick-join plus optional 2FA-verified account upgrades (`two_factor_enabled`, `two_factor_verified_at`). Webhooks (`POST /api/webhooks/verify`) require raw-body timing-safe HMAC-SHA256 verification and replay deduplication. |
| **Runtime Feature Flags** | `public.feature_flags` + `/api/feature-flags` | Instant server-side kill-switch for new forts, seasonal events, voiceover CDN packs, and experimental WebGPU shaders — zero client redeploy. |

---

## 2. Zero-Downtime Historical Fort Release (Sinhagad, Pratapgad, Raigad, Sindhudurg)

Use this procedure to roll out a new fort without disconnecting active squads in Shivneri or restarting WebSocket shards.

### Step 1 — Bake & Verify Assets Offline
```bash
node scripts/bake-fort.mjs --fort=sinhagad --seed=1670 --grid=64 --out=./baked-forts
# When raw photogrammetry .glb + gltf-transform/toktx are available on the build runner:
node scripts/bake-fort.mjs --fort=sinhagad --seed=1670 --grid=64 --input=./raw/sinhagad.glb --out=./baked-forts
```
Confirm `./baked-forts/sinhagad/` contains:
- `dem_height.f32.bin` (deterministic Float32Array elevation tile)
- `bake_manifest.json` (LOD0/LOD1/LOD2 Draco/Meshopt & KTX2 ETC1S/UASTC metadata)
- Record the SHA-256 checksum of every uploaded object.

### Step 2 — Upload Content-Hashed Files to Edge CDN (Never Overwrite!)
Upload under an immutable versioned prefix:
`s3://swarajya-cdn/forts/sinhagad/v2026-12-28-<shortsha>/`
Verify CORS & cache headers match `deploy/cdn-edge-headers.json`:
```bash
curl -sI -H "Origin: https://play.swarajya.example" \
  https://cdn.swarajya.example/forts/sinhagad/v2026-12-28-<shortsha>/bake_manifest.json \
  | grep -iE "access-control-allow-origin|cache-control|cross-origin-resource-policy"
```

### Step 3 — Update Short-TTL Manifest Pointer
Update `/manifests/forts.json` (`Cache-Control: public, max-age=30, stale-while-revalidate=60`) to point `sinhagad` at the new immutable prefix. Active sessions stay on cached assets safely.

### Step 4 — Progressive Feature Flag Rollout (`public.feature_flags`)
All flag mutations automatically write immutable records to `public.security_audit_events` via `trg_audit_feature_flags`.
```sql
-- Canary 5% rollout
update public.feature_flags
set enabled = true,
    rollout_percent = 5,
    updated_at = now()
where flag_key = 'fort_sinhagad_beta';
```
Monitor for **15 minutes**:
- `/api/health` returns `status: "ok"` across all pods.
- Sentry crash-free rate remains `>= 99.5%`.
- P95 frame time stays `<= 33ms` (desktop) / `<= 50ms` (mid-range mobile).
- CDN cache hit ratio climbs above `95%`.

Ramp cleanly: `5%` -> `25%` -> `50%` -> `100%`. Repeat the identical workflow for `fort_pratapgad_siege`, `fort_raigad_coronation`, and `fort_sindhudurg_naval`.

### Step 5 — Instant Fort Rollback (< 30 Seconds)
```sql
update public.feature_flags
set enabled = false,
    rollout_percent = 0,
    updated_at = now()
where flag_key = 'fort_sinhagad_beta';
```
Also revert `/manifests/forts.json` to the prior known-good versioned prefix. Do **not** delete immutable assets until at least 24 hours after rollback so active tabs never 404.

---

## 3. Marathi / Hindi Voiceover Pack Hot-Swaps

1. Encode actor-recorded Marathi (`mr`) and Hindi (`hi`) cues as Opus-in-Ogg (`.ogg`, mono 48 kbps for low mobile bandwidth) matching cue IDs used by `src/game/audio/ShivajiVoiceEngine.ts`.
2. Generate SHA-256 digests and publish to an immutable CDN prefix:
   `https://cdn.swarajya.example/audio/voice-packs/mr-hi-v<semver>/`
3. Update `/manifests/voice-packs.json` (TTL `30s`) with the new version URL, language map, and SHA-256 checksums.
4. Enable progressively via SQL feature flag:
   ```sql
   update public.feature_flags
   set enabled = true,
       rollout_percent = 10,
       metadata = '{"manifest":"/manifests/voice-packs.json","version":"mr-hi-v1.1.0"}'::jsonb,
       updated_at = now()
   where flag_key = 'voice_pack_cdn_mr_hi';
   ```
5. Verify in a test client that subtitles remain strictly synchronized and missing cues fall back cleanly to silence + subtitle (never breaking gameplay or fabricating audio).
6. **Rollback:** Set `voice_pack_cdn_mr_hi.enabled = false` or point `/manifests/voice-packs.json` back to the previous immutable prefix.

---

## 4. Seasonal Fort-Siege Events & Experimental WebGPU Shaders

- **Seasonal Siege Event:** Create/update a dedicated flag in `public.feature_flags` (e.g., `event_monsoon_siege_2027`) with `metadata` holding `start_iso`, `end_iso`, and allowed `fort_id` list. Pre-scale WebSocket shards 30 minutes prior to launch:
  ```bash
  kubectl -n swarajya-prod patch hpa swarajya-ws-shard-hpa \
    --patch '{"spec":{"minReplicas":12}}'
  ```
- **Experimental WebGPU Grass/Shader Rollout:** Always canary `shader_webgpu_grass` at `<= 5%` and verify fallback to standard WebGL2 Babylon.js rendering on unsupported browsers (`Safari`, older Android WebViews). Disable immediately if WebGL/WebGPU context-loss alerts fire.

---

## 5. Rolling Update & Graceful WebSocket Drain Procedure

`deploy/production-deploy.yaml` sets `maxUnavailable: 0`, `maxSurge: 1`, `preStop: sleep 5`, and `terminationGracePeriodSeconds: 45`.

During a rolling update:
1. New shard pods start and must pass `/api/health` (`startupProbe` + `readinessProbe`).
2. Old pod receives `preStop` (`sleep 5`) so Nginx Ingress removes it from active endpoints.
3. Old pod receives `SIGTERM` -> `server.ts` calls `roomLoop.beginDrain()`:
   - `/api/health` switches to HTTP `503` (`status: "draining"`).
   - New `join` requests are rejected with `code: "server_draining"`.
   - Connected Mavlas receive `{ "type": "server_drain", "reason": "rolling_update", "reconnectAfterMs": 1200 }` so clients seamlessly reconnect to healthy shards.
4. After `DRAIN_GRACE_MS` (default `15000ms` in production), remaining sockets close cleanly and the HTTP server exits `0`.
5. Verify **zero non-Mavla roles** can join post-deploy:
   ```bash
   # Expect error code "invalid_role" when attempting role: "shivaji_maharaj"
   node -e "import('ws').then(({default:W})=>{const s=new W('wss://ws.swarajya.example/ws');s.on('message',m=>{const d=JSON.parse(m);console.log(d);if(d.type==='welcome')s.send(JSON.stringify({type:'join',role:'shivaji_maharaj'}));if(d.type==='error')process.exit(0);});})"
   ```

---

## 6. Database / Auth Failover Drill: Supabase PgBouncer -> Firebase

Run quarterly in staging before any major historical campaign launch.

**Targets:** RTO <= **10 minutes**, RPO <= **60 seconds** for profile XP / leaderboard metadata (in-progress match positions are ephemeral inside 20Hz shards).

### Trigger Conditions
- `/api/health` reports `probes.database.pgbouncerTransactionPort6543: false` or PgBouncer pool exhaustion alerts stay critical for `> 5m`.
- Supabase regional outage in `ap-south-1` impacting PostgreSQL logins or RLS queries.

### Drill / Failover Execution
1. **Verify Outage Scope:** Check `GET /api/health` across 2+ pods and inspect PgBouncer active/waiting client counts.
2. **Freeze Destructive Writes:** Disable non-essential live event writes via `public.feature_flags` (if unreachable, activate shard read-only mode via ConfigMap `MAINTENANCE_READONLY=true` and roll shards).
3. **Preserve Player Entry (Firebase Failover):**
   - Firebase Authentication continues issuing guest/2FA ID tokens independently of Supabase PostgreSQL.
   - Authoritative WebSocket shards (`server/roomLoop.ts`) continue running live courtyard & fort-siege sessions without blocking on Postgres.
   - Queue verified match XP / `intel_drop` summaries in idempotent outbox records keyed by `eventId` (HMAC-signed) for replay once Supabase recovers.
4. **Failback Verification:**
   - Confirm `SUPABASE_POOLER_URL` uses **port `6543`** and PgBouncer `waiting_clients == 0`.
   - Replay queued idempotent summaries (duplicate `eventId` rejected cleanly by primary/unique constraints).
   - Confirm `public.security_audit_events` shows no unauthorized role or flag changes during the failover window.
   - Restore normal ConfigMap and document actual RTO/RPO inside post-mortem notes.

---

## 7. Security & Secret Rotation Checklist
- **Webhook Secret Rotation (`WEBHOOK_SECRET`):**
  1. Provision new secret in Secret Manager.
  2. Roll `swarajya-ws-shard` pods (`kubectl -n swarajya-prod rollout restart deployment/swarajya-ws-shard`).
  3. Verify `POST /api/webhooks/verify` rejects invalid/stale signatures (`401`) and accepts newly signed payloads (`200`).
- **2FA & RLS Audit Query:**
  ```sql
  select changed_at, table_name, operation, actor_uid, row_id
  from public.security_audit_events
  order by changed_at desc
  limit 50;
  ```
- **Shard Image Rollback:**
  ```bash
  kubectl -n swarajya-prod rollout undo deployment/swarajya-ws-shard
  kubectl -n swarajya-prod rollout status deployment/swarajya-ws-shard
  ```

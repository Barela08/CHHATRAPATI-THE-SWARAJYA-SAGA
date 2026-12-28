# Chhatrapati: The Swarajya Saga — System Architecture & Engineering Blueprint

**Brand / Developer:** HackifyPro  
**Companion Saga Title:** CHHATRAPATI: THE SWARAJYA SAGA (छत्रपती: स्वराज्यगाथा)  
**Core Invariant:** Every human player is **exclusively a loyal Maratha Mavla** (`vanguard`, `jasoos`, `climber`, or `raider`). **Chhatrapati Shivaji Maharaj** is strictly an authoritative, respectful AI commander NPC — never playable by humans.

---

## 1. End-to-End System Architecture (Mermaid)

```mermaid
flowchart TB
  subgraph Client["Cross-Platform Browser Client (Vite + React 19 + TypeScript)"]
    UI["Dark Mode Tactical UI (#0A0A0A / #39E879 / #00C8D7)\nCode-Split Lazy War Room + Undo/Redo Stack"]
    Bridge["Secure postMessage Bridge\n(Allowlisted Origins + Typed Schema)"]
    Engine["3D World Engine (Babylon.js 9.40 · WebGL2 / WebGPU Probe)\nTerrainGen · FortLoader (LOD/KTX2) · Grass Shader · IK Foot Sync"]
    AI["Authoritative Local/Synced Modules\nStealthSystem (Jasoosi) · ShivajiAI · NetworkSync (20Hz)"]
    Audio["Spatial Web Audio Synthesizer\n(Procedural War-Horn Cues · CDN Voice Pack Hook)"]
  end

  subgraph Edge["Edge & Asset Delivery"]
    CDN["Global CDN (Draco/Meshopt .glb, KTX2/Basis Textures, Voice Packs)\nAggressive Cache-Control + LOD Streaming"]
    Sentry["Sentry Error Tracking & Telemetry\n(Optional via VITE_SENTRY_DSN)"]
  end

  subgraph Server["Trusted Node.js / Express & Multiplayer Tier"]
    API["Express Server (server.ts)\n/api/health · /api/feature-flags · /api/webhooks/verify (HMAC-SHA256)"]
    MP["Colyseus / WebRTC Signaling Server (Phase 5)\n20Hz Authoritative Tick · Lag Comp (500ms) · WebSocket Fallback"]
  end

  subgraph Data["Dual-Backend Data & Auth Tier"]
    FB["Firebase Auth (Email/Password + 2FA)\n+ Optional Realtime Failover Signal"]
    Pool["PgBouncer Transaction Pooler"]
    PG[("Supabase PostgreSQL\nRLS Default-Deny + Composite Indexes\n0001 · 0002 · 0003 Migrations")]
  end

  UI --> Bridge
  UI --> Engine
  UI --> AI
  Engine --> Audio
  Engine -. "Streaming (when configured)" .-> CDN
  Client -. "Errors/Perf (when DSN set)" .-> Sentry
  UI --> API
  AI -. "WebRTC DC / WS Fallback" .-> MP
  Client -. "ID Token (2FA)" .-> FB
  API --> Pool
  MP --> Pool
  Pool --> PG
```

---

## 2. Folder Structure

```text
├── server.ts                              # Express server: /api/health, /api/feature-flags, HMAC /api/webhooks/verify
├── supabase/migrations/
│   ├── 0001_initial_schema.sql            # Profiles, stats, inventory, missions, achievements, audit logs + RLS
│   ├── 0002_complete_campaign_archive.sql # 5 eras, 29 historical events, 13 historical figures (A/B/C verification)
│   └── 0003_swarajya_multiplayer_rls.sql  # Forts (Giri/Jala Durg), lobbies, intel_reports, feature_flags, webhook_events
├── src/
│   ├── App.tsx                            # Isolated WebGL mount, lazy War Room, responsive shell
│   ├── index.css                          # Tailwind v4 tokens (#0A0A0A matte black, #39E879 green, #00C8D7 cyan)
│   ├── components/
│   │   ├── WarRoomModal.tsx               # React.lazy code-split Tactical Ops: Loadout+Undo, Forts+Jasoosi, System Health
│   │   ├── TitleScreen.tsx                # Live 3D backdrop, Mavla identity, <=3 primary actions
│   │   ├── GameHUD.tsx                    # Compact corner HUD, role badge, minimap, subtitle clearance
│   │   ├── MobileControls.tsx             # Responsive touch joystick & action buttons
│   │   ├── AboutModal.tsx                 # 29-event Chronicle & 13-figure Roster with A/B/C Fact/Dispute/Fiction split
│   │   ├── SettingsModal.tsx              # Adaptive quality, render scale, audio, language (EN/MR/HI)
│   │   └── PauseModal.tsx / EndModal.tsx / LoadingScreen.tsx / ErrorBoundary.tsx
│   ├── game/
│   │   ├── engine.ts                      # Live playable Babylon.js Shivneri Fort vertical slice
│   │   ├── terrainGen.ts                  # Multi-octave Perlin + ridged multifractal + planar roads + fort registry
│   │   ├── fortLoader.ts                  # Draco/Meshopt + KTX2/Basis LOD tile manifest & memory budget evictor
│   │   ├── stealthSystem.ts               # Jasoosi disguises, vision cones, suspicion meter & pigeon intel dispatch
│   │   ├── shivajiAI.ts                   # Independent Chhatrapati Shivaji Maharaj AI commander tactical orders
│   │   ├── undoStack.ts                   # Bounded immutable Undo/Redo tactical command stack
│   │   ├── networkSync.ts                 # 20Hz authoritative tick, prediction/reconciliation, lag comp & IK foot sync
│   │   ├── shaders/grassContract.ts       # WebGL2 GLSL vertex/fragment + WebGPU WGSL compute grass shaders
│   │   ├── rules.ts / campaignRules.ts    # Pure physics, combat parry/dodge math & progression rules
│   │   └── *.test.ts                      # Fast deterministic Node.js unit tests (tsx --test)
│   ├── services/
│   │   ├── config.ts                      # Honest runtime cloud service detector (never fakes connections)
│   │   ├── postMessageBridge.ts           # Origin-allowlisted, schema-validated iframe bridge
│   │   ├── featureFlags.ts                # Zero-downtime feature flag client + /api/feature-flags sync
│   │   └── telemetry.ts                   # Sentry-compatible error/FPS ring buffer
│   ├── data/
│   │   ├── campaign.ts                    # Complete 29-event historical life-story timeline (1630–1680+)
│   │   └── characters_archive.ts          # 13 historically contextualized figures
│   ├── i18n/strings.ts                    # English, Marathi (मराठी), Hindi (हिन्दी)
│   └── types/
│       ├── game.ts / multiplayer.ts       # Strict shared simulation & network contracts
└── docs/ARCHITECTURE.md
```

---

## 3. Authoritative Multiplayer Tick & Skeletal Animation Sync Spec

| Parameter | Specification |
| --- | --- |
| **Server Simulation Tick** | `20 Hz` (`50 ms` fixed step) — deterministic shared `stepPredictedPosition` |
| **Client Frame Loop** | `60 Hz` render loop with immediate local prediction & input sequence tagging (`seq`) |
| **Transport Priority** | Primary: **WebRTC DataChannel** (`ordered: false, maxRetransmits: 0` for snapshots) · Fallback: **WebSocket** (`wss://`) · Offline: `local_prototype` |
| **Reconciliation** | Client discards acked inputs `<= lastAckInputSeq` and replays buffered pending commands (`MAX_RECONCILE_BUFFER = 64`) |
| **Lag Compensation** | Server retains `500 ms` entity position ring buffer (`sampleLagCompensatedPosition`) for fair melee/parry checks |
| **Skeletal Rig & IK Sync** | Replicates `animClip`, `animNormalizedTime (0..1)`, `leftFootOffsetY`, `rightFootOffsetY`, `pelvisOffsetY`, and `groundSlopeRad` clamped to `[-0.45m, 0.45m]` and `[-0.78 rad, 0.78 rad]` |
| **Role Enforcement** | Server strictly permits `vanguard \| jasoos \| climber \| raider` for humans; rejects any attempt to bind `commander_ai` (Shivaji Maharaj) |

---

## 4. Asset Streaming Pipeline (Photogrammetry LOD + KTX2 + Grass Compute)

- **Compression:** Static rock outcrops, bastions (`burj`), masonry walls, and gates use **Draco / Meshopt** glTF/GLB geometry paired with **KTX2 / Basis Universal** GPU-transcoded textures (`ETC1S` albedo, `UASTC` normal/ORM).
- **LOD Distances (`fortLoader.ts`):**
  - `LOD0` (`<= 28m * qualityScale`): full photogrammetry hero detail
  - `LOD1` (`<= 68m * qualityScale`): medium bastion silhouette
  - `LOD2` (`<= 130m * qualityScale`): distant cliff proxy
  - `CULLED` (`> 130m * qualityScale`): unloaded from GPU
- **Memory Budget Protection:** Graceful per-tile downgrade (`LOD0 -> LOD1 -> LOD2 -> CULLED`) prevents mobile browser tab crashes under strict VRAM limits.
- **Procedural Grass Contract (`shaders/grassContract.ts`):**
  - **WebGPU Primary:** WGSL `@compute` culling shader filters out steep cliffs (`slope >= 0.34`), flattened planar roads (`roadMask > 0.5`), and distant instances beyond `cullDist`.
  - **WebGL2 Fallback:** GLSL vertex/fragment shader applies multi-wave monsoon wind gusts, real-time footstep trample flattening (8-actor ring buffer), and smooth distance fade.
- **Honest Local Fallback:** When `VITE_CDN_ASSETS_BASE_URL` is unset, `fortLoader.ts` transparently routes to the built-in procedural Shivneri scene without emitting fake CDN errors.

---

## 5. Security, PgBouncer Scaling & DevOps Safeguards

- **Authentication & 2FA:** Firebase Auth handles Email/Password + optional TOTP 2FA enrollment (`two_factor_enabled` tracked in `player_profiles`). No Google Sign-In unless explicitly requested.
- **Dual-Backend Resilience:** Supabase PostgreSQL (via **PgBouncer Transaction Pooler**, `SUPABASE_POOLER_URL`) owns durable structured records with composite indexes on `xp`, `status/fort_id`, and `scout_firebase_uid`; Firebase handles identity + optional low-latency failover presence signals.
- **Row Level Security (RLS):** Default-deny enabled across `forts`, `lobbies`, `intel_reports`, `feature_flags`, and `webhook_events`. Protected writes run solely on the trusted Node.js backend with verified tokens.
- **Webhook Signature Verification:** `POST /api/webhooks/verify` validates raw request body HMAC-SHA256 digests using `crypto.timingSafeEqual` and a strict `300s` replay-attack timestamp window.
- **Cross-Origin `postMessage` Bridge:** `validateIncomingBridgeMessage` enforces an explicit origin allowlist, channel versioning (`swarajya.bridge.v1`), and strict primitive payload limits; never transmits with wildcard `'*'`.
- **Health Checks & Rollouts:** `GET /api/health` exposes uptime, memory RSS, and truthful service configuration flags; `GET /api/feature-flags` supports zero-downtime mission rollouts.
- **Automated Dependency Updates:** Ready for GitHub Dependabot / Renovate weekly PR checks on `package.json`.

---

## 6. Honest Status Matrix

| Capability | Current Status |
| --- | --- |
| Playable 3D Shivneri Courtyard (Babylon.js, combat, parry, dodge, Shivaji AI) | **Live & Verified** |
| Complete 29-Event Historical Timeline + 13-Figure Roster (A/B/C verification) | **Live & Verified** |
| Tactical War Room (4 Mavla Roles, Disguise/Formation/Fort selector, **Undo/Redo Stack**) | **Live & Verified** |
| Pure Simulation Engines (`terrainGen`, `stealthSystem`, `shivajiAI`, `fortLoader`, `networkSync`, `grassContract`, `postMessageBridge`) | **Live & Unit-Tested** |
| Express Backend (`/api/health`, `/api/feature-flags`, HMAC `/api/webhooks/verify`) | **Live & Verified** |
| Supabase Migrations (`0001`, `0002`, `0003` with RLS + Indexes) | **Ready to Deploy** |
| Live Firebase Auth / 2FA, Live Supabase Cloud, Colyseus WebSocket Server, CDN `.glb` Assets, Actor Voice Packs, Playable Forts #2–#8 | **Planned (Awaiting Credentials/Assets)** |

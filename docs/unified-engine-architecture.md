# Unified Single-Runtime Engine Architecture — Chhatrapati: The Swarajya Saga

> **Product Attribution:** *Chhatrapati: The Swarajya Saga* — A Product of **HackifyPro**

## 1. Single-Runtime Unification Rule
This repository runs **ONE primary runtime**: **Web / TypeScript + Babylon.js v9.40 + Express 20 Hz WebSocket Room Server**, backed by deterministic TypeScript/WASM-ready engine adapters inside `src/game/engineStack/`.

Native C++ / Godot / Unity / Unreal repositories are **never** compiled into the browser bundle simultaneously. Instead, all 10 tools map cleanly into three non-conflicting layers:

| Layer | Tools | Active Integration in This Repo |
| --- | --- | --- |
| **Runtime Core (Single Physics/Anim/Nav/Terrain World)** | **JoltPhysics**, **ozz-animation**, **Recast Navigation**, **meshoptimizer**, **Terrain3D** | Pure deterministic TypeScript contracts in `src/game/engineStack/*` sharing math between client prediction and server validation (`joltPhysicsAdapter.ts`, `ozzAnimationAdapter.ts`, `recastNavAdapter.ts`, `meshoptimizerAdapter.ts`, `terrain3dAdapter.ts`). Optional WASM drop-in for JoltPhysics via `VITE_JOLT_WASM_URL`. |
| **Offline Asset & Texture Pipeline** | **GameFactory-3A**, **scenario-labs/skills**, **meshoptimizer CLI (`gltf-transform`/`toktx`)** | Declared in `config/asset-pipeline.json` and executed offline via `scripts/bake-fort.mjs` before deploying KTX2/Meshopt `.glb` tiles to Edge CDN. Zero runtime bloat. |
| **Editor Automation & QA Bridges** | **web-playwright-qa (active)**; **godot-ai**, **Unity-MCP**, **unreal-mcp** (isolated) | Declared in `config/mcp-bridges.json`. Active automated QA runs headless Chromium via Playwright against `http://localhost:3000`. External native-engine MCP bridges remain strictly `enabled: false` so there are zero conflicting scene trees or physics worlds. |

## 2. Step-by-Step Fix & Integration Order
1. **Physics (`src/game/engineStack/joltPhysicsAdapter.ts`)**: Deterministic `CharacterVirtual` slope/stair stepping, `bailgadi` two-wheel axle suspension, cliff-anchor contact queries, and optional `jolt_wasm` backend selector.
2. **Animation & IK (`src/game/engineStack/ozzAnimationAdapter.ts`)**: Locomotion blending, additive directional Talwar swing layers (`left`, `right`, `overhead`, `thrust`), upper-body *dhal* shield-block mask, and two-bone foot IK reusing `computeSlopeFootIk` (`src/game/networkSync.ts`).
3. **Navmesh & Crowd AI (`src/game/engineStack/recastNavAdapter.ts`)**: Tiled walkable cost grids preferring flattened planar roads, off-mesh links (`maha_darwaza_gate`, `cliff_climb`), A* pathfinding, and Detour-style crowd separation steering.
4. **Terrain & Chunk Streaming (`src/game/engineStack/terrain3dAdapter.ts`)**: Clipmap LOD rings (`0/1/2`), bounded chunk LRU eviction, and normalized PBR splat weights (`basaltRock`, `sahyadriGrass`, `lateriteSoil`, `planarRoad`, `coastalSand`) directly aligned with `src/game/terrainGen.ts`.
5. **Mesh Optimization (`src/game/engineStack/meshoptimizerAdapter.ts` + `scripts/bake-fort.mjs`)**: Category-specific LOD0–LOD2 triangle recipes, quantization bits, vertex-cache optimization config, and hard mobile VRAM budget enforcement.
6. **Multiplayer & Role Lock (`server/roomLoop.ts`, `src/net/SocketClient.ts`)**: Authoritative **20 Hz / 120 m AOI** room loop replicating `swingDir` and `isBlocking`, strictly enforcing Mavla-only player roles (`vanguard`, `jasoos_scout`, `cliff_climber`, `sea_raider`). Chhatrapati Shivaji Maharaj remains strictly an AI commander NPC.

## 3. Verification & Automated QA Commands
```bash
# 1. Run full pure-logic & engine-stack unit test suite
npx --yes tsx --test src/game/*.test.ts src/game/engineStack/*.test.ts

# 2. Run repository architecture, branding, role-lock, and config audit
node scripts/audit-stack.mjs

# 3. Type-check & production Vite build
npm run lint && npm run build

# 4. Bake a deterministic DEM elevation tile & LOD manifest (offline)
node scripts/bake-fort.mjs --fort=sinhagad --seed=1670 --grid=64 --out=./baked-forts
```

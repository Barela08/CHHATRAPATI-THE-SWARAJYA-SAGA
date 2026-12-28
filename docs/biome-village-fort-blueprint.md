# Seamless Village, Wada & Fort Biome Integration Blueprint — Chhatrapati: The Swarajya Saga

> **Product:** *Chhatrapati: The Swarajya Saga* — A Product of **HackifyPro**

## 1. World Geography Source (`public/assets/world_empire_manifest.json`)
All world placement drives from one deterministic geospatial manifest scaled from real-world Maharashtra coordinates across 5 biomes:
- **10 Hill Forts (`Giri Durg`):** Raigad, Rajgad, Torna, Pratapgad, Sinhagad (Kondhana), Panhala, Purandar, Lohagad, Vishalgad, Shivneri.
- **6 Coastal/Sea Forts (`Jala Durg`):** Sindhudurg, Vijaydurg, Suvarnadurg, Padmadurg, Colaba (Alibag), and enemy-held Murud-Janjira (`Siddis`).
- **6 Connected Villages (`gaav`) & Towns:** Pachad, Pali Market Town, Khed Shivapur, Jawali, Malvan Harbor, and Murud Landing — featuring enterable wooden-pillared *wadas*, tiled (*kavelu*) and thatched mud-stone huts, temples, wells, weekly bazaars, and farmlands.
- **8 Planar Trade Roads (`ghats`), 3 Rivers & 5 Coastal `gurab` Sea Routes.**

## 2. Subsystem Wiring (Zero Runtime Conflicts)
| System | Adapter / Module | Responsibility in Biomes & Villages |
| --- | --- | --- |
| **Terrain3D Streaming** | `src/game/engineStack/terrain3dAdapter.ts` | Streams `64 m` clipmap rings (`LOD 0/1/2`) from `world_empire_manifest.json` + deterministic DEM heightfields (`src/game/terrainGen.ts`), sculpting planar roads and evicting distant chunks outside `viewRadiusChunks`. |
| **meshoptimizer LODs** | `src/game/engineStack/meshoptimizerAdapter.ts` | Applies category LOD ratios (`fort_masonry`, `village_wada`, `jungle_tree`, `bailgadi_prop`, `character_rig`), vertex-cache optimization, and strict VRAM clamping (`96 MB` mobile target) before streaming KTX2/Meshopt `.glb` tiles. |
| **JoltPhysics** | `src/game/engineStack/joltPhysicsAdapter.ts` | Deterministic `CharacterVirtual` slope/stair movement, two-wheel `bailgadi` axle suspension along trade roads, cliff-hook contact queries for `cliff_climber`, and unified sword/shield hitboxes. |
| **ozz-animation & IK** | `src/game/engineStack/ozzAnimationAdapter.ts` | Blends base locomotion (`idle`/`walk`/`run`/`crouch_stealth`), additive directional Talwar swings (`left`/`right`/`overhead`/`thrust`), upper-body *dhal* block masks, and two-bone leg IK foot grounding over uneven fort steps and village alleys. |
| **Recast Navigation** | `src/game/engineStack/recastNavAdapter.ts` | Bakes tiled walkable cost grids favoring planar roads (`cost: 0.65`), routes village NPCs, garrison guards, and `bailgadi` carts via A* + Detour separation steering, and registers dynamic off-mesh links (`maha_darwaza_gate`, `cliff_climb`). |
| **Player-Driven Fort War** | `server/fortWarAuthority.ts` | Exposes `GET /api/world/empire`, `GET /api/forts/war`, and `POST /api/forts/war/action`. Strictly rejects AI-only / non-Mavla captures — fort controllers (`Swarajya`, `Mughal`, `Adilshahi`, `Siddis`) mutate **only** after real human Mavla players complete `declare_siege → breach/climb/sabotage → clear_garrison → hoist_bhagwa`. |

## 3. Reactive Commander AI & Security Contract
- **Chhatrapati Shivaji Maharaj (AI)** listens to verified `FortWarAuthority` state changes and emits reactive Marathi/Hindi tactical voice orders (`lastShivajiOrderMr`, `lastShivajiOrderHi`) without ever capturing forts automatically.
- **Database Mutation Rule:** In production Supabase/PostgreSQL (`PgBouncer :6543`), only authenticated server-side `FortWarAuthority` completion events (`hoist_bhagwa` by verified human Mavla IDs) may update `forts.current_controller`.

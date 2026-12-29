# CHHATRAPATI: THE SWARAJYA SAGA — Godot 4.3+ Edition
**A Product of HackifyPro**

This `godot/` folder is a **ready-to-open Godot 4.3+ project** that connects directly to the same authoritative backend, WebSocket (`/ws`), persistent data catalogs, and rules as the web game — without removing or breaking the existing web app.

## Quick Start (Open in Godot 4)
1. Install **Godot 4.3+** (Standard or .NET).
2. Open Godot Project Manager → **Import** → select `godot/project.godot`.
3. Press **F5** to launch `res://scenes/Main.tscn`.

## Backend Connection (Live Cloud Run or Local)
Open `res://scripts/core/SwarajyaNetworkClient.gd` (Autoload):
- **Default (Live HTTPS):** `https://chhatrapati-saga-393105033118.asia-southeast1.run.app` (`wss://.../ws`)
- **Local Dev:** Change to `http://localhost:3080` (`ws://localhost:3080/ws`) while running `npm run dev` in the repo root.

## Controls
| Key | Action |
| :--- | :--- |
| `W A S D` | Move Mavla / Horse |
| `Shift` | Sprint / Gallop |
| `Space` | Jump (with coyote time) |
| `Left Click` | Talwar 3-hit combo |
| `Right Click` | Dhal Shield Block / Parry |
| `Q` | Evasive Dodge Roll |
| `H` | Mount / Dismount Deccani Horse |
| `B` | Toggle Free Building Ghost Preview |
| `R` | Rotate Building Preview (`+15°`) |
| `E` | Confirm Placement / Interact |
| `T` | Blow Tutari Horn (Start Siege on Sinhagad) |
| `M` | Empire Map toggle action |

## Synced Data Catalogs (`res://data/`)
- `world_empire_manifest.json` — 24 forts, 12 cities, 6 villages, trade roads, coastal sea routes.
- `blueprints_catalog.json` — 15 Free Building blueprints (5 categories), 4 protected landmarks, market catalog.
- `expansion_catalog.json` — 8 historical military treasures, 8 animals, 5 Vaidya medical facilities.

## Blender → Godot 4 Asset Pipeline (`.glb`)
Place high-detail models exported from Blender into `godot/assets/models/`:
```bash
blender --background my_fort.blend --python godot/tools/blender_to_godot_export.py -- godot/assets/models/fort_raigad.glb
```
- Use **`-col`** suffix on static wall/ground meshes in Blender for automatic Godot physics collision.
- Use **`_LOD0` / `_LOD1` / `_LOD2`** for level-of-detail switching on large forts & characters.
- Replace the placeholder capsule in `MavlaPlayer/MavlaVisual` inside `Main.tscn` with your imported Mavla `.glb` character rig and AnimationTree.

## Important Honest Notes
- Godot GUI and Blender were **not installed** in the cloud build sandbox, so `.gd`/`.tscn` files were validated structurally with `node scripts/validate-godot.mjs`, not visually compiled inside Godot Editor yet.
- For authentic studio-grade Shivaji Maharaj/Mavla faces, detailed fort architecture for all 24 forts, horse/elephant animations, and recorded Marathi/Hindi voice packs, import custom `.glb` and `.ogg` assets into `godot/assets/models/` and `godot/assets/audio/`.
- Friendly fire is strictly **OFF** (`COOP` mode), death uses **Vaidya Hospital Recovery** (no permadeath), and **Free Building** validates protected landmarks and persists on the server.

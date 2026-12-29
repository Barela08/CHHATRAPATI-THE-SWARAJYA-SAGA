"""
Blender -> Godot 4.3+ Export Helper Script
Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro

Usage (headless or Blender Scripting tab):
  blender --background scene.blend --python godot/tools/blender_to_godot_export.py -- godot/assets/models/fort_raigad.glb

Conventions applied for Godot 4 import:
  - Exports Y-up glTF 2.0 binary (.glb) with embedded PBR textures.
  - Preserves Godot auto-collision suffixes (`-col`, `-convcol`, `-colonly`).
  - Preserves LOD suffixes (`_LOD0`, `_LOD1`, `_LOD2`).
"""

import os
import sys

try:
    import bpy  # type: ignore
except ImportError:
    print("Run this script inside Blender: blender --background model.blend --python blender_to_godot_export.py -- output.glb")
    sys.exit(1)


def parse_output_path() -> str:
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1 :]
        if args:
            return os.path.abspath(args[0])
    return os.path.abspath("godot/assets/models/exported_asset.glb")


def main() -> None:
    out_path = parse_output_path()
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.scene.objects:
        if obj.type in {"MESH", "ARMATURE"}:
            obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=True,
        export_skins=True,
    )
    print(f"[Swarajya Export] Wrote Godot-ready GLB -> {out_path}")


if __name__ == "__main__":
    main()

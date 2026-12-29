extends Node3D
## Procedural Sahyadri Plateau & Planar Ghat Road Terrain Generator (Godot 4.3)
## Matches the courtyard plateau, Darbar terrace, outer ridges, and collision shape.

@export var terrain_size: float = 128.0
@export var grid_subdivisions: int = 64
@export var road_half_width: float = 4.2
@export var shader_material: ShaderMaterial

var _mesh_instance: MeshInstance3D
var _static_body: StaticBody3D
var _shader_mat: ShaderMaterial

func _ready() -> void:
	_build_terrain()

func sample_height(x: float, z: float) -> float:
	# Flat central courtyard fort plateau
	var r := Vector2(x, z).length()
	var base := 0.0
	# Raised South Darbar terrace for Chhatrapati Shivaji Maharaj NPC
	if absf(x) < 9.0 and z < -13.0 and z > -24.0:
		base = 1.6
	# Planar road corridor running North-South (allows bailgadi & horses)
	elif absf(x) < road_half_width and absf(z) < 42.0:
		base = 0.0
	elif r > 32.0:
		var edge := clampf((r - 32.0) / 36.0, 0.0, 1.0)
		var ridge := sin(x * 0.09) * cos(z * 0.08) * 6.5 + sin(x * 0.04 + z * 0.05) * 8.0
		base = maxf(0.0, ridge * edge + edge * 5.0)
	return base

func _build_terrain() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	var half := terrain_size * 0.5
	var step := terrain_size / float(grid_subdivisions)

	for gz in range(grid_subdivisions):
		for gx in range(grid_subdivisions):
			var x0 := -half + gx * step
			var z0 := -half + gz * step
			var x1 := x0 + step
			var z1 := z0 + step

			var p00 := Vector3(x0, sample_height(x0, z0), z0)
			var p10 := Vector3(x1, sample_height(x1, z0), z0)
			var p01 := Vector3(x0, sample_height(x0, z1), z1)
			var p11 := Vector3(x1, sample_height(x1, z1), z1)

			st.set_uv(Vector2(float(gx) / grid_subdivisions, float(gz) / grid_subdivisions))
			st.add_vertex(p00)
			st.set_uv(Vector2(float(gx + 1) / grid_subdivisions, float(gz) / grid_subdivisions))
			st.add_vertex(p10)
			st.set_uv(Vector2(float(gx) / grid_subdivisions, float(gz + 1) / grid_subdivisions))
			st.add_vertex(p01)

			st.set_uv(Vector2(float(gx + 1) / grid_subdivisions, float(gz) / grid_subdivisions))
			st.add_vertex(p10)
			st.set_uv(Vector2(float(gx + 1) / grid_subdivisions, float(gz + 1) / grid_subdivisions))
			st.add_vertex(p11)
			st.set_uv(Vector2(float(gx) / grid_subdivisions, float(gz + 1) / grid_subdivisions))
			st.add_vertex(p01)

	st.generate_normals()
	var arr_mesh := st.commit()

	_mesh_instance = MeshInstance3D.new()
	_mesh_instance.mesh = arr_mesh
	if shader_material != null:
		_shader_mat = shader_material
	else:
		_shader_mat = ShaderMaterial.new()
		var sh := load("res://shaders/sahyadri_terrain_triplanar.gdshader") as Shader
		_shader_mat.shader = sh
	_mesh_instance.material_override = _shader_mat
	add_child(_mesh_instance)

	_static_body = StaticBody3D.new()
	var col := CollisionShape3D.new()
	col.shape = arr_mesh.create_trimesh_shape()
	_static_body.add_child(col)
	add_child(_static_body)

func set_wetness(value: float) -> void:
	if _shader_mat != null:
		_shader_mat.set_shader_parameter("wetness", clampf(value, 0.0, 1.0))

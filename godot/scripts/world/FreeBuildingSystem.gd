extends Node3D
## Free Building System with Ghost Preview, Rotation, Landmark Guards & Server Sync (Godot 4.3)
## Mirrors server/coopWorld.ts & src/game/coopSystems.ts rules exactly.

signal build_mode_changed(active: bool)

var build_mode: bool = false
var selected_type: String = "mavla_hut"
var preview_rotation_y: float = 0.0
var _ghost_mesh: MeshInstance3D
var _placed_nodes: Dictionary = {}

@export var player_ref: Node3D

func _ready() -> void:
	_create_ghost()
	SwarajyaNetworkClient.building_changed_received.connect(_on_building_changed)
	SwarajyaNetworkClient.api_response.connect(_on_api_response)
	SwarajyaNetworkClient.get_json("coop_sync", "/api/coop/state")

func _create_ghost() -> void:
	_ghost_mesh = MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(3.4, 2.8, 3.0)
	_ghost_mesh.mesh = box
	var mat := StandardMaterial3D.new()
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_color = Color(0.22, 0.91, 0.47, 0.42)
	_ghost_mesh.material_override = mat
	_ghost_mesh.visible = false
	add_child(_ghost_mesh)

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("toggle_build"):
		build_mode = not build_mode
		_ghost_mesh.visible = build_mode
		build_mode_changed.emit(build_mode)
	if build_mode and event.is_action_pressed("rotate_build"):
		preview_rotation_y += deg_to_rad(15.0)
	if build_mode and event.is_action_pressed("interact"):
		confirm_placement()

func _process(_delta: float) -> void:
	if not build_mode or player_ref == null:
		return
	var forward := -player_ref.global_transform.basis.z.normalized()
	var target_pos := player_ref.global_position + forward * 6.0
	target_pos.y = 1.4
	_ghost_mesh.global_position = target_pos
	_ghost_mesh.rotation.y = preview_rotation_y

	var valid := _validate_local_placement(target_pos)
	var mat := _ghost_mesh.material_override as StandardMaterial3D
	if mat != null:
		mat.albedo_color = Color(0.22, 0.91, 0.47, 0.45) if valid else Color(0.90, 0.22, 0.22, 0.45)

func _validate_local_placement(pos: Vector3) -> bool:
	var bp := WorldDataLoader.get_blueprint(selected_type)
	var radius: float = float(bp.get("radiusM", 2.2))
	for lm in WorldDataLoader.protected_landmarks:
		var lm_pos := Vector2(float(lm.get("x", 0.0)), float(lm.get("z", 0.0)))
		if Vector2(pos.x, pos.z).distance_to(lm_pos) < float(lm.get("radiusM", 4.0)) + radius:
			return false
	return true

func confirm_placement() -> void:
	var pos := _ghost_mesh.global_position
	SwarajyaNetworkClient.post_json("place_building", "/api/coop/building/place", {
		"structureType": selected_type,
		"x": snappedf(pos.x, 0.1),
		"y": 0.0,
		"z": snappedf(pos.z, 0.1),
		"rotationYaw": snappedf(preview_rotation_y, 0.01),
		"fortId": GameState.current_fort_id,
	})

func _on_api_response(tag: String, ok: bool, data: Dictionary) -> void:
	if tag == "coop_sync" and ok and data.has("buildings"):
		for b in data["buildings"]:
			if typeof(b) == TYPE_DICTIONARY:
				_upsert_building_node(b)

func _on_building_changed(action: String, b: Dictionary) -> void:
	var bid := str(b.get("buildingId", ""))
	if action == "removed":
		if _placed_nodes.has(bid):
			_placed_nodes[bid].queue_free()
			_placed_nodes.erase(bid)
	else:
		_upsert_building_node(b)

func _upsert_building_node(b: Dictionary) -> void:
	var bid := str(b.get("buildingId", ""))
	if bid.is_empty():
		return
	var prog := float(b.get("buildProgress", 25.0))
	var scale_y := clampf(prog / 100.0, 0.25, 1.0)
	var node: MeshInstance3D
	if _placed_nodes.has(bid):
		node = _placed_nodes[bid]
	else:
		node = MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = Vector3(3.2, 2.8, 2.8)
		node.mesh = box
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color(0.62, 0.48, 0.34, 1.0)
		node.material_override = mat
		add_child(node)
		_placed_nodes[bid] = node
	node.scale = Vector3(1.0, scale_y, 1.0)
	node.position = Vector3(float(b.get("x", 0.0)), 1.4 * scale_y, float(b.get("z", 0.0)))
	node.rotation.y = float(b.get("rotationYaw", 0.0))

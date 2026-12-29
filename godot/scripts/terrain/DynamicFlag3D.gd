extends Node3D
## Dynamic 3D Cloth Faction Flag (Dhwaj) for Godot 4.3
## Syncs directly with server WebSocket `fort_flag_swap` events.

const FACTION_COLORS: Dictionary = {
	"swarajya": Color(0.90, 0.49, 0.13, 1.0),
	"mughal": Color(0.18, 0.49, 0.20, 1.0),
	"adilshahi": Color(0.72, 0.11, 0.11, 1.0),
	"qutb_shahi": Color(0.78, 0.60, 0.15, 1.0),
	"siddis": Color(0.17, 0.17, 0.19, 1.0),
}

@export var fort_id: String = "sinhagad"
@export var initial_faction: String = "mughal"
@export var pole_height: float = 7.2

var _cloth_mesh: MeshInstance3D
var _shader_mat: ShaderMaterial
var _hoist_progress: float = 1.0

func _ready() -> void:
	_build_flag()
	set_faction(initial_faction, false)
	SwarajyaNetworkClient.fort_flag_swap_received.connect(_on_flag_swap)

func _build_flag() -> void:
	var pole := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.05
	cyl.bottom_radius = 0.08
	cyl.height = pole_height
	pole.mesh = cyl
	pole.position.y = pole_height * 0.5
	add_child(pole)

	var quad := PlaneMesh.new()
	quad.size = Vector2(2.6, 1.35)
	quad.subdivide_width = 10
	quad.subdivide_depth = 4
	quad.orientation = PlaneMesh.FACE_Z

	_cloth_mesh = MeshInstance3D.new()
	_cloth_mesh.mesh = quad
	_cloth_mesh.position = Vector3(1.3, pole_height - 0.72, 0.0)

	_shader_mat = ShaderMaterial.new()
	_shader_mat.shader = load("res://shaders/bhagwa_flag_cloth.gdshader") as Shader
	_cloth_mesh.material_override = _shader_mat
	add_child(_cloth_mesh)

func _on_flag_swap(payload: Dictionary) -> void:
	if str(payload.get("fortId", "")) == fort_id:
		set_faction(str(payload.get("newController", "Swarajya")), true)

func set_faction(faction: String, animate_hoist: bool = true) -> void:
	var key := faction.strip_edges().to_lower().replace(" ", "_")
	var col: Color = FACTION_COLORS.get(key, FACTION_COLORS["swarajya"])
	if _shader_mat != null:
		_shader_mat.set_shader_parameter("flag_color", col)
	if animate_hoist:
		_hoist_progress = 0.15

func _process(delta: float) -> void:
	if _hoist_progress < 1.0 and _cloth_mesh != null:
		_hoist_progress = minf(1.0, _hoist_progress + delta * 0.65)
		_cloth_mesh.position.y = pole_height * (0.35 + 0.53 * _hoist_progress)

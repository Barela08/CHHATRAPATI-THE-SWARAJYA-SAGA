extends CharacterBody3D
## Third-Person Maratha Mavla Controller (Godot 4.3)
## Ordinary Mavla serving Swarajya — NOT Chhatrapati Shivaji Maharaj.
## Supports WASD, Sprint, Jump (coyote time), Talwar 3-hit combo, Dhal block/parry,
## Dodge roll, Horse mount toggle [H], Free Building [B], Tutari horn [T], 20Hz WS sync.

@export var walk_speed: float = 5.4
@export var sprint_speed: float = 8.4
@export var horse_speed: float = 14.5
@export var jump_velocity: float = 6.2
@export var mouse_sensitivity: float = 0.0028

var gravity: float = ProjectSettings.get_setting("physics/3d/default_gravity")
var _coyote_timer: float = 0.0
var _combo_step: int = 0
var _dodge_timer: float = 0.0
var _yaw: float = 0.0
var _pitch: float = -0.22
var _is_blocking: bool = false

@onready var _cam_pivot: Node3D = get_node_or_null("CameraPivot")
@onready var _body_mesh: Node3D = get_node_or_null("MavlaVisual")

func _ready() -> void:
	if _cam_pivot != null:
		_cam_pivot.rotation.x = _pitch

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and Input.get_mouse_mode() == Input.MOUSE_MODE_CAPTURED:
		_yaw -= event.relative.x * mouse_sensitivity
		_pitch = clampf(_pitch - event.relative.y * mouse_sensitivity, -0.75, 0.45)
		rotation.y = _yaw
		if _cam_pivot != null:
			_cam_pivot.rotation.x = _pitch
	if event.is_action_pressed("mount_horse"):
		toggle_horse_mount()
	if event.is_action_pressed("dodge") and _dodge_timer <= 0.0:
		_dodge_timer = 0.32
	if event.is_action_pressed("attack"):
		_trigger_talwar_attack()
	if event.is_action_pressed("blow_tutari"):
		SwarajyaNetworkClient.post_json("start_siege", "/api/forts/war/action", {
			"actionId": "gd_tutari_%d" % Time.get_ticks_msec(),
			"fortId": "sinhagad",
			"actorId": GameState.player_id,
			"actorRole": GameState.mavla_role,
			"isHumanPlayer": true,
			"action": "start_siege",
			"targetFaction": "Swarajya",
		})

func toggle_horse_mount() -> void:
	var next_state := not GameState.horse_mounted
	GameState.horse_mounted = next_state
	if _body_mesh != null:
		_body_mesh.position.y = 0.95 if next_state else 0.0
	SwarajyaNetworkClient.post_json("horse_toggle", "/api/coop/life/action", {
		"action": "mount" if next_state else "dismount",
	})
	GameState.push_notice("Mounted %s" % GameState.horse_name if next_state else "Dismounted horse.")

func _trigger_talwar_attack() -> void:
	_combo_step = (_combo_step % 3) + 1
	GameState.stamina = maxf(0.0, GameState.stamina - 8.0)

func _physics_process(delta: float) -> void:
	if GameState.injury_status != "active":
		velocity = Vector3.ZERO
		return

	if not is_on_floor():
		velocity.y -= gravity * delta
		_coyote_timer = maxf(0.0, _coyote_timer - delta)
	else:
		_coyote_timer = 0.14

	if Input.is_action_just_pressed("jump") and _coyote_timer > 0.0:
		velocity.y = jump_velocity
		_coyote_timer = 0.0

	_is_blocking = Input.is_action_pressed("block")
	var input_vec := Input.get_vector("move_left", "move_right", "move_forward", "move_backward")
	var dir := (transform.basis * Vector3(input_vec.x, 0.0, input_vec.y)).normalized()
	var is_sprinting := Input.is_action_pressed("sprint") and dir.length() > 0.1

	var target_speed := walk_speed
	if GameState.horse_mounted:
		target_speed = horse_speed * (1.2 if is_sprinting and GameState.horse_stamina > 5.0 else 0.85)
		if is_sprinting:
			GameState.horse_stamina = maxf(0.0, GameState.horse_stamina - 10.0 * delta)
		else:
			GameState.horse_stamina = minf(100.0, GameState.horse_stamina + 6.0 * delta)
	elif is_sprinting and GameState.stamina > 4.0:
		target_speed = sprint_speed
		GameState.stamina = maxf(0.0, GameState.stamina - 12.0 * delta)
	else:
		GameState.stamina = minf(100.0, GameState.stamina + 14.0 * delta)

	if _dodge_timer > 0.0:
		_dodge_timer = maxf(0.0, _dodge_timer - delta)
		target_speed = 11.5

	if dir.length() > 0.01:
		velocity.x = dir.x * target_speed
		velocity.z = dir.z * target_speed
	else:
		velocity.x = move_toward(velocity.x, 0.0, target_speed * 6.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, target_speed * 6.0 * delta)

	move_and_slide()
	GameState.tick_survival(delta, is_sprinting)

	var anim_state := "idle"
	if _dodge_timer > 0.0:
		anim_state = "dodge"
	elif _is_blocking:
		anim_state = "block"
	elif dir.length() > 0.1:
		anim_state = "gallop" if GameState.horse_mounted else ("run" if is_sprinting else "walk")
	SwarajyaNetworkClient.send_player_frame(global_position, rotation.y, anim_state, _is_blocking)

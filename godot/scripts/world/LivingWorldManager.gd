extends Node
## Living Historical World Manager (Day/Night Cycle, Monsoon Weather, Wind & Region Streaming)

@export var sun_light: DirectionalLight3D
@export var terrain_ref: Node
@export var day_duration_sec: float = 360.0

var time_of_day: float = 0.38 # 0..1 (0.38 = warm late morning)
var weather_mode: String = "clear" # clear | mist | monsoon | storm | dusk
var wetness: float = 0.0

func _process(delta: float) -> void:
	time_of_day = fmod(time_of_day + delta / maxf(30.0, day_duration_sec), 1.0)
	if sun_light != null:
		var angle := (time_of_day - 0.25) * TAU
		sun_light.rotation.x = -clampf(sin(angle) * 0.9, -0.2, 1.25)
		var target_wet := 0.85 if weather_mode in ["monsoon", "storm"] else 0.0
		wetness = move_toward(wetness, target_wet, delta * 0.15)
		sun_light.light_energy = 0.65 if weather_mode == "storm" else (0.95 if weather_mode == "monsoon" else 1.4)
	if terrain_ref != null and terrain_ref.has_method("set_wetness"):
		terrain_ref.set_wetness(wetness)

func set_weather(mode: String) -> void:
	weather_mode = mode
	GameState.push_notice("Weather shifted to %s" % mode.capitalize())

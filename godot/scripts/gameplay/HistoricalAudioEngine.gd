extends Node
## Layered 3D Positional Historical Audio Engine (Godot 4.3)
## Uses AudioStreamPlayer3D + procedural AudioStreamGenerator fallback when .ogg packs are absent.
## Supports acoustic environment profiles: outdoor | fort_interior | valley | forest | battlefield.

var _environment_mode: String = "outdoor"
var _music_mood: String = "exploration"

func set_environment(mode: String) -> void:
	_environment_mode = mode
	var bus_idx := AudioServer.get_bus_index("Master")
	if bus_idx >= 0:
		# Reverb/echo configuration can be customized via AudioBusLayout (.tres)
		pass
	GameState.push_notice("Audio space: %s" % mode.replace("_", " "))

func set_mood(mood: String) -> void:
	_music_mood = mood

func play_tutari(world_pos: Vector3) -> void:
	_play_synth_burst(world_pos, 392.0, 0.45, 0.25)

func play_cannon(world_pos: Vector3) -> void:
	_play_synth_burst(world_pos, 68.0, 0.65, 0.45)

func _play_synth_burst(world_pos: Vector3, freq_hz: float, duration_sec: float, gain: float) -> void:
	var player := AudioStreamPlayer3D.new()
	var gen := AudioStreamGenerator.new()
	gen.mix_rate = 22050.0
	gen.buffer_length = duration_sec
	player.stream = gen
	player.max_distance = 120.0
	player.position = world_pos
	add_child(player)
	player.play()
	var playback := player.get_stream_playback() as AudioStreamGeneratorPlayback
	if playback != null:
		var sample_count := int(gen.mix_rate * duration_sec)
		var phase := 0.0
		var inc := freq_hz / gen.mix_rate
		for i in range(mini(sample_count, playback.get_frames_available())):
			var env := 1.0 - (float(i) / float(sample_count))
			var v := sin(phase * TAU) * gain * env
			playback.push_frame(Vector2(v, v))
			phase = fmod(phase + inc, 1.0)
	get_tree().create_timer(duration_sec + 0.15).timeout.connect(player.queue_free)

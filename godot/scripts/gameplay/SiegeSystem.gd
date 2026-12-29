extends Node
## Authoritative Tutari Siege & Artillery System (Godot 4.3)
## Sequence: start_siege -> breach_gate / cliff_infiltrate / jasoosi_sabotage -> clear_garrison -> hoist_bhagwa

@export var active_fort_id: String = "sinhagad"
@export var audio_engine: Node

func send_siege_action(action: String) -> void:
	if action == "start_siege" and audio_engine != null and audio_engine.has_method("play_tutari"):
		audio_engine.play_tutari(Vector3(0, 2, -10))
	SwarajyaNetworkClient.post_json("siege_" + action, "/api/forts/war/action", {
		"actionId": "gd_%s_%s_%d" % [active_fort_id, action, Time.get_ticks_msec()],
		"fortId": active_fort_id,
		"actorId": GameState.player_id,
		"actorRole": GameState.mavla_role,
		"isHumanPlayer": true,
		"action": action,
		"targetFaction": "Swarajya",
	})

func fire_cannon(structure_id: String, weapon_kind: String = "cannon") -> void:
	if audio_engine != null and audio_engine.has_method("play_cannon"):
		audio_engine.play_cannon(Vector3(0, 2, -18))
	SwarajyaNetworkClient.post_json("siege_cannon", "/api/coop/siege/cannon", {
		"structureId": structure_id,
		"weaponKind": weapon_kind,
	})

func repair_structure(structure_id: String) -> void:
	SwarajyaNetworkClient.post_json("siege_repair", "/api/coop/siege/repair", {
		"structureId": structure_id,
	})

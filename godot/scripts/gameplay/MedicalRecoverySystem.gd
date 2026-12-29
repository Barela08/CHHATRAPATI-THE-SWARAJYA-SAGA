extends Node
## Hospital / Vaidya Medical Recovery System (Godot 4.3)
## No permanent death: injury -> rescue window -> nearest friendly Vaidya Shala treatment.
## Forts, buildings, inventory, and skills are never deleted on injury.

func report_injury(damage_overflow: float, player_pos: Vector3) -> void:
	SwarajyaNetworkClient.post_json("injure", "/api/coop/medical/injure", {
		"damageOverflow": damage_overflow,
		"x": player_pos.x,
		"z": player_pos.z,
	})

func attempt_teammate_revive(target_player_id: String, use_bandage: bool = true) -> void:
	SwarajyaNetworkClient.post_json("revive", "/api/coop/medical/revive", {
		"targetPlayerId": target_player_id,
		"useBandage": use_bandage,
	})

func transport_to_vaidya(use_herbal_medicine: bool = true) -> void:
	SwarajyaNetworkClient.post_json("transport_vaidya", "/api/coop/medical/transport", {
		"useHerbalMedicine": use_herbal_medicine,
	})

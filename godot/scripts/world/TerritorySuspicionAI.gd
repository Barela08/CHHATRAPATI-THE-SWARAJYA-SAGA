extends Node
## Non-Instant Enemy Territory Suspicion & Detection AI (Godot 4.3)
## Friendly Swarajya territory grants free passage.
## Enemy territory escalates: unnoticed -> suspicious -> questioning -> pursuing -> hostile.

func evaluate_alert(
	territory_controller: String,
	distance_to_guard_m: float,
	is_sprinting: bool,
	weapon_drawn: bool,
	has_disguise: bool
) -> Dictionary:
	if territory_controller == "Swarajya":
		return {
			"alert_level": "friendly",
			"suspicion": 0,
			"prompt": "Friendly Swarajya territory — free passage.",
		}
	var score := 15
	if distance_to_guard_m < 8.0:
		score += 28
	elif distance_to_guard_m < 16.0:
		score += 16
	elif distance_to_guard_m < 28.0:
		score += 6
	else:
		score -= 10
	if weapon_drawn:
		score += 38
	if is_sprinting:
		score += 16
	if has_disguise:
		score -= 24
	if GameState.reputation >= 200:
		score -= 15

	var clamped := clampi(score, 0, 100)
	if clamped >= 80:
		return {"alert_level": "hostile", "suspicion": clamped, "prompt": "Enemy patrol attacking!"}
	if clamped >= 60:
		return {"alert_level": "pursuing", "suspicion": clamped, "prompt": "Enemy guards pursuing you!"}
	if clamped >= 42:
		return {"alert_level": "questioning", "suspicion": clamped, "prompt": "Halt! Guard questioning presence."}
	if clamped >= 22:
		return {"alert_level": "suspicious", "suspicion": clamped, "prompt": "Patrols noticed movement."}
	return {"alert_level": "unnoticed", "suspicion": clamped, "prompt": "Unnoticed in enemy territory."}

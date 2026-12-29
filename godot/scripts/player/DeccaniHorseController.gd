extends Node3D
## Deccani / Bhimthadi Horse Entity Controller (Godot 4.3)
## Supports mounting, feeding, stamina, health & injury recovery.

@export var horse_name: String = "Bhima (Deccani)"
@export var coat_color: Color = Color(0.36, 0.20, 0.11, 1.0)
@export var max_stamina: float = 100.0

var stamina: float = 100.0
var health: float = 100.0
var fed_level: float = 88.0
var injury_status: String = "healthy"

func feed() -> void:
	if int(GameState.inventory.get("food", 0)) <= 0:
		GameState.push_notice("Need food in inventory to feed %s." % horse_name)
		return
	SwarajyaNetworkClient.post_json("feed_horse", "/api/coop/life/action", {"action": "feed_horse"})

func take_damage(amount: float) -> void:
	health = maxf(0.0, health - amount)
	if health <= 30.0:
		injury_status = "lame"
		GameState.push_notice("%s is injured! Visit a stable or Vaidya camp to recover." % horse_name)

extends Node
## Autoload: GameState
## Authoritative client mirror for Chhatrapati: The Swarajya Saga (HackifyPro).
## Design Locks:
##   - World Mode: COOP MULTIPLAYER (friendly fire strictly OFF in free-roam)
##   - Death System: HOSPITAL / VAIDYA RECOVERY (no permanent death)
##   - Building System: FREE BUILDING (persistent server-backed ACL)

signal state_updated
signal notification(message: String)
signal injury_state_changed(status: String, facility_name: String)
signal fort_controller_changed(fort_id: String, new_controller: String)

const WORLD_MODE: String = "COOP"
const FRIENDLY_FIRE_ENABLED: bool = false
const PLAYER_IS_SHIVAJI: bool = false

# Player Identity (ordinary Maratha Mavla serving Swarajya)
var player_id: String = "mv_godot_local"
var display_name: String = "Mavla Sardar"
var mavla_role: String = "vanguard"
var auth_token: String = ""
var world_id: String = "swarajya_coop_main"
var current_fort_id: String = "shivneri"

# Survival & Progression
var money: int = 480
var health: float = 100.0
var max_health: float = 100.0
var stamina: float = 100.0
var hunger: float = 90.0
var thirst: float = 88.0
var reputation: int = 100
var rank_title: String = "New Mavla"

# Horse State
var horse_name: String = "Bhima (Deccani)"
var horse_mounted: bool = false
var horse_stamina: float = 100.0
var horse_health: float = 100.0
var horse_fed: float = 88.0

# Inventory & Skills
var inventory: Dictionary = {
	"food": 4,
	"water": 4,
	"bandages": 3,
	"herbal_medicine": 2,
	"timber": 160,
	"stone": 120,
	"iron": 40,
}

var skills: Dictionary = {
	"sword": 1.0,
	"riding": 1.0,
	"archery": 1.0,
	"survival": 1.0,
	"construction": 1.0,
	"medical": 1.0,
	"leadership": 1.0,
	"strategy": 1.0,
}

# Medical Recovery State (no permadeath)
var injury_status: String = "active" # active | downed_awaiting_rescue | in_treatment
var injury_severity: String = "healthy"
var bleeding: bool = false
var rescue_time_left: float = 0.0
var treatment_time_left: float = 0.0
var active_facility_name: String = ""
var active_vaidya_name: String = ""

# Territory Alert State
var territory_controller: String = "Swarajya"
var territory_alert: String = "friendly"
var territory_suspicion: int = 0

func push_notice(msg: String) -> void:
	notification.emit(msg)

func compute_rank_title(rep: int) -> String:
	if rep >= 1200:
		return "Military Commander"
	if rep >= 750:
		return "Squad Leader"
	if rep >= 450:
		return "Trusted Soldier"
	if rep >= 250:
		return "Skilled Warrior"
	if rep >= 140:
		return "Experienced Mavla"
	return "New Mavla"

func apply_server_player_snapshot(p: Dictionary) -> void:
	if p.has("playerId"):
		player_id = str(p["playerId"])
	if p.has("displayName"):
		display_name = str(p["displayName"])
	if p.has("money"):
		money = int(p["money"])
	if p.has("health"):
		health = float(p["health"])
	if p.has("stamina"):
		stamina = float(p["stamina"])
	if p.has("hunger"):
		hunger = float(p["hunger"])
	if p.has("thirst"):
		thirst = float(p["thirst"])
	if p.has("reputation"):
		reputation = int(p["reputation"])
		rank_title = compute_rank_title(reputation)
	if p.has("inventory") and typeof(p["inventory"]) == TYPE_DICTIONARY:
		inventory = p["inventory"].duplicate(true)
	if p.has("skills") and typeof(p["skills"]) == TYPE_DICTIONARY:
		skills = p["skills"].duplicate(true)
	if p.has("injury") and typeof(p["injury"]) == TYPE_DICTIONARY:
		var inj: Dictionary = p["injury"]
		injury_status = str(inj.get("status", "active"))
		injury_severity = str(inj.get("severity", "healthy"))
		bleeding = bool(inj.get("bleeding", false))
		active_facility_name = str(inj.get("facilityName", ""))
		active_vaidya_name = str(inj.get("vaidyaName", ""))
		injury_state_changed.emit(injury_status, active_facility_name)
	if p.has("horse") and typeof(p["horse"]) == TYPE_DICTIONARY:
		var h: Dictionary = p["horse"]
		horse_mounted = bool(h.get("isMounted", horse_mounted))
		horse_stamina = float(h.get("stamina", horse_stamina))
		horse_health = float(h.get("health", horse_health))
		horse_fed = float(h.get("fedLevel", horse_fed))
	state_updated.emit()

func tick_survival(dt: float, is_sprinting: bool) -> void:
	if injury_status != "active":
		return
	var drain_mult: float = 1.45 if is_sprinting else 1.0
	hunger = maxf(0.0, hunger - 0.045 * dt * drain_mult)
	thirst = maxf(0.0, thirst - 0.065 * dt * drain_mult)
	if bleeding:
		health = maxf(0.0, health - 1.5 * dt)

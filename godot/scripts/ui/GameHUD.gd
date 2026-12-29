extends CanvasLayer
## Minimal, clear Godot 4 HUD for Chhatrapati: The Swarajya Saga (HackifyPro)

@onready var status_label: Label = get_node_or_null("TopBar/StatusLabel")
@onready var notice_label: Label = get_node_or_null("BottomNotice/NoticeLabel")

func _ready() -> void:
	GameState.state_updated.connect(_refresh)
	GameState.notification.connect(_show_notice)
	SwarajyaNetworkClient.ws_status_changed.connect(func(_c: bool) -> void: _refresh())
	_refresh()

func _refresh() -> void:
	if status_label == null:
		return
	var horse_txt := "MOUNTED" if GameState.horse_mounted else "On Foot"
	status_label.text = "%s (%s) | HP: %d | Stam: %d | Food: %d | Water: %d | ₹%d | %s | [H] Horse [B] Build [T] Tutari [M] Map" % [
		GameState.display_name,
		GameState.rank_title,
		int(GameState.health),
		int(GameState.stamina),
		int(GameState.hunger),
		int(GameState.thirst),
		GameState.money,
		horse_txt,
	]

func _show_notice(msg: String) -> void:
	if notice_label != null:
		notice_label.text = msg

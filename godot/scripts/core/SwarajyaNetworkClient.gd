extends Node
## Autoload: SwarajyaNetworkClient
## Connects the Godot 4 client directly to the live Express + WebSocket backend.
## Switch `api_base_url` to "http://localhost:3080" for local dev or use the live Cloud Run URL.

signal ws_status_changed(connected: bool)
signal fort_flag_swap_received(payload: Dictionary)
signal building_changed_received(action: String, building: Dictionary)
signal player_life_changed_received(action: String, player: Dictionary)
signal party_changed_received(party: Dictionary)
signal world_event_received(event: Dictionary)
signal api_response(tag: String, ok: bool, data: Dictionary)

@export var api_base_url: String = "https://chhatrapati-saga-393105033118.asia-southeast1.run.app"
@export var ws_url: String = "wss://chhatrapati-saga-393105033118.asia-southeast1.run.app/ws"

var _ws: WebSocketPeer = WebSocketPeer.new()
var _ws_connected: bool = false
var _seq: int = 0
var _emit_accum: float = 0.0

func _ready() -> void:
	connect_websocket()

func connect_websocket() -> void:
	var err: Error = _ws.connect_to_url(ws_url)
	if err != OK:
		push_warning("SwarajyaNetworkClient: WebSocket connect failed (%d)" % err)

func _process(delta: float) -> void:
	_ws.poll()
	var state := _ws.get_ready_state()
	if state == WebSocketPeer.STATE_OPEN:
		if not _ws_connected:
			_ws_connected = true
			ws_status_changed.emit(true)
			_send_ws({
				"type": "join",
				"roomId": GameState.world_id,
				"displayName": GameState.display_name,
				"role": GameState.mavla_role,
				"isGuest": GameState.auth_token.is_empty(),
			})
		while _ws.get_available_packet_count() > 0:
			var raw: String = _ws.get_packet().get_string_from_utf8()
			_handle_ws_message(raw)
		_emit_accum += delta
	elif state == WebSocketPeer.STATE_CLOSED and _ws_connected:
		_ws_connected = false
		ws_status_changed.emit(false)

func send_player_frame(pos: Vector3, yaw: float, anim_state: String, is_blocking: bool = false) -> void:
	if not _ws_connected or _emit_accum < 0.05:
		return # Cap to 20Hz to match server roomLoop AOI tick
	_emit_accum = 0.0
	_seq += 1
	_send_ws({
		"type": "state_frame",
		"seq": _seq,
		"x": snappedf(pos.x, 0.01),
		"y": snappedf(pos.y, 0.01),
		"z": snappedf(pos.z, 0.01),
		"yaw": snappedf(yaw, 0.001),
		"animState": anim_state,
		"animPhase": 0.0,
		"isBlocking": is_blocking,
		"slopeNormal": {"x": 0.0, "y": 1.0, "z": 0.0},
		"disguise": "none",
	})

func _send_ws(payload: Dictionary) -> void:
	if _ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
		_ws.send_text(JSON.stringify(payload))

func _handle_ws_message(raw: String) -> void:
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var msg: Dictionary = parsed
	var t: String = str(msg.get("type", ""))
	if t == "fort_flag_swap":
		fort_flag_swap_received.emit(msg)
		var fid := str(msg.get("fortId", ""))
		var ctrl := str(msg.get("newController", "Swarajya"))
		GameState.fort_controller_changed.emit(fid, ctrl)
		GameState.push_notice("FLAG SWAP: %s -> %s" % [fid.to_upper(), ctrl])
	elif t == "building_changed":
		building_changed_received.emit(str(msg.get("action", "")), msg.get("building", {}))
	elif t == "player_life_changed":
		player_life_changed_received.emit(str(msg.get("action", "")), msg.get("player", {}))
	elif t == "party_changed":
		party_changed_received.emit(msg.get("party", {}))
	elif t == "world_event":
		world_event_received.emit(msg.get("event", {}))

func post_json(tag: String, path: String, body: Dictionary) -> void:
	var http := HTTPRequest.new()
	add_child(http)
	var headers := PackedStringArray(["Content-Type: application/json"])
	if not GameState.auth_token.is_empty():
		headers.append("Authorization: Bearer %s" % GameState.auth_token)
	http.request_completed.connect(func(result: int, code: int, _hdrs: PackedStringArray, raw: PackedByteArray) -> void:
		var ok := result == HTTPRequest.RESULT_SUCCESS and code >= 200 and code < 300
		var parsed: Variant = JSON.parse_string(raw.get_string_from_utf8())
		var data: Dictionary = parsed if typeof(parsed) == TYPE_DICTIONARY else {}
		if data.has("player") and typeof(data["player"]) == TYPE_DICTIONARY:
			GameState.apply_server_player_snapshot(data["player"])
		if data.has("message"):
			GameState.push_notice(str(data["message"]))
		api_response.emit(tag, ok, data)
		http.queue_free()
	)
	var err: Error = http.request(api_base_url + path, headers, HTTPClient.METHOD_POST, JSON.stringify(body))
	if err != OK:
		http.queue_free()
		api_response.emit(tag, false, {"message": "HTTPRequest failed: %d" % err})

func get_json(tag: String, path: String) -> void:
	var http := HTTPRequest.new()
	add_child(http)
	var headers := PackedStringArray([])
	if not GameState.auth_token.is_empty():
		headers.append("Authorization: Bearer %s" % GameState.auth_token)
	http.request_completed.connect(func(result: int, code: int, _hdrs: PackedStringArray, raw: PackedByteArray) -> void:
		var ok := result == HTTPRequest.RESULT_SUCCESS and code >= 200 and code < 300
		var parsed: Variant = JSON.parse_string(raw.get_string_from_utf8())
		var data: Dictionary = parsed if typeof(parsed) == TYPE_DICTIONARY else {}
		if data.has("player") and typeof(data["player"]) == TYPE_DICTIONARY:
			GameState.apply_server_player_snapshot(data["player"])
		api_response.emit(tag, ok, data)
		http.queue_free()
	)
	var err: Error = http.request(api_base_url + path, headers, HTTPClient.METHOD_GET)
	if err != OK:
		http.queue_free()
		api_response.emit(tag, false, {"message": "HTTPRequest failed: %d" % err})

extends Node
## Autoload: WorldDataLoader
## Loads the exact shared JSON catalogs synced from the web backend:
##   - 24 historical forts, 12 cities, 6 villages, trade roads, sea routes
##   - 15 Free Building blueprints, 4 protected landmarks, market catalog
##   - 8 military treasures, 8 historical animals, 5 Vaidya medical facilities

var forts: Array = []
var cities: Array = []
var villages: Array = []
var trade_roads: Array = []
var sea_routes: Array = []
var blueprints: Array = []
var protected_landmarks: Array = []
var market_catalog: Array = []
var treasures: Array = []
var animals: Array = []
var medical_facilities: Array = []

var _fort_index: Dictionary = {}
var _blueprint_index: Dictionary = {}

func _ready() -> void:
	_load_empire_manifest()
	_load_blueprints_catalog()
	_load_expansion_catalog()

func _read_json(res_path: String) -> Variant:
	if not FileAccess.file_exists(res_path):
		push_warning("WorldDataLoader: Missing JSON file -> %s" % res_path)
		return null
	var f := FileAccess.open(res_path, FileAccess.READ)
	if f == null:
		return null
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	f.close()
	return parsed

func _load_empire_manifest() -> void:
	var data: Variant = _read_json("res://data/world_empire_manifest.json")
	if typeof(data) != TYPE_DICTIONARY:
		return
	forts = data.get("forts", [])
	cities = data.get("cities", [])
	villages = data.get("villages", [])
	trade_roads = data.get("planarTradeRoads", [])
	sea_routes = data.get("coastalSeaRoutes", [])
	_fort_index.clear()
	for fort in forts:
		if typeof(fort) == TYPE_DICTIONARY and fort.has("id"):
			_fort_index[str(fort["id"])] = fort

func _load_blueprints_catalog() -> void:
	var data: Variant = _read_json("res://data/blueprints_catalog.json")
	if typeof(data) != TYPE_DICTIONARY:
		return
	blueprints = data.get("blueprints", [])
	protected_landmarks = data.get("protectedLandmarks", [])
	market_catalog = data.get("marketCatalog", [])
	_blueprint_index.clear()
	for bp in blueprints:
		if typeof(bp) == TYPE_DICTIONARY and bp.has("type"):
			_blueprint_index[str(bp["type"])] = bp

func _load_expansion_catalog() -> void:
	var data: Variant = _read_json("res://data/expansion_catalog.json")
	if typeof(data) != TYPE_DICTIONARY:
		return
	treasures = data.get("treasures", [])
	animals = data.get("animals", [])
	medical_facilities = data.get("medicalFacilities", [])

func get_fort(fort_id: String) -> Dictionary:
	return _fort_index.get(fort_id, {})

func get_blueprint(bp_type: String) -> Dictionary:
	return _blueprint_index.get(bp_type, {})

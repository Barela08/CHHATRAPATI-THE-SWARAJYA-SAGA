extends Node
## Military-Only Loot, Fair Co-op Split & Persistent Warehouse System (Godot 4.3)
## Civilian home looting is strictly rejected.

const VALID_SOURCES: PackedStringArray = [
	"military_spoil",
	"fort_treasury",
	"naval_prize",
	"campaign_reward",
]

func claim_military_loot(fort_id: String, source_kind: String, participant_ids: Array) -> void:
	if not VALID_SOURCES.has(source_kind):
		GameState.push_notice("Civilian homes cannot be looted. Only military spoils are eligible.")
		return
	SwarajyaNetworkClient.post_json("loot_claim", "/api/coop/loot/claim", {
		"claimKey": "gd_%s_%s_%d" % [fort_id, source_kind, Time.get_ticks_msec()],
		"fortId": fort_id,
		"sourceKind": source_kind,
		"participantIds": participant_ids,
	})

func transfer_item(from_id: String, to_id: String, item_key: String, qty: int = 1) -> void:
	SwarajyaNetworkClient.post_json("warehouse_transfer", "/api/coop/warehouse/transfer", {
		"fromStorageId": from_id,
		"toStorageId": to_id,
		"itemKey": item_key,
		"qty": maxi(1, qty),
	})

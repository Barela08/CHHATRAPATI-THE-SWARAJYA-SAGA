/**
 * Pure Rules for Historical Treasure/Military Loot, Fair Co-op Distribution,
 * Warehouse Capacity, Destructible Siege Structures, and Animal Ecology.
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 */

export type LootSourceKind = 'military_spoil' | 'fort_treasury' | 'naval_prize' | 'campaign_reward';

export interface TreasureItemSpec {
  itemKey: string;
  name: string;
  category: 'coin' | 'jewellery' | 'textile' | 'spice' | 'military_supply' | 'weapon' | 'historical_relic';
  sourceKind: LootSourceKind;
  weightKg: number;
  baseValueMoney: number;
  historicalContext: string;
}

export const HISTORICAL_TREASURE_CATALOG: readonly TreasureItemSpec[] = [
  {
    itemKey: 'swarajya_hon',
    name: 'Gold Hon Coin (Shivrai Hon)',
    category: 'coin',
    sourceKind: 'fort_treasury',
    weightKg: 0.01,
    baseValueMoney: 65,
    historicalContext: 'Gold coinage minted under Swarajya administration following the 1674 Raigad coronation.',
  },
  {
    itemKey: 'silver_rupee',
    name: 'Deccani Silver Rupee / Larin',
    category: 'coin',
    sourceKind: 'military_spoil',
    weightKg: 0.02,
    baseValueMoney: 22,
    historicalContext: 'Common 17th-century silver currency used across Konkan ports and Deccan markets.',
  },
  {
    itemKey: 'zari_textile',
    name: 'Royal Paithani / Zari Silk Bolt',
    category: 'textile',
    sourceKind: 'naval_prize',
    weightKg: 2.4,
    baseValueMoney: 140,
    historicalContext: 'Prized handwoven silk carried in coastal maritime trade and royal storehouses.',
  },
  {
    itemKey: 'spice_chest',
    name: 'Malabar Pepper & Cardamom Chest',
    category: 'spice',
    sourceKind: 'naval_prize',
    weightKg: 6.5,
    baseValueMoney: 180,
    historicalContext: 'Valuable Arabian Sea maritime cargo traded along the western Indian coast.',
  },
  {
    itemKey: 'powder_keg',
    name: 'Black Powder Supply Keg',
    category: 'military_supply',
    sourceKind: 'military_spoil',
    weightKg: 8.0,
    baseValueMoney: 95,
    historicalContext: 'Gunpowder kegs kept inside fortified magazines for matchlocks and iron cannons.',
  },
  {
    itemKey: 'cannon_shot',
    name: 'Cast-Iron Cannonball Crate',
    category: 'military_supply',
    sourceKind: 'military_spoil',
    weightKg: 12.0,
    baseValueMoney: 110,
    historicalContext: 'Artillery ammunition recovered from enemy bastions and siege camps.',
  },
  {
    itemKey: 'forged_talwar',
    name: 'Deccani Steel Talwar',
    category: 'weapon',
    sourceKind: 'military_spoil',
    weightKg: 1.35,
    baseValueMoney: 160,
    historicalContext: 'Curved Maratha-era steel blade suited for close combat and mounted skirmishes.',
  },
  {
    itemKey: 'pearl_necklace',
    name: 'Konkan Pearl Ornament',
    category: 'jewellery',
    sourceKind: 'fort_treasury',
    weightKg: 0.15,
    baseValueMoney: 290,
    historicalContext: 'Fort treasury heirloom — eligible strictly from captured military strongholds, never civilian homes.',
  },
] as const;

export const VALID_LOOT_SOURCES: readonly LootSourceKind[] = [
  'military_spoil',
  'fort_treasury',
  'naval_prize',
  'campaign_reward',
] as const;

export function isEligibleMilitaryLootSource(sourceKind: string): sourceKind is LootSourceKind {
  return (VALID_LOOT_SOURCES as readonly string[]).includes(sourceKind);
}

export function getTreasureSpec(itemKey: string): TreasureItemSpec | null {
  return HISTORICAL_TREASURE_CATALOG.find((t) => t.itemKey === itemKey) ?? null;
}

export function computeStorageWeightKg(items: Record<string, number>): number {
  let total = 0;
  for (const [key, qty] of Object.entries(items)) {
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const spec = getTreasureSpec(key);
    if (spec) {
      total += spec.weightKg * qty;
    } else if (key === 'timber') {
      total += 0.4 * qty;
    } else if (key === 'stone') {
      total += 0.7 * qty;
    } else if (key === 'iron') {
      total += 0.9 * qty;
    } else {
      total += 0.5 * qty;
    }
  }
  return Number(total.toFixed(2));
}

export interface LootShare {
  playerId: string;
  money: number;
  items: Record<string, number>;
}

/** Fairly divides military spoils among participating co-op Mavla squad members */
export function distributeLootFairly(params: {
  sourceKind: string;
  participantIds: string[];
  totalMoney: number;
  items: Record<string, number>;
}): { ok: boolean; error?: string; shares: LootShare[] } {
  if (!isEligibleMilitaryLootSource(params.sourceKind)) {
    return {
      ok: false,
      error: 'Civilian property cannot be looted. Only military spoils, fort treasuries, naval prizes, and campaign rewards are eligible.',
      shares: [],
    };
  }
  const uniqueIds = Array.from(new Set(params.participantIds.filter((id) => id && id.trim().length > 0)));
  if (uniqueIds.length === 0) {
    return { ok: false, error: 'At least one participating Mavla is required.', shares: [] };
  }

  const shares: LootShare[] = uniqueIds.map((playerId) => ({
    playerId,
    money: 0,
    items: {},
  }));

  const safeMoney = Math.max(0, Math.floor(params.totalMoney));
  const moneyEach = Math.floor(safeMoney / shares.length);
  let moneyRem = safeMoney % shares.length;
  for (const s of shares) {
    s.money = moneyEach + (moneyRem > 0 ? 1 : 0);
    if (moneyRem > 0) moneyRem -= 1;
  }

  for (const [key, qtyRaw] of Object.entries(params.items)) {
    const qty = Math.max(0, Math.floor(qtyRaw));
    if (qty === 0) continue;
    const each = Math.floor(qty / shares.length);
    let rem = qty % shares.length;
    for (const s of shares) {
      const give = each + (rem > 0 ? 1 : 0);
      if (give > 0) s.items[key] = give;
      if (rem > 0) rem -= 1;
    }
  }

  return { ok: true, shares };
}

export interface DestructibleFortStructure {
  structureId: string;
  fortId: string;
  label: string;
  structureKind: 'outer_gate' | 'barricade' | 'bastion_parapet' | 'supply_door';
  hp: number;
  maxHp: number;
  isDestroyed: boolean;
}

export const HISTORICAL_ANIMALS: ReadonlyArray<{
  id: string;
  name: string;
  role: string;
  speedKmh: number;
  habitat: string;
  soundProfile: string;
}> = [
  { id: 'deccani_horse', name: 'Deccani / Bhimthadi Horse', role: 'Mounted travel & cavalry', speedKmh: 38, habitat: 'Stables, roads, camps', soundProfile: 'hoofbeats_whinny' },
  { id: 'royal_elephant', name: 'Royal War Elephant', role: 'Ceremonial & heavy siege transport', speedKmh: 12, habitat: 'Capital forts & camps', soundProfile: 'deep_trumpet_step' },
  { id: 'khillar_ox', name: 'Khillar Bullock (Bail)', role: 'Bailgadi cart & agricultural supply', speedKmh: 8, habitat: 'Villages & trade roads', soundProfile: 'cart_creak_bell' },
  { id: 'gir_cow', name: 'Deshi Cow', role: 'Village dairy & livestock', speedKmh: 6, habitat: 'Pastures & village courtyards', soundProfile: 'gentle_bell_low' },
  { id: 'buffalo', name: 'Deccani Buffalo', role: 'Farming & river marshes', speedKmh: 7, habitat: 'Riverbanks & paddy fields', soundProfile: 'water_step' },
  { id: 'goat', name: 'Osmanabadi Goat', role: 'Hill village livestock', speedKmh: 10, habitat: 'Slopes & village lanes', soundProfile: 'soft_bleat' },
  { id: 'dog', name: 'Village Guard Dog', role: 'Settlement watch & alert', speedKmh: 22, habitat: 'Villages & camp gates', soundProfile: 'alert_bark' },
  { id: 'eagle', name: 'Sahyadri Serpent Eagle', role: 'Ambient ridge wildlife', speedKmh: 46, habitat: 'High fort cliffs & ridges', soundProfile: 'high_wind_cry' },
];

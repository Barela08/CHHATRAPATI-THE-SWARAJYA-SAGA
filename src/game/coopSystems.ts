/**
 * Pure Simulation Rules for Co-op Multiplayer, Free Building, Hospital Recovery,
 * Survival/Everyday Life, Horse Riding, and Enemy Territory Suspicion AI.
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Strictly zero browser/DOM/Babylon dependencies so both server and unit tests
 * share the exact same authoritative rules.
 */

export type BuildingCategory =
  | 'personal'
  | 'military'
  | 'transportation'
  | 'community'
  | 'fort_development';

export type BuildingPermission = 'owner' | 'co_builder' | 'visitor' | 'restricted';

export type ConstructionState = 'blueprint' | 'foundation' | 'framing' | 'completed';

export type InjurySeverity = 'healthy' | 'minor' | 'serious' | 'critical';

export type InjuryStatus = 'active' | 'downed_awaiting_rescue' | 'in_treatment' | 'recovered';

export type TerritoryAlertLevel = 'friendly' | 'unnoticed' | 'suspicious' | 'questioning' | 'pursuing' | 'hostile';

export interface StructureBlueprintSpec {
  type: string;
  label: string;
  category: BuildingCategory;
  radiusM: number;
  widthM: number;
  depthM: number;
  heightM: number;
  costMoney: number;
  costTimber: number;
  costStone: number;
  costIron: number;
  buildDurationSec: number;
  colorHex: string;
  requiresFriendlyTerritory?: boolean;
}

export const BUILDING_BLUEPRINTS: readonly StructureBlueprintSpec[] = [
  // A. Personal Buildings
  { type: 'mavla_hut', label: 'Mavla Mud Hut', category: 'personal', radiusM: 2.2, widthM: 3.4, depthM: 3.2, heightM: 2.8, costMoney: 60, costTimber: 25, costStone: 10, costIron: 0, buildDurationSec: 8, colorHex: '#b58d5e' },
  { type: 'stone_home', label: 'Stone House (Wada)', category: 'personal', radiusM: 3.2, widthM: 5.2, depthM: 4.4, heightM: 4.2, costMoney: 160, costTimber: 45, costStone: 60, costIron: 12, buildDurationSec: 20, colorHex: '#8d8376' },
  { type: 'storage_room', label: 'Storage Room', category: 'personal', radiusM: 2.0, widthM: 3.0, depthM: 2.8, heightM: 2.5, costMoney: 75, costTimber: 22, costStone: 20, costIron: 5, buildDurationSec: 10, colorHex: '#9c7d56' },
  { type: 'timber_fence', label: 'Wooden Fence', category: 'personal', radiusM: 1.4, widthM: 3.6, depthM: 0.5, heightM: 1.3, costMoney: 20, costTimber: 10, costStone: 0, costIron: 0, buildDurationSec: 4, colorHex: '#7e5a38' },
  // B. Military Buildings
  { type: 'military_camp', label: 'Mavla Camp Tent', category: 'military', radiusM: 2.4, widthM: 3.6, depthM: 3.6, heightM: 2.6, costMoney: 80, costTimber: 18, costStone: 5, costIron: 4, buildDurationSec: 8, colorHex: '#c87028' },
  { type: 'watch_post', label: 'Watch Post', category: 'military', radiusM: 2.1, widthM: 2.6, depthM: 2.6, heightM: 5.0, costMoney: 120, costTimber: 36, costStone: 25, costIron: 8, buildDurationSec: 14, colorHex: '#806244' },
  { type: 'barracks', label: 'Barracks', category: 'military', radiusM: 3.6, widthM: 6.2, depthM: 4.2, heightM: 3.6, costMoney: 220, costTimber: 55, costStone: 55, costIron: 18, buildDurationSec: 24, colorHex: '#7c6f60' },
  { type: 'defensive_wall', label: 'Stone Bastion Wall', category: 'military', radiusM: 2.2, widthM: 4.8, depthM: 1.2, heightM: 3.4, costMoney: 110, costTimber: 10, costStone: 45, costIron: 6, buildDurationSec: 14, colorHex: '#635c55' },
  // C. Transportation
  { type: 'horse_stable', label: 'Horse Stable', category: 'transportation', radiusM: 3.0, widthM: 4.8, depthM: 3.8, heightM: 3.2, costMoney: 130, costTimber: 40, costStone: 18, costIron: 6, buildDurationSec: 14, colorHex: '#8c653e' },
  { type: 'cart_shed', label: 'Bailgadi Shed', category: 'transportation', radiusM: 2.5, widthM: 4.2, depthM: 3.2, heightM: 2.8, costMoney: 90, costTimber: 30, costStone: 10, costIron: 4, buildDurationSec: 10, colorHex: '#7a5937' },
  // D. Community Buildings
  { type: 'village_well', label: 'Stone Well (Vihir)', category: 'community', radiusM: 1.8, widthM: 2.4, depthM: 2.4, heightM: 1.4, costMoney: 85, costTimber: 12, costStone: 34, costIron: 2, buildDurationSec: 12, colorHex: '#6a7478' },
  { type: 'market_stall', label: 'Market Stall (Bazaar)', category: 'community', radiusM: 2.0, widthM: 3.2, depthM: 2.2, heightM: 2.6, costMoney: 70, costTimber: 20, costStone: 5, costIron: 0, buildDurationSec: 8, colorHex: '#b36b32' },
  { type: 'vaidya_tent', label: 'Vaidya Medical Tent', category: 'community', radiusM: 2.4, widthM: 3.4, depthM: 3.2, heightM: 2.7, costMoney: 115, costTimber: 24, costStone: 10, costIron: 4, buildDurationSec: 12, colorHex: '#2f7a57' },
  // E. Fort Development
  { type: 'fort_wall_repair', label: 'Fort Wall Repair Kit', category: 'fort_development', radiusM: 2.0, widthM: 3.2, depthM: 1.4, heightM: 2.8, costMoney: 140, costTimber: 20, costStone: 55, costIron: 12, buildDurationSec: 16, colorHex: '#736a60', requiresFriendlyTerritory: true },
  { type: 'watchtower_restore', label: 'Watchtower Restoration', category: 'fort_development', radiusM: 2.4, widthM: 3.0, depthM: 3.0, heightM: 5.8, costMoney: 210, costTimber: 40, costStone: 70, costIron: 16, buildDurationSec: 22, colorHex: '#6b6359', requiresFriendlyTerritory: true },
] as const;

export function getBlueprintByType(type: string): StructureBlueprintSpec | null {
  return BUILDING_BLUEPRINTS.find((b) => b.type === type) ?? null;
}

/** Protected historical landmarks inside the courtyard/fort that players cannot demolish or build inside */
export const PROTECTED_LANDMARKS: ReadonlyArray<{ id: string; name: string; x: number; z: number; radiusM: number }> = [
  { id: 'darbar_terrace', name: 'Shivaji Maharaj Darbar Terrace', x: 0, z: -18, radiusM: 6.5 },
  { id: 'maha_darwaza', name: 'Maha Darwaza Gateway', x: 0, z: 22, radiusM: 6.0 },
  { id: 'flag_dais', name: 'Bhagwa Zenda Dais', x: -17.1, z: -2.2, radiusM: 3.2 },
  { id: 'cistern_basin', name: 'Royal Water Cistern', x: 9.2, z: -6.5, radiusM: 3.8 },
];

export interface PlacementCheckInput {
  structureType: string;
  x: number;
  z: number;
  existingBuildings: ReadonlyArray<{ buildingId: string; x: number; z: number; radiusM: number }>;
  ignoreBuildingId?: string;
  territoryController?: string;
  maxWorldCoord?: number;
}

export function validateBuildingPlacement(input: PlacementCheckInput): { ok: boolean; reason?: string } {
  const bp = getBlueprintByType(input.structureType);
  if (!bp) {
    return { ok: false, reason: `Unknown building type: ${input.structureType}` };
  }
  const bound = input.maxWorldCoord ?? 180;
  if (!Number.isFinite(input.x) || !Number.isFinite(input.z) || Math.abs(input.x) > bound || Math.abs(input.z) > bound) {
    return { ok: false, reason: 'Location is outside the constructible terrain bounds.' };
  }
  if (bp.requiresFriendlyTerritory && input.territoryController && input.territoryController !== 'Swarajya') {
    return { ok: false, reason: `${bp.label} requires friendly Swarajya-controlled territory.` };
  }

  for (const lm of PROTECTED_LANDMARKS) {
    const dist = Math.hypot(input.x - lm.x, input.z - lm.z);
    if (dist < lm.radiusM + bp.radiusM) {
      return { ok: false, reason: `Cannot build inside protected historical landmark: ${lm.name}.` };
    }
  }

  for (const other of input.existingBuildings) {
    if (input.ignoreBuildingId && other.buildingId === input.ignoreBuildingId) continue;
    const dist = Math.hypot(input.x - other.x, input.z - other.z);
    if (dist < other.radiusM + bp.radiusM - 0.15) {
      return { ok: false, reason: 'Placement overlaps an existing constructed structure.' };
    }
  }

  return { ok: true };
}

export function getConstructionStateFromProgress(progress: number): ConstructionState {
  if (progress >= 100) return 'completed';
  if (progress >= 60) return 'framing';
  if (progress >= 25) return 'foundation';
  return 'blueprint';
}

export function canModifyBuilding(
  actorId: string,
  ownerId: string,
  permissions: Record<string, BuildingPermission>
): boolean {
  if (actorId === ownerId) return true;
  return permissions[actorId] === 'co_builder' || permissions[actorId] === 'owner';
}

export function canDemolishBuilding(actorId: string, ownerId: string): boolean {
  return actorId === ownerId;
}

/** Peaceful co-op free-roam rule: friendly fire between human players is strictly disabled */
export function resolvePlayerDamageAllowed(params: {
  worldFriendlyFireEnabled: boolean;
  attackerIsHumanPlayer: boolean;
  defenderIsHumanPlayer: boolean;
}): boolean {
  if (params.attackerIsHumanPlayer && params.defenderIsHumanPlayer) {
    return params.worldFriendlyFireEnabled === true;
  }
  return true;
}

/** Determine injury severity on defeat (never permanent death) */
export function classifyInjurySeverity(damageOverflow: number, wasBleeding: boolean): {
  severity: InjurySeverity;
  rescueWindowSec: number;
  treatmentDurationSec: number;
  bleeding: boolean;
} {
  if (damageOverflow >= 35) {
    return { severity: 'critical', rescueWindowSec: 35, treatmentDurationSec: 25, bleeding: true };
  }
  if (damageOverflow >= 15 || wasBleeding) {
    return { severity: 'serious', rescueWindowSec: 30, treatmentDurationSec: 16, bleeding: true };
  }
  return { severity: 'minor', rescueWindowSec: 25, treatmentDurationSec: 10, bleeding: false };
}

/** Compute player rank title strictly from earned reputation & completed actions */
export function computeMavlaRankTitle(reputation: number): string {
  if (reputation >= 1200) return 'Military Commander';
  if (reputation >= 750) return 'Squad Leader';
  if (reputation >= 450) return 'Trusted Soldier';
  if (reputation >= 250) return 'Skilled Warrior';
  if (reputation >= 140) return 'Experienced Mavla';
  return 'New Mavla';
}

/** Evaluate enemy territory AI alertness (never instant auto-attack across an invisible line!) */
export function evaluateTerritorySuspicion(params: {
  territoryController: string;
  playerFaction: string;
  distanceToGuardM: number;
  isSprinting: boolean;
  weaponDrawn: boolean;
  hasDisguise: boolean;
  reputationWithFaction: number;
}): { alertLevel: TerritoryAlertLevel; suspicionScore: number; promptText: string } {
  if (params.territoryController === params.playerFaction) {
    return {
      alertLevel: 'friendly',
      suspicionScore: 0,
      promptText: 'Friendly Swarajya territory — free passage granted.',
    };
  }

  let score = 15;
  if (params.distanceToGuardM < 8) score += 28;
  else if (params.distanceToGuardM < 16) score += 16;
  else if (params.distanceToGuardM < 28) score += 6;
  else score -= 10;

  if (params.weaponDrawn) score += 38;
  if (params.isSprinting) score += 16;
  if (params.hasDisguise) score -= 24;
  if (params.reputationWithFaction >= 200) score -= 15;

  const clamped = Math.max(0, Math.min(100, score));
  if (clamped >= 80) {
    return { alertLevel: 'hostile', suspicionScore: clamped, promptText: 'Enemy patrol attacking! Fight, escape, or hide!' };
  }
  if (clamped >= 60) {
    return { alertLevel: 'pursuing', suspicionScore: clamped, promptText: 'Enemy guards pursuing you — break line of sight.' };
  }
  if (clamped >= 42) {
    return { alertLevel: 'questioning', suspicionScore: clamped, promptText: 'Halt! Guard is questioning your presence.' };
  }
  if (clamped >= 22) {
    return { alertLevel: 'suspicious', suspicionScore: clamped, promptText: 'Patrols noticed movement — keep weapons sheathed.' };
  }
  return { alertLevel: 'unnoticed', suspicionScore: clamped, promptText: 'Moving quietly through enemy territory.' };
}

/** Everyday life market catalog */
export interface MarketItemSpec {
  itemKey: 'food' | 'water' | 'bandages' | 'herbal_medicine' | 'timber' | 'stone' | 'iron';
  label: string;
  priceMoney: number;
  qtyPerPurchase: number;
  effectNote: string;
}

export const MARKET_CATALOG: readonly MarketItemSpec[] = [
  { itemKey: 'food', label: 'Bhakri & Pithla Meal', priceMoney: 15, qtyPerPurchase: 2, effectNote: '+35 Hunger, +12 HP' },
  { itemKey: 'water', label: 'Copper Water Vessel', priceMoney: 8, qtyPerPurchase: 2, effectNote: '+40 Thirst, +18 Stamina' },
  { itemKey: 'bandages', label: 'Clean Cloth Bandages', priceMoney: 22, qtyPerPurchase: 2, effectNote: 'Stops bleeding, +25 HP' },
  { itemKey: 'herbal_medicine', label: 'Vaidya Herbal Kadha', priceMoney: 40, qtyPerPurchase: 1, effectNote: 'Speeds recovery, +40 HP' },
  { itemKey: 'timber', label: 'Sahyadri Teak Bundle', priceMoney: 25, qtyPerPurchase: 30, effectNote: 'Construction material' },
  { itemKey: 'stone', label: 'Basalt Stone Blocks', priceMoney: 30, qtyPerPurchase: 25, effectNote: 'Construction & fort repair' },
  { itemKey: 'iron', label: 'Forged Iron Ingots', priceMoney: 45, qtyPerPurchase: 12, effectNote: 'Weapons & fortification' },
] as const;

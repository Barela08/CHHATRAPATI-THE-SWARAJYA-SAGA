import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  MARKET_CATALOG,
  canDemolishBuilding,
  canModifyBuilding,
  classifyInjurySeverity,
  computeMavlaRankTitle,
  evaluateTerritorySuspicion,
  getBlueprintByType,
  getConstructionStateFromProgress,
  resolvePlayerDamageAllowed,
  validateBuildingPlacement,
  type BuildingCategory,
  type BuildingPermission,
  type ConstructionState,
  type InjurySeverity,
  type InjuryStatus,
} from '../src/game/coopSystems';

/**
 * Authoritative Co-op World, Free Building, Hospital Recovery & Life Engine
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Guarantees:
 * - World persists even if original host disconnects or server restarts.
 * - Friendly-fire strictly disabled in normal co-op free-roam.
 * - No permanent death: injury -> rescue window -> nearest Vaidya facility treatment.
 * - Free building persists server-side with Owner / Co-builder / Visitor / Restricted ACL.
 */

export interface CoopWorldRecord {
  worldId: string;
  name: string;
  inviteCode: string;
  hostPlayerId: string | null;
  friendlyFireEnabled: boolean;
  maxPlayers: number;
  campaignYear: number;
  createdAtIso: string;
}

export interface CoopPartyRecord {
  partyId: string;
  worldId: string;
  name: string;
  leaderPlayerId: string;
  sharedObjective: string | null;
  members: Array<{ playerId: string; displayName: string; role: string; joinedAtIso: string }>;
  updatedAtIso: string;
}

export interface MedicalFacilityRecord {
  facilityId: string;
  name: string;
  fortId: string;
  region: string;
  controllerFaction: string;
  vaidyaName: string;
  worldX: number;
  worldZ: number;
}

export interface BuildingRecord {
  buildingId: string;
  worldId: string;
  ownerPlayerId: string;
  ownerDisplayName: string;
  category: BuildingCategory;
  structureType: string;
  label: string;
  x: number;
  y: number;
  z: number;
  rotationYaw: number;
  radiusM: number;
  constructionState: ConstructionState;
  buildProgress: number; // 0..100
  health: number; // 0..100
  upgradeLevel: number; // 1..5
  workersAssigned: number;
  permissions: Record<string, BuildingPermission>;
  storage: Record<string, number>;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PlayerInventory {
  food: number;
  water: number;
  bandages: number;
  herbal_medicine: number;
  timber: number;
  stone: number;
  iron: number;
}

export interface PlayerSkills {
  sword: number;
  riding: number;
  archery: number;
  survival: number;
  construction: number;
  medical: number;
  leadership: number;
  strategy: number;
}

export interface PlayerInjuryState {
  severity: InjurySeverity;
  bleeding: boolean;
  status: InjuryStatus;
  facilityId: string | null;
  facilityName: string | null;
  vaidyaName: string | null;
  rescueExpiresAtIso: string | null;
  treatmentCompletesAtIso: string | null;
  rescuedByPlayerId: string | null;
}

export interface PlayerHorseState {
  horseId: string;
  name: string;
  coatColor: 'bay' | 'chestnut' | 'black' | 'white';
  stamina: number;
  health: number;
  fedLevel: number;
  isMounted: boolean;
  injuryStatus: 'healthy' | 'lame' | 'recovering';
}

export interface PlayerLifeRecord {
  playerId: string;
  displayName: string;
  worldId: string;
  mavlaRole: string;
  clothingStyle: string;
  equippedWeapon: string;
  money: number;
  health: number;
  stamina: number;
  hunger: number;
  thirst: number;
  reputation: number;
  rankTitle: string;
  inventory: PlayerInventory;
  skills: PlayerSkills;
  injury: PlayerInjuryState;
  horse: PlayerHorseState;
  updatedAtIso: string;
}

export interface CoopBroadcastHooks {
  onBuildingChanged?: (action: 'placed' | 'updated' | 'removed', building: BuildingRecord) => void;
  onPlayerLifeChanged?: (action: 'injured' | 'revived' | 'treatment_started' | 'recovered', player: PlayerLifeRecord) => void;
  onPartyChanged?: (party: CoopPartyRecord) => void;
}

interface CoopSnapshotFile {
  schemaVersion: number;
  savedAtIso: string;
  worlds: CoopWorldRecord[];
  parties: CoopPartyRecord[];
  buildings: BuildingRecord[];
  players: PlayerLifeRecord[];
}

const DEFAULT_MEDICAL_FACILITIES: MedicalFacilityRecord[] = [
  { facilityId: 'med_shivneri', name: 'Shivneri Vaidya Shala', fortId: 'shivneri', region: 'Junnar', controllerFaction: 'Swarajya', vaidyaName: 'Vaidya Raghunath', worldX: -10, worldZ: -14 },
  { facilityId: 'med_raigad', name: 'Raigad Royal Aushadhalaya', fortId: 'raigad', region: 'Konkan-Sahyadri', controllerFaction: 'Swarajya', vaidyaName: 'Vaidya Narayan', worldX: -101, worldZ: -428 },
  { facilityId: 'med_rajgad', name: 'Padmavati Field Vaidya Camp', fortId: 'rajgad', region: 'Maval', controllerFaction: 'Swarajya', vaidyaName: 'Vaidya Vishwanath', worldX: 6502, worldZ: -106 },
  { facilityId: 'med_pachad', name: 'Pachad Village Healing Hut', fortId: 'raigad', region: 'Konkan-Sahyadri', controllerFaction: 'Swarajya', vaidyaName: 'Vaidya Ahilya', worldX: -240, worldZ: -520 },
  { facilityId: 'med_sindhudurg', name: 'Sindhudurg Coastal Infirmary', fortId: 'sindhudurg', region: 'Malvan Coast', controllerFaction: 'Swarajya', vaidyaName: 'Vaidya Govind', worldX: 283, worldZ: -61802 },
];

export class CoopWorldAuthority {
  private worlds = new Map<string, CoopWorldRecord>();
  private parties = new Map<string, CoopPartyRecord>();
  private buildings = new Map<string, BuildingRecord>();
  private players = new Map<string, PlayerLifeRecord>();
  private facilities: MedicalFacilityRecord[] = [...DEFAULT_MEDICAL_FACILITIES];
  private snapshotPath: string | null;
  private hooks: CoopBroadcastHooks;

  constructor(options?: { snapshotPath?: string | null; hooks?: CoopBroadcastHooks }) {
    this.snapshotPath =
      options?.snapshotPath === undefined
        ? process.env.WORLD_COOP_SNAPSHOT_PATH || path.resolve(process.cwd(), 'data/coop_world.snapshot.json')
        : options.snapshotPath;
    this.hooks = options?.hooks ?? {};

    // Seed primary persistent co-op realm
    this.worlds.set('swarajya_coop_main', {
      worldId: 'swarajya_coop_main',
      name: 'Swarajya Co-op Realm (1674)',
      inviteCode: 'SWRJ-1674',
      hostPlayerId: null,
      friendlyFireEnabled: false,
      maxPlayers: 24,
      campaignYear: 1674,
      createdAtIso: new Date().toISOString(),
    });

    this.loadSnapshot();
  }

  private loadSnapshot(): void {
    if (!this.snapshotPath) return;
    try {
      if (!fs.existsSync(this.snapshotPath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.snapshotPath, 'utf8')) as CoopSnapshotFile;
      if (!parsed || typeof parsed !== 'object') return;
      if (Array.isArray(parsed.worlds)) {
        for (const w of parsed.worlds) this.worlds.set(w.worldId, w);
      }
      if (Array.isArray(parsed.parties)) {
        for (const p of parsed.parties) this.parties.set(p.partyId, p);
      }
      if (Array.isArray(parsed.buildings)) {
        for (const b of parsed.buildings) this.buildings.set(b.buildingId, b);
      }
      if (Array.isArray(parsed.players)) {
        for (const pl of parsed.players) this.players.set(pl.playerId, pl);
      }
    } catch {
      // Keep default initialized realm safely
    }
  }

  private saveSnapshot(): void {
    if (!this.snapshotPath) return;
    try {
      fs.mkdirSync(path.dirname(this.snapshotPath), { recursive: true });
      const tmp = `${this.snapshotPath}.tmp.${process.pid}.${Date.now()}`;
      const payload: CoopSnapshotFile = {
        schemaVersion: 1,
        savedAtIso: new Date().toISOString(),
        worlds: Array.from(this.worlds.values()),
        parties: Array.from(this.parties.values()),
        buildings: Array.from(this.buildings.values()),
        players: Array.from(this.players.values()),
      };
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, this.snapshotPath);
    } catch {
      // Ignore transient disk write error in read-only sandbox
    }
  }

  public getOrCreatePlayer(playerId: string, displayName?: string, mavlaRole = 'vanguard'): PlayerLifeRecord {
    const existing = this.players.get(playerId);
    if (existing) {
      if (displayName && displayName.trim().length >= 2) {
        existing.displayName = displayName.trim().slice(0, 28);
      }
      this.advanceRecoveryForPlayer(existing);
      return existing;
    }

    const now = new Date().toISOString();
    const record: PlayerLifeRecord = {
      playerId,
      displayName: (displayName || `Mavla-${playerId.slice(-4)}`).slice(0, 28),
      worldId: 'swarajya_coop_main',
      mavlaRole,
      clothingStyle: 'mavla_angarkha',
      equippedWeapon: 'talwar',
      money: 480,
      health: 100,
      stamina: 100,
      hunger: 90,
      thirst: 88,
      reputation: 100,
      rankTitle: 'New Mavla',
      inventory: {
        food: 4,
        water: 4,
        bandages: 3,
        herbal_medicine: 2,
        timber: 160,
        stone: 120,
        iron: 40,
      },
      skills: {
        sword: 1,
        riding: 1,
        archery: 1,
        survival: 1,
        construction: 1,
        medical: 1,
        leadership: 1,
        strategy: 1,
      },
      injury: {
        severity: 'healthy',
        bleeding: false,
        status: 'active',
        facilityId: null,
        facilityName: null,
        vaidyaName: null,
        rescueExpiresAtIso: null,
        treatmentCompletesAtIso: null,
        rescuedByPlayerId: null,
      },
      horse: {
        horseId: `horse_${playerId.slice(-6)}`,
        name: 'Bhima (Deccani)',
        coatColor: 'bay',
        stamina: 100,
        health: 100,
        fedLevel: 88,
        isMounted: false,
        injuryStatus: 'healthy',
      },
      updatedAtIso: now,
    };
    this.players.set(playerId, record);
    this.saveSnapshot();
    return record;
  }

  public listWorlds(): CoopWorldRecord[] {
    return Array.from(this.worlds.values());
  }

  public createWorld(params: { name: string; hostPlayerId: string; maxPlayers?: number }): CoopWorldRecord {
    const worldId = `world_${crypto.randomBytes(4).toString('hex')}`;
    const code = `SW-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const world: CoopWorldRecord = {
      worldId,
      name: (params.name || 'Swarajya Co-op World').trim().slice(0, 48),
      inviteCode: code,
      hostPlayerId: params.hostPlayerId,
      friendlyFireEnabled: false,
      maxPlayers: Math.max(2, Math.min(32, Number(params.maxPlayers || 16))),
      campaignYear: 1674,
      createdAtIso: new Date().toISOString(),
    };
    this.worlds.set(worldId, world);
    this.saveSnapshot();
    return world;
  }

  public joinWorldByCode(codeOrId: string, playerId: string, displayName?: string): { ok: boolean; message: string; world?: CoopWorldRecord; player?: PlayerLifeRecord } {
    const q = codeOrId.trim().toLowerCase();
    const world = Array.from(this.worlds.values()).find(
      (w) => w.worldId.toLowerCase() === q || w.inviteCode.toLowerCase() === q
    );
    if (!world) return { ok: false, message: `World or invite code not found: ${codeOrId}` };
    const player = this.getOrCreatePlayer(playerId, displayName);
    player.worldId = world.worldId;
    if (!world.hostPlayerId) world.hostPlayerId = playerId;
    player.updatedAtIso = new Date().toISOString();
    this.saveSnapshot();
    return { ok: true, message: `Joined ${world.name}.`, world, player };
  }

  public listParties(worldId = 'swarajya_coop_main'): CoopPartyRecord[] {
    return Array.from(this.parties.values()).filter((p) => p.worldId === worldId);
  }

  public createOrJoinParty(params: {
    worldId?: string;
    partyId?: string;
    name?: string;
    playerId: string;
    displayName: string;
    role: string;
    sharedObjective?: string;
  }): { ok: boolean; party: CoopPartyRecord } {
    const worldId = params.worldId || 'swarajya_coop_main';
    if (params.partyId && this.parties.has(params.partyId)) {
      const existing = this.parties.get(params.partyId)!;
      if (!existing.members.some((m) => m.playerId === params.playerId)) {
        existing.members.push({
          playerId: params.playerId,
          displayName: params.displayName,
          role: params.role,
          joinedAtIso: new Date().toISOString(),
        });
      }
      if (params.sharedObjective) existing.sharedObjective = params.sharedObjective.slice(0, 120);
      existing.updatedAtIso = new Date().toISOString();
      this.hooks.onPartyChanged?.(existing);
      this.saveSnapshot();
      return { ok: true, party: existing };
    }

    const party: CoopPartyRecord = {
      partyId: `party_${crypto.randomBytes(4).toString('hex')}`,
      worldId,
      name: (params.name || `${params.displayName}'s Mavla Squad`).slice(0, 40),
      leaderPlayerId: params.playerId,
      sharedObjective: params.sharedObjective?.slice(0, 120) || 'Explore Sahyadri & strengthen Swarajya',
      members: [
        {
          playerId: params.playerId,
          displayName: params.displayName,
          role: params.role,
          joinedAtIso: new Date().toISOString(),
        },
      ],
      updatedAtIso: new Date().toISOString(),
    };
    this.parties.set(party.partyId, party);
    this.hooks.onPartyChanged?.(party);
    this.saveSnapshot();
    return { ok: true, party };
  }

  public checkPvpDamageAllowed(worldId: string): boolean {
    const world = this.worlds.get(worldId);
    return resolvePlayerDamageAllowed({
      worldFriendlyFireEnabled: world?.friendlyFireEnabled ?? false,
      attackerIsHumanPlayer: true,
      defenderIsHumanPlayer: true,
    });
  }

  public listMedicalFacilities(): MedicalFacilityRecord[] {
    return [...this.facilities];
  }

  public findNearestFriendlyFacility(x: number, z: number): MedicalFacilityRecord {
    let best = this.facilities[0];
    let bestDist = Infinity;
    for (const f of this.facilities) {
      if (f.controllerFaction !== 'Swarajya') continue;
      const d = Math.hypot(x - f.worldX, z - f.worldZ);
      if (d < bestDist) {
        bestDist = d;
        best = f;
      }
    }
    return best;
  }

  public listBuildings(worldId = 'swarajya_coop_main'): BuildingRecord[] {
    return Array.from(this.buildings.values()).filter((b) => b.worldId === worldId);
  }

  public placeBuilding(params: {
    worldId?: string;
    playerId: string;
    displayName: string;
    structureType: string;
    x: number;
    y?: number;
    z: number;
    rotationYaw?: number;
    territoryController?: string;
    instantCompleteForSmall?: boolean;
  }): { ok: boolean; message: string; building?: BuildingRecord; player?: PlayerLifeRecord } {
    const worldId = params.worldId || 'swarajya_coop_main';
    const bp = getBlueprintByType(params.structureType);
    if (!bp) return { ok: false, message: `Unknown structure blueprint: ${params.structureType}` };

    const check = validateBuildingPlacement({
      structureType: params.structureType,
      x: Number(params.x),
      z: Number(params.z),
      existingBuildings: this.listBuildings(worldId).map((b) => ({
        buildingId: b.buildingId,
        x: b.x,
        z: b.z,
        radiusM: b.radiusM,
      })),
      territoryController: params.territoryController ?? 'Swarajya',
    });
    if (!check.ok) return { ok: false, message: check.reason || 'Invalid placement.' };

    const player = this.getOrCreatePlayer(params.playerId, params.displayName);
    if (
      player.money < bp.costMoney ||
      player.inventory.timber < bp.costTimber ||
      player.inventory.stone < bp.costStone ||
      player.inventory.iron < bp.costIron
    ) {
      return {
        ok: false,
        message: `Need ₹${bp.costMoney}, ${bp.costTimber} timber, ${bp.costStone} stone, ${bp.costIron} iron to build ${bp.label}.`,
      };
    }

    player.money -= bp.costMoney;
    player.inventory.timber -= bp.costTimber;
    player.inventory.stone -= bp.costStone;
    player.inventory.iron -= bp.costIron;
    player.skills.construction = Math.min(10, Number((player.skills.construction + 0.2).toFixed(1)));
    player.reputation += 15;
    player.rankTitle = computeMavlaRankTitle(player.reputation);

    const startProgress = bp.buildDurationSec <= 8 ? 60 : 25;
    const now = new Date().toISOString();
    const building: BuildingRecord = {
      buildingId: `bld_${crypto.randomBytes(5).toString('hex')}`,
      worldId,
      ownerPlayerId: player.playerId,
      ownerDisplayName: player.displayName,
      category: bp.category,
      structureType: bp.type,
      label: bp.label,
      x: Number(Number(params.x).toFixed(2)),
      y: Number(Number(params.y || 0).toFixed(2)),
      z: Number(Number(params.z).toFixed(2)),
      rotationYaw: Number(Number(params.rotationYaw || 0).toFixed(3)),
      radiusM: bp.radiusM,
      constructionState: getConstructionStateFromProgress(startProgress),
      buildProgress: startProgress,
      health: 100,
      upgradeLevel: 1,
      workersAssigned: 1,
      permissions: { [player.playerId]: 'owner' },
      storage: {},
      createdAtIso: now,
      updatedAtIso: now,
    };

    this.buildings.set(building.buildingId, building);
    this.hooks.onBuildingChanged?.('placed', building);
    this.saveSnapshot();

    return {
      ok: true,
      message: `${bp.label} foundation laid (${building.constructionState}, ${building.buildProgress}%). Collaborate to complete!`,
      building,
      player,
    };
  }

  public workOnBuilding(params: {
    buildingId: string;
    playerId: string;
    displayName?: string;
    action: 'build' | 'repair' | 'upgrade';
  }): { ok: boolean; message: string; building?: BuildingRecord } {
    const building = this.buildings.get(params.buildingId);
    if (!building) return { ok: false, message: 'Building not found.' };
    if (!canModifyBuilding(params.playerId, building.ownerPlayerId, building.permissions)) {
      return { ok: false, message: 'You need Owner or Co-builder permission to modify this structure.' };
    }

    const player = this.getOrCreatePlayer(params.playerId, params.displayName);
    if (params.action === 'build') {
      building.buildProgress = Math.min(100, building.buildProgress + 40);
      building.constructionState = getConstructionStateFromProgress(building.buildProgress);
      player.skills.construction = Math.min(10, Number((player.skills.construction + 0.1).toFixed(1)));
    } else if (params.action === 'repair') {
      if (player.inventory.timber < 5 || player.inventory.stone < 5) {
        return { ok: false, message: 'Need 5 timber & 5 stone to repair.' };
      }
      player.inventory.timber -= 5;
      player.inventory.stone -= 5;
      building.health = 100;
    } else if (params.action === 'upgrade') {
      if (building.constructionState !== 'completed') {
        return { ok: false, message: 'Complete construction before upgrading.' };
      }
      if (building.upgradeLevel >= 5) {
        return { ok: false, message: 'Building is already at max level 5.' };
      }
      const stoneCost = 20 * building.upgradeLevel;
      if (player.inventory.stone < stoneCost || player.money < 60) {
        return { ok: false, message: `Need ₹60 and ${stoneCost} stone to upgrade.` };
      }
      player.money -= 60;
      player.inventory.stone -= stoneCost;
      building.upgradeLevel += 1;
    }

    building.updatedAtIso = new Date().toISOString();
    this.hooks.onBuildingChanged?.('updated', building);
    this.saveSnapshot();
    return {
      ok: true,
      message: `${building.label} updated (${building.constructionState} ${building.buildProgress}%, Lv.${building.upgradeLevel}, HP ${building.health}%).`,
      building,
    };
  }

  public grantBuildingPermission(params: {
    buildingId: string;
    ownerPlayerId: string;
    targetPlayerId: string;
    permission: BuildingPermission;
  }): { ok: boolean; message: string; building?: BuildingRecord } {
    const building = this.buildings.get(params.buildingId);
    if (!building) return { ok: false, message: 'Building not found.' };
    if (building.ownerPlayerId !== params.ownerPlayerId) {
      return { ok: false, message: 'Only the building owner can change permissions.' };
    }
    building.permissions[params.targetPlayerId] = params.permission;
    building.updatedAtIso = new Date().toISOString();
    this.hooks.onBuildingChanged?.('updated', building);
    this.saveSnapshot();
    return {
      ok: true,
      message: `Granted "${params.permission}" permission on ${building.label} to ${params.targetPlayerId}.`,
      building,
    };
  }

  public demolishBuilding(buildingId: string, actorId: string): { ok: boolean; message: string } {
    const building = this.buildings.get(buildingId);
    if (!building) return { ok: false, message: 'Building not found.' };
    if (!canDemolishBuilding(actorId, building.ownerPlayerId)) {
      return { ok: false, message: 'Only the structure owner may demolish this building.' };
    }
    this.buildings.delete(buildingId);
    this.hooks.onBuildingChanged?.('removed', building);
    this.saveSnapshot();
    return { ok: true, message: `${building.label} demolished.` };
  }

  /** No permanent death: triggers downed rescue window -> nearest friendly Vaidya facility */
  public injurePlayer(params: {
    playerId: string;
    displayName?: string;
    damageOverflow?: number;
    playerX?: number;
    playerZ?: number;
  }): { ok: boolean; player: PlayerLifeRecord } {
    const player = this.getOrCreatePlayer(params.playerId, params.displayName);
    const info = classifyInjurySeverity(params.damageOverflow ?? 10, player.injury.bleeding);
    const now = Date.now();
    const facility = this.findNearestFriendlyFacility(params.playerX ?? 0, params.playerZ ?? 0);

    player.health = 0;
    player.injury = {
      severity: info.severity,
      bleeding: info.bleeding,
      status: 'downed_awaiting_rescue',
      facilityId: facility.facilityId,
      facilityName: facility.name,
      vaidyaName: facility.vaidyaName,
      rescueExpiresAtIso: new Date(now + info.rescueWindowSec * 1000).toISOString(),
      treatmentCompletesAtIso: null,
      rescuedByPlayerId: null,
    };
    player.updatedAtIso = new Date(now).toISOString();
    this.hooks.onPlayerLifeChanged?.('injured', player);
    this.saveSnapshot();
    return { ok: true, player };
  }

  public reviveTeammate(params: {
    targetPlayerId: string;
    rescuerPlayerId: string;
    rescuerDisplayName?: string;
    useBandage?: boolean;
  }): { ok: boolean; message: string; player?: PlayerLifeRecord } {
    const target = this.players.get(params.targetPlayerId);
    if (!target || target.injury.status !== 'downed_awaiting_rescue') {
      return { ok: false, message: 'Player is not currently awaiting rescue.' };
    }
    const rescuer = this.getOrCreatePlayer(params.rescuerPlayerId, params.rescuerDisplayName);
    if (params.useBandage && rescuer.inventory.bandages > 0) {
      rescuer.inventory.bandages -= 1;
    }

    target.health = params.useBandage ? 60 : 40;
    target.injury = {
      severity: 'minor',
      bleeding: false,
      status: 'active',
      facilityId: null,
      facilityName: null,
      vaidyaName: null,
      rescueExpiresAtIso: null,
      treatmentCompletesAtIso: null,
      rescuedByPlayerId: rescuer.playerId,
    };
    rescuer.skills.medical = Math.min(10, Number((rescuer.skills.medical + 0.3).toFixed(1)));
    rescuer.reputation += 25;
    rescuer.rankTitle = computeMavlaRankTitle(rescuer.reputation);

    this.hooks.onPlayerLifeChanged?.('revived', target);
    this.saveSnapshot();
    return {
      ok: true,
      message: `${rescuer.displayName} revived ${target.displayName} (${target.health} HP).`,
      player: target,
    };
  }

  public sendToMedicalFacility(params: {
    playerId: string;
    useHerbalMedicine?: boolean;
  }): { ok: boolean; message: string; player?: PlayerLifeRecord } {
    const player = this.getOrCreatePlayer(params.playerId);
    const facility = this.facilities.find((f) => f.facilityId === player.injury.facilityId) ?? this.facilities[0];
    let durationSec = player.injury.severity === 'critical' ? 20 : player.injury.severity === 'serious' ? 12 : 6;
    if (params.useHerbalMedicine && player.inventory.herbal_medicine > 0) {
      player.inventory.herbal_medicine -= 1;
      durationSec = Math.max(2, Math.round(durationSec * 0.4));
    }

    player.injury = {
      ...player.injury,
      status: 'in_treatment',
      facilityId: facility.facilityId,
      facilityName: facility.name,
      vaidyaName: facility.vaidyaName,
      rescueExpiresAtIso: null,
      treatmentCompletesAtIso: new Date(Date.now() + durationSec * 1000).toISOString(),
    };
    this.hooks.onPlayerLifeChanged?.('treatment_started', player);
    this.saveSnapshot();
    return {
      ok: true,
      message: `Transported to ${facility.name} under ${facility.vaidyaName} (${durationSec}s recovery). All forts, buildings & gear preserved.`,
      player,
    };
  }

  public advanceRecoveryForPlayer(player: PlayerLifeRecord, nowMs = Date.now()): boolean {
    if (player.injury.status === 'downed_awaiting_rescue' && player.injury.rescueExpiresAtIso) {
      if (Date.parse(player.injury.rescueExpiresAtIso) <= nowMs) {
        this.sendToMedicalFacility({ playerId: player.playerId });
        return true;
      }
    }
    if (player.injury.status === 'in_treatment' && player.injury.treatmentCompletesAtIso) {
      if (Date.parse(player.injury.treatmentCompletesAtIso) <= nowMs) {
        player.health = 100;
        player.stamina = 100;
        player.injury = {
          severity: 'healthy',
          bleeding: false,
          status: 'active',
          facilityId: null,
          facilityName: null,
          vaidyaName: null,
          rescueExpiresAtIso: null,
          treatmentCompletesAtIso: null,
          rescuedByPlayerId: null,
        };
        player.horse.health = 100;
        player.horse.injuryStatus = 'healthy';
        player.updatedAtIso = new Date(nowMs).toISOString();
        this.hooks.onPlayerLifeChanged?.('recovered', player);
        this.saveSnapshot();
        return true;
      }
    }
    return false;
  }

  public advanceAllRecoveries(nowMs = Date.now()): number {
    let changed = 0;
    for (const p of this.players.values()) {
      if (this.advanceRecoveryForPlayer(p, nowMs)) changed += 1;
    }
    return changed;
  }

  public buyMarketItem(params: { playerId: string; itemKey: string }): { ok: boolean; message: string; player?: PlayerLifeRecord } {
    const spec = MARKET_CATALOG.find((m) => m.itemKey === params.itemKey);
    if (!spec) return { ok: false, message: `Unknown market item: ${params.itemKey}` };
    const player = this.getOrCreatePlayer(params.playerId);
    if (player.money < spec.priceMoney) {
      return { ok: false, message: `Insufficient money (need ₹${spec.priceMoney}).` };
    }
    player.money -= spec.priceMoney;
    player.inventory[spec.itemKey] += spec.qtyPerPurchase;
    player.updatedAtIso = new Date().toISOString();
    this.saveSnapshot();
    return {
      ok: true,
      message: `Bought ${spec.qtyPerPurchase}x ${spec.label} for ₹${spec.priceMoney}.`,
      player,
    };
  }

  public consumeItem(params: {
    playerId: string;
    itemKey: 'food' | 'water' | 'bandages' | 'herbal_medicine';
  }): { ok: boolean; message: string; player?: PlayerLifeRecord } {
    const player = this.getOrCreatePlayer(params.playerId);
    if (player.inventory[params.itemKey] <= 0) {
      return { ok: false, message: `No ${params.itemKey.replace('_', ' ')} left in inventory.` };
    }
    player.inventory[params.itemKey] -= 1;
    if (params.itemKey === 'food') {
      player.hunger = Math.min(100, player.hunger + 35);
      player.health = Math.min(100, player.health + 12);
    } else if (params.itemKey === 'water') {
      player.thirst = Math.min(100, player.thirst + 40);
      player.stamina = Math.min(100, player.stamina + 18);
    } else if (params.itemKey === 'bandages') {
      player.injury.bleeding = false;
      player.health = Math.min(100, player.health + 25);
    } else if (params.itemKey === 'herbal_medicine') {
      player.injury.bleeding = false;
      player.health = Math.min(100, player.health + 40);
      if (player.injury.status === 'in_treatment' && player.injury.treatmentCompletesAtIso) {
        player.injury.treatmentCompletesAtIso = new Date(Date.now() + 1000).toISOString();
      }
    }
    player.skills.survival = Math.min(10, Number((player.skills.survival + 0.05).toFixed(2)));
    player.updatedAtIso = new Date().toISOString();
    this.saveSnapshot();
    return { ok: true, message: `Used ${params.itemKey.replace('_', ' ')}.`, player };
  }

  public restAndHorseAction(params: {
    playerId: string;
    action: 'rest' | 'mount' | 'dismount' | 'feed_horse';
  }): { ok: boolean; message: string; player?: PlayerLifeRecord } {
    const player = this.getOrCreatePlayer(params.playerId);
    if (params.action === 'rest') {
      player.stamina = 100;
      player.health = Math.min(100, player.health + 25);
      player.horse.stamina = 100;
    } else if (params.action === 'mount') {
      player.horse.isMounted = true;
      player.skills.riding = Math.min(10, Number((player.skills.riding + 0.1).toFixed(1)));
    } else if (params.action === 'dismount') {
      player.horse.isMounted = false;
    } else if (params.action === 'feed_horse') {
      if (player.inventory.food <= 0) {
        return { ok: false, message: 'Need food in inventory to feed your horse.' };
      }
      player.inventory.food -= 1;
      player.horse.fedLevel = 100;
      player.horse.stamina = 100;
      player.horse.health = Math.min(100, player.horse.health + 20);
      player.horse.injuryStatus = 'healthy';
    }
    player.updatedAtIso = new Date().toISOString();
    this.saveSnapshot();
    return { ok: true, message: `Action "${params.action}" completed.`, player };
  }

  public evaluateTerritoryCheck(params: {
    territoryController: string;
    distanceToGuardM: number;
    isSprinting: boolean;
    weaponDrawn: boolean;
    hasDisguise: boolean;
    playerId: string;
  }) {
    const player = this.getOrCreatePlayer(params.playerId);
    return evaluateTerritorySuspicion({
      territoryController: params.territoryController,
      playerFaction: 'Swarajya',
      distanceToGuardM: params.distanceToGuardM,
      isSprinting: params.isSprinting,
      weaponDrawn: params.weaponDrawn,
      hasDisguise: params.hasDisguise,
      reputationWithFaction: player.reputation,
    });
  }
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  HISTORICAL_ANIMALS,
  HISTORICAL_TREASURE_CATALOG,
  computeStorageWeightKg,
  distributeLootFairly,
  type DestructibleFortStructure,
  type LootShare,
  type LootSourceKind,
} from '../src/game/expansionSystems';

/**
 * Authoritative Siege Destructibles, Military Spoils Loot Distribution,
 * and Persistent Warehouse Storage Engine.
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 */

export interface WarehouseRecord {
  storageId: string;
  storageKind: 'personal' | 'group_party' | 'fort_warehouse';
  label: string;
  ownerId: string;
  maxWeightKg: number;
  currentWeightKg: number;
  items: Record<string, number>;
  updatedAtIso: string;
}

export interface LootDistributionRecord {
  eventId: string;
  fortId: string;
  sourceKind: LootSourceKind;
  totalMoney: number;
  items: Record<string, number>;
  shares: LootShare[];
  distributedAtIso: string;
}

interface ExpansionSnapshotFile {
  schemaVersion: number;
  savedAtIso: string;
  destructibles: DestructibleFortStructure[];
  warehouses: WarehouseRecord[];
  lootLog: LootDistributionRecord[];
  claimedLootKeys: string[];
}

function defaultStructuresForFort(fortId: string): DestructibleFortStructure[] {
  return [
    {
      structureId: `${fortId}_outer_gate`,
      fortId,
      label: 'Outer Timber Gate (Darwaza)',
      structureKind: 'outer_gate',
      hp: 400,
      maxHp: 400,
      isDestroyed: false,
    },
    {
      structureId: `${fortId}_barricade_alpha`,
      fortId,
      label: 'Forward Timber Barricade',
      structureKind: 'barricade',
      hp: 180,
      maxHp: 180,
      isDestroyed: false,
    },
    {
      structureId: `${fortId}_east_parapet`,
      fortId,
      label: 'East Bastion Parapet',
      structureKind: 'bastion_parapet',
      hp: 300,
      maxHp: 300,
      isDestroyed: false,
    },
    {
      structureId: `${fortId}_supply_door`,
      fortId,
      label: 'Military Supply Door',
      structureKind: 'supply_door',
      hp: 150,
      maxHp: 150,
      isDestroyed: false,
    },
  ];
}

export class ExpansionAuthority {
  private destructibles = new Map<string, DestructibleFortStructure>();
  private warehouses = new Map<string, WarehouseRecord>();
  private lootLog: LootDistributionRecord[] = [];
  private claimedLootKeys = new Set<string>();
  private snapshotPath: string | null;

  constructor(options?: { snapshotPath?: string | null }) {
    this.snapshotPath =
      options?.snapshotPath === undefined
        ? process.env.WORLD_EXPANSION_SNAPSHOT_PATH || path.resolve(process.cwd(), 'data/expansion.snapshot.json')
        : options.snapshotPath;

    // Seed destructible gates/barricades for key playable forts
    for (const fortId of ['shivneri', 'sinhagad', 'raigad', 'rajgad', 'pratapgad', 'panhala']) {
      for (const st of defaultStructuresForFort(fortId)) {
        this.destructibles.set(st.structureId, st);
      }
    }

    // Seed shared fort & squad warehouses
    const now = new Date().toISOString();
    this.warehouses.set('wh_raigad_fort', {
      storageId: 'wh_raigad_fort',
      storageKind: 'fort_warehouse',
      label: 'Raigad Royal Treasury & Armoury',
      ownerId: 'swarajya_shared',
      maxWeightKg: 1000,
      currentWeightKg: 0,
      items: { powder_keg: 4, cannon_shot: 6, forged_talwar: 5, swarajya_hon: 20 },
      updatedAtIso: now,
    });
    this.warehouses.set('wh_party_shared', {
      storageId: 'wh_party_shared',
      storageKind: 'group_party',
      label: 'Mavla Squad Shared Supply Chest',
      ownerId: 'swarajya_coop_main',
      maxWeightKg: 350,
      currentWeightKg: 0,
      items: { silver_rupee: 15, zari_textile: 2 },
      updatedAtIso: now,
    });
    for (const wh of this.warehouses.values()) {
      wh.currentWeightKg = computeStorageWeightKg(wh.items);
    }

    this.loadSnapshot();
  }

  private loadSnapshot(): void {
    if (!this.snapshotPath) return;
    try {
      if (!fs.existsSync(this.snapshotPath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.snapshotPath, 'utf8')) as ExpansionSnapshotFile;
      if (!parsed || typeof parsed !== 'object') return;
      if (Array.isArray(parsed.destructibles)) {
        for (const d of parsed.destructibles) this.destructibles.set(d.structureId, d);
      }
      if (Array.isArray(parsed.warehouses)) {
        for (const w of parsed.warehouses) this.warehouses.set(w.storageId, w);
      }
      if (Array.isArray(parsed.lootLog)) this.lootLog = parsed.lootLog.slice(0, 200);
      if (Array.isArray(parsed.claimedLootKeys)) {
        this.claimedLootKeys = new Set(parsed.claimedLootKeys);
      }
    } catch {
      // Keep default seeded records
    }
  }

  private saveSnapshot(): void {
    if (!this.snapshotPath) return;
    try {
      fs.mkdirSync(path.dirname(this.snapshotPath), { recursive: true });
      const tmp = `${this.snapshotPath}.tmp.${process.pid}.${Date.now()}`;
      const payload: ExpansionSnapshotFile = {
        schemaVersion: 1,
        savedAtIso: new Date().toISOString(),
        destructibles: Array.from(this.destructibles.values()),
        warehouses: Array.from(this.warehouses.values()),
        lootLog: this.lootLog.slice(0, 200),
        claimedLootKeys: Array.from(this.claimedLootKeys).slice(-1000),
      };
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmp, this.snapshotPath);
    } catch {
      // Ignore read-only filesystem errors safely
    }
  }

  public getOrCreatePersonalWarehouse(playerId: string, displayName: string): WarehouseRecord {
    const id = `wh_personal_${playerId}`;
    const existing = this.warehouses.get(id);
    if (existing) return existing;
    const wh: WarehouseRecord = {
      storageId: id,
      storageKind: 'personal',
      label: `${displayName}'s Personal Chest`,
      ownerId: playerId,
      maxWeightKg: 120,
      currentWeightKg: 0,
      items: { silver_rupee: 5, forged_talwar: 1 },
      updatedAtIso: new Date().toISOString(),
    };
    wh.currentWeightKg = computeStorageWeightKg(wh.items);
    this.warehouses.set(id, wh);
    this.saveSnapshot();
    return wh;
  }

  public getState(fortId = 'sinhagad', playerId = 'mv_guest', displayName = 'Mavla') {
    const personal = this.getOrCreatePersonalWarehouse(playerId, displayName);
    const structures = Array.from(this.destructibles.values()).filter((s) => s.fortId === fortId);
    if (structures.length === 0) {
      for (const st of defaultStructuresForFort(fortId)) {
        this.destructibles.set(st.structureId, st);
        structures.push(st);
      }
    }
    return {
      fortId,
      structures,
      warehouses: [
        personal,
        this.warehouses.get('wh_party_shared')!,
        this.warehouses.get('wh_raigad_fort')!,
      ].filter(Boolean),
      lootLog: this.lootLog.slice(0, 30),
      treasureCatalog: HISTORICAL_TREASURE_CATALOG,
      animals: HISTORICAL_ANIMALS,
    };
  }

  public fireCannonAtStructure(params: {
    structureId: string;
    weaponKind?: 'cannon' | 'battering_ram' | 'matchlock';
  }): { ok: boolean; message: string; structure?: DestructibleFortStructure; damageApplied?: number } {
    const st = this.destructibles.get(params.structureId);
    if (!st) return { ok: false, message: `Unknown destructible structure: ${params.structureId}` };
    if (st.isDestroyed) return { ok: false, message: `${st.label} is already breached.` };

    const damage = params.weaponKind === 'battering_ram' ? 65 : params.weaponKind === 'matchlock' ? 18 : 95;
    st.hp = Math.max(0, st.hp - damage);
    st.isDestroyed = st.hp === 0;
    this.saveSnapshot();
    return {
      ok: true,
      damageApplied: damage,
      structure: { ...st },
      message: st.isDestroyed
        ? `${st.label} breached! Stone debris & splinters cleared the approach.`
        : `${params.weaponKind || 'cannon'} hit ${st.label} for ${damage} damage (${st.hp}/${st.maxHp} HP).`,
    };
  }

  public repairStructure(params: { structureId: string }): {
    ok: boolean;
    message: string;
    structure?: DestructibleFortStructure;
  } {
    const st = this.destructibles.get(params.structureId);
    if (!st) return { ok: false, message: 'Structure not found.' };
    st.hp = Math.min(st.maxHp, st.hp + 120);
    st.isDestroyed = false;
    this.saveSnapshot();
    return {
      ok: true,
      structure: { ...st },
      message: `Repaired ${st.label} (${st.hp}/${st.maxHp} HP).`,
    };
  }

  public claimMilitaryLoot(params: {
    claimKey: string;
    fortId: string;
    sourceKind: string;
    participantIds: string[];
  }): { ok: boolean; message: string; record?: LootDistributionRecord } {
    const cleanKey = String(params.claimKey || '').trim();
    if (!cleanKey || this.claimedLootKeys.has(cleanKey)) {
      return { ok: false, message: 'This military spoil crate has already been claimed.' };
    }

    const items: Record<string, number> =
      params.sourceKind === 'naval_prize'
        ? { zari_textile: 2, spice_chest: 1, silver_rupee: 12 }
        : params.sourceKind === 'fort_treasury'
          ? { swarajya_hon: 6, pearl_necklace: 1, silver_rupee: 10 }
          : { powder_keg: 2, cannon_shot: 2, forged_talwar: 2, silver_rupee: 10 };

    const totalMoney = params.sourceKind === 'fort_treasury' ? 600 : params.sourceKind === 'naval_prize' ? 420 : 280;
    const dist = distributeLootFairly({
      sourceKind: params.sourceKind,
      participantIds: params.participantIds,
      totalMoney,
      items,
    });
    if (!dist.ok) {
      return { ok: false, message: dist.error || 'Ineligible loot source.' };
    }

    // Deposit each player's fair share directly into their personal persistent warehouse!
    for (const share of dist.shares) {
      const wh = this.getOrCreatePersonalWarehouse(share.playerId, share.playerId);
      for (const [k, v] of Object.entries(share.items)) {
        wh.items[k] = (wh.items[k] || 0) + v;
      }
      wh.currentWeightKg = computeStorageWeightKg(wh.items);
      wh.updatedAtIso = new Date().toISOString();
    }

    const record: LootDistributionRecord = {
      eventId: `loot_${crypto.randomBytes(5).toString('hex')}`,
      fortId: params.fortId,
      sourceKind: params.sourceKind as LootSourceKind,
      totalMoney,
      items,
      shares: dist.shares,
      distributedAtIso: new Date().toISOString(),
    };
    this.lootLog.unshift(record);
    if (this.lootLog.length > 200) this.lootLog.pop();
    this.claimedLootKeys.add(cleanKey);
    this.saveSnapshot();

    return {
      ok: true,
      record,
      message: `Fairly distributed ${totalMoney} coin value across ${dist.shares.length} Mavla(s) from ${params.sourceKind.replace('_', ' ')}.`,
    };
  }

  public transferWarehouseItem(params: {
    fromStorageId: string;
    toStorageId: string;
    itemKey: string;
    qty: number;
  }): { ok: boolean; message: string; from?: WarehouseRecord; to?: WarehouseRecord } {
    const from = this.warehouses.get(params.fromStorageId);
    const to = this.warehouses.get(params.toStorageId);
    if (!from || !to) return { ok: false, message: 'Source or destination warehouse not found.' };
    const qty = Math.max(1, Math.floor(Number(params.qty || 1)));
    const have = from.items[params.itemKey] || 0;
    if (have < qty) {
      return { ok: false, message: `Insufficient ${params.itemKey} in ${from.label}.` };
    }

    const nextToItems = { ...to.items, [params.itemKey]: (to.items[params.itemKey] || 0) + qty };
    const nextWeight = computeStorageWeightKg(nextToItems);
    if (nextWeight > to.maxWeightKg) {
      return {
        ok: false,
        message: `${to.label} capacity exceeded (${nextWeight} kg / ${to.maxWeightKg} kg).`,
      };
    }

    from.items[params.itemKey] = have - qty;
    if (from.items[params.itemKey] <= 0) delete from.items[params.itemKey];
    from.currentWeightKg = computeStorageWeightKg(from.items);
    from.updatedAtIso = new Date().toISOString();

    to.items = nextToItems;
    to.currentWeightKg = nextWeight;
    to.updatedAtIso = new Date().toISOString();
    this.saveSnapshot();

    return {
      ok: true,
      message: `Transferred ${qty}x ${params.itemKey} from ${from.label} to ${to.label}.`,
      from,
      to,
    };
  }
}

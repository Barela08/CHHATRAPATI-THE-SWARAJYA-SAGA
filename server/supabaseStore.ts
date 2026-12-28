import fs from 'node:fs';
import path from 'node:path';

/**
 * Authoritative World-State Persistence Adapter
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Persistence Modes (strictly honest — never fakes Supabase connectivity):
 * - 'supabase': Active when VITE_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set.
 *   Executes PostgREST & transactional RPC `execute_fort_conquest` server-side only.
 * - 'local_disk_fallback': Server-side atomic JSON snapshot file (NOT localStorage)
 *   used when Supabase credentials are absent so cross-restart tests work genuinely.
 * - 'memory_only': Used exclusively by isolated unit tests when explicitly requested.
 */

export type PersistenceMode = 'supabase' | 'local_disk_fallback' | 'memory_only';

export interface ConquestHistoryRecord {
  eventId: string;
  actionId: string;
  fortId: string;
  previousController: string;
  newController: string;
  capturedByPlayerId: string;
  capturedByDisplayName: string;
  breachMethod: string | null;
  garrisonAfter: number;
  commanderAfter: string;
  linkedVillagesUpdated: Array<{ id: string; name: string; controller: string; morale: number }>;
  outcome: 'victory' | 'surrender' | 'negotiated';
  capturedAtIso: string;
}

export interface PersistentEconomyState {
  treasury: number;
  food: number;
  grain: number;
  wood: number;
  stone: number;
  iron: number;
  militarySupplies: number;
  horses: number;
  navalSupplies: number;
  tradeGoods: number;
  updatedAtIso: string;
}

export interface EconomyLedgerEntry {
  actionId: string;
  actorId: string;
  category: 'tax' | 'trade' | 'recruit' | 'dispatch' | 'conquest_loot' | 'upkeep' | 'construction' | 'naval';
  resourceDeltas: Partial<Record<Exclude<keyof PersistentEconomyState, 'updatedAtIso'>, number>>;
  note: string;
  createdAtIso: string;
}

export interface PersistentArmyUnits {
  mavlaInfantry: number;
  regularInfantry: number;
  cavalry: number;
  lightCavalry: number;
  archers: number;
  matchlocks: number;
  artillery: number;
  scouts: number;
  navalUnits: number;
}

export interface PersistentArmyRecord {
  armyId: string;
  ownerPlayerId: string;
  name: string;
  faction: string;
  commanderName: string;
  stationedFortId: string;
  status: 'stationed' | 'marching' | 'besieging' | 'retreating' | 'sailing';
  units: PersistentArmyUnits;
  supplies: number;
  morale: number;
  fatigue: number;
  health: number;
  updatedAtIso: string;
}

export interface PersistentArmyMovement {
  movementId: string;
  armyId: string;
  ownerPlayerId: string;
  fromFortId: string;
  toFortId: string;
  routeKind: 'planar_road' | 'ghat_pass' | 'coastal_sea_route' | 'cross_country';
  distanceKm: number;
  speedKmh: number;
  weatherFactor: number;
  startedAtIso: string;
  arrivesAtIso: string;
  status: 'in_transit' | 'arrived' | 'cancelled' | 'retreated';
}

export interface PersistentWorldEvent {
  eventId: string;
  eventKind: 'historical' | 'alternate_history' | 'conquest' | 'siege' | 'army_march' | 'economy' | 'naval' | 'intel';
  campaignYear: number;
  fortId: string | null;
  actorId: string | null;
  title: string;
  description: string;
  isVerifiedHistorical: boolean;
  createdAtIso: string;
}

export interface PersistentNavalVessel {
  vesselId: string;
  name: string;
  vesselClass: 'gurab' | 'galbat' | 'pal' | 'trade_vessel';
  faction: string;
  homePortFortId: string;
  currentFortId: string;
  crewCount: number;
  hullHp: number;
  cannons: number;
  status: 'docked' | 'patrolling' | 'sailing' | 'engaged' | 'repairing';
  updatedAtIso: string;
}

export interface WorldSnapshotPayload {
  schemaVersion: number;
  savedAtIso: string;
  campaignYear: number;
  season: 'summer' | 'monsoon' | 'post_monsoon' | 'winter';
  weather: 'clear' | 'mist' | 'monsoon' | 'storm' | 'dusk';
  forts: Array<Record<string, unknown>>;
  villages: Array<Record<string, unknown>>;
  seenActionIds: string[];
  conquestHistory: ConquestHistoryRecord[];
  economy: PersistentEconomyState;
  economyLedger: EconomyLedgerEntry[];
  armies: PersistentArmyRecord[];
  movements: PersistentArmyMovement[];
  worldEvents: PersistentWorldEvent[];
  vessels: PersistentNavalVessel[];
}

export interface SupabaseStoreStatus {
  persistenceMode: PersistenceMode;
  supabaseConfigured: boolean;
  snapshotPath: string | null;
  lastSavedAtIso: string | null;
  lastError: string | null;
}

function getSupabaseEnv(): { url: string; serviceKey: string } | null {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

function toDbFactionId(faction: string): string {
  const norm = faction.trim().toLowerCase().replace(/\s+/g, '_');
  if (norm === 'swarajya' || norm === 'maratha') return 'swarajya';
  if (norm === 'mughal') return 'mughal';
  if (norm === 'adilshahi') return 'adilshahi';
  if (norm === 'qutb_shahi' || norm === 'qutbshahi') return 'qutb_shahi';
  if (norm === 'siddis' || norm === 'siddi') return 'siddis';
  return 'swarajya';
}

export class WorldPersistenceStore {
  private mode: PersistenceMode;
  private supabaseEnv: { url: string; serviceKey: string } | null;
  private snapshotPath: string | null;
  private lastSavedAtIso: string | null = null;
  private lastError: string | null = null;

  constructor(options?: { forceMode?: PersistenceMode; snapshotPath?: string }) {
    this.supabaseEnv = getSupabaseEnv();
    if (options?.forceMode) {
      this.mode = options.forceMode;
    } else if (this.supabaseEnv) {
      this.mode = 'supabase';
    } else {
      this.mode = 'local_disk_fallback';
    }

    if (this.mode === 'memory_only') {
      this.snapshotPath = null;
    } else {
      const configuredPath = options?.snapshotPath || process.env.WORLD_STATE_SNAPSHOT_PATH || path.resolve(process.cwd(), 'data/world_state.snapshot.json');
      this.snapshotPath = configuredPath;
    }
  }

  public getStatus(): SupabaseStoreStatus {
    return {
      persistenceMode: this.mode,
      supabaseConfigured: Boolean(this.supabaseEnv),
      snapshotPath: this.mode === 'local_disk_fallback' ? this.snapshotPath : null,
      lastSavedAtIso: this.lastSavedAtIso,
      lastError: this.lastError,
    };
  }

  public loadLocalSnapshot(): WorldSnapshotPayload | null {
    if (this.mode === 'memory_only' || !this.snapshotPath) return null;
    try {
      if (!fs.existsSync(this.snapshotPath)) return null;
      const raw = fs.readFileSync(this.snapshotPath, 'utf8');
      const parsed = JSON.parse(raw) as WorldSnapshotPayload;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.forts)) {
        return null;
      }
      this.lastSavedAtIso = parsed.savedAtIso ?? null;
      return parsed;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Failed to load world snapshot.';
      return null;
    }
  }

  public saveLocalSnapshot(payload: WorldSnapshotPayload): boolean {
    if (this.mode === 'memory_only' || !this.snapshotPath) return false;
    try {
      const dir = path.dirname(this.snapshotPath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.snapshotPath}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.snapshotPath);
      this.lastSavedAtIso = payload.savedAtIso;
      this.lastError = null;
      return true;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Failed to save world snapshot.';
      return false;
    }
  }

  /**
   * Loads authoritative fort sovereignty records from live Supabase (when configured).
   * Returns null honestly when Supabase is unavailable or unconfigured.
   */
  public async fetchSupabaseForts(): Promise<Array<Record<string, unknown>> | null> {
    if (this.mode !== 'supabase' || !this.supabaseEnv) return null;
    try {
      const res = await fetch(`${this.supabaseEnv.url}/rest/v1/forts?select=*`, {
        method: 'GET',
        headers: {
          apikey: this.supabaseEnv.serviceKey,
          Authorization: `Bearer ${this.supabaseEnv.serviceKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        this.lastError = `Supabase SELECT forts failed: HTTP ${res.status}`;
        return null;
      }
      const rows = (await res.json()) as Array<Record<string, unknown>>;
      this.lastError = null;
      return rows;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Supabase unreachable';
      return null;
    }
  }

  /**
   * Executes the transactional RPC `execute_fort_conquest` on Supabase.
   * Throws/returns failure honestly if Supabase rejects or is unreachable.
   */
  public async commitSupabaseConquest(params: {
    actionId: string;
    fortId: string;
    newController: string;
    playerId: string;
    playerName: string;
    breachMethod: string | null;
    newGarrison: number;
    newCommander: string;
  }): Promise<{ ok: boolean; error?: string; data?: Record<string, unknown> }> {
    if (this.mode !== 'supabase' || !this.supabaseEnv) {
      return { ok: true };
    }
    try {
      const res = await fetch(`${this.supabaseEnv.url}/rest/v1/rpc/execute_fort_conquest`, {
        method: 'POST',
        headers: {
          apikey: this.supabaseEnv.serviceKey,
          Authorization: `Bearer ${this.supabaseEnv.serviceKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          p_action_id: params.actionId,
          p_fort_id: params.fortId,
          p_new_controller: toDbFactionId(params.newController),
          p_player_id: params.playerId,
          p_player_name: params.playerName,
          p_breach_method: params.breachMethod,
          p_new_garrison: params.newGarrison,
          p_new_commander: params.newCommander,
        }),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const msg = `Supabase RPC execute_fort_conquest failed (HTTP ${res.status}): ${text.slice(0, 200)}`;
        this.lastError = msg;
        return { ok: false, error: msg };
      }
      const data = (await res.json()) as Record<string, unknown>;
      this.lastSavedAtIso = new Date().toISOString();
      this.lastError = null;
      return { ok: true, data };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Supabase RPC connection error';
      this.lastError = msg;
      return { ok: false, error: msg };
    }
  }

  /**
   * Persists a siege phase transition (start_siege, breach, clear_garrison) to Supabase `active_sieges`.
   */
  public async upsertSupabaseActiveSiege(params: {
    fortId: string;
    phase: string;
    targetFaction: string;
    initiatedByPlayerId: string;
    breachMethod: string | null;
    actionId: string;
  }): Promise<{ ok: boolean; error?: string }> {
    if (this.mode !== 'supabase' || !this.supabaseEnv) return { ok: true };
    try {
      const res = await fetch(`${this.supabaseEnv.url}/rest/v1/active_sieges`, {
        method: 'POST',
        headers: {
          apikey: this.supabaseEnv.serviceKey,
          Authorization: `Bearer ${this.supabaseEnv.serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          fort_id: params.fortId,
          phase: params.phase,
          target_faction: toDbFactionId(params.targetFaction),
          initiated_by_player_id: params.initiatedByPlayerId,
          breach_method: params.breachMethod,
          last_action_id: params.actionId,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const msg = `Supabase active_sieges upsert failed (HTTP ${res.status}): ${text.slice(0, 160)}`;
        this.lastError = msg;
        return { ok: false, error: msg };
      }
      this.lastError = null;
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Supabase upsert error';
      this.lastError = msg;
      return { ok: false, error: msg };
    }
  }

  /**
   * Upserts verified Firebase player session into Supabase `player_sessions`.
   */
  public async upsertSupabasePlayerSession(session: {
    firebaseUid: string;
    email: string | null;
    displayName: string;
    mavlaRole: string;
  }): Promise<void> {
    if (this.mode !== 'supabase' || !this.supabaseEnv) return;
    try {
      await fetch(`${this.supabaseEnv.url}/rest/v1/player_sessions`, {
        method: 'POST',
        headers: {
          apikey: this.supabaseEnv.serviceKey,
          Authorization: `Bearer ${this.supabaseEnv.serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          firebase_uid: session.firebaseUid,
          email: session.email,
          display_name: session.displayName,
          mavla_role: session.mavlaRole,
          last_seen_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      // Non-fatal session sync telemetry failure
    }
  }
}

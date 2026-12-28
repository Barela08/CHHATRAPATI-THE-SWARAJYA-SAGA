import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isValidMavlaRole, type NetworkMavlaRole } from './roomLoop';
import {
  WorldPersistenceStore,
  type ConquestHistoryRecord,
  type EconomyLedgerEntry,
  type PersistentArmyMovement,
  type PersistentArmyRecord,
  type PersistentArmyUnits,
  type PersistentEconomyState,
  type PersistentNavalVessel,
  type PersistentWorldEvent,
  type SupabaseStoreStatus,
  type WorldSnapshotPayload,
} from './supabaseStore';

/**
 * Authoritative Player-Driven Fort Warfare, Army, Economy & Persistence Engine
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Hard Guarantees:
 * - ONLY verified human Mavla players (`isHumanPlayer === true` and role strictly
 *   in `vanguard | jasoos_scout | cliff_climber | sea_raider`) can initiate attacks
 *   (`start_siege` / `declare_siege` via Tutari horn), breach gates, scale cliffs,
 *   execute Jasoosi sabotage, clear garrisons, and physically hoist the Bhagwa Dhwaj.
 * - Zero scripted/background AI-only fort or village captures.
 * - Simultaneous siege lock: at most one active siege per fort at a time.
 * - Real server-side persistence via Supabase RPC (`execute_fort_conquest`) when
 *   configured, or explicit durable server disk snapshot (`local_disk_fallback`).
 * - Real economy ledger & unit recruitment/dispatch with Haversine distance,
 *   terrain, weather, and unit-speed movement (no teleportation).
 * - Chhatrapati Shivaji Maharaj AI strictly reacts with Marathi/Hindi voice orders.
 */

export type FortController =
  | 'Swarajya'
  | 'Mughal'
  | 'Adilshahi'
  | 'Qutb Shahi'
  | 'Siddis';

export type SiegePhase =
  | 'peace'
  | 'siege_declared'
  | 'outer_breach'
  | 'garrison_cleared';

export type FortWarActionType =
  | 'start_siege'
  | 'declare_siege'
  | 'breach_gate'
  | 'cliff_infiltrate'
  | 'jasoosi_sabotage'
  | 'clear_garrison'
  | 'hoist_bhagwa';

export type WorldWeatherMode = 'clear' | 'mist' | 'monsoon' | 'storm' | 'dusk';

export interface FortWarState {
  fortId: string;
  name: string;
  nameMr: string;
  category: 'giri_durg' | 'jala_durg' | 'bhui_kot' | 'coastal_fort';
  region: string;
  lat: number;
  lon: number;
  elevationM: number;
  defenceStrength: number;
  garrison: number;
  supplies: number;
  commander: string;
  historicalYear: number;
  historicalNote: string;
  approachModes: string[];
  currentController: FortController;
  targetFaction: FortController | null;
  phase: SiegePhase;
  initiatedByPlayerId: string | null;
  breachMethod: 'gate' | 'cliff' | 'sabotage' | null;
  lastActionId: string | null;
  lastShivajiOrderMr: string | null;
  lastShivajiOrderHi: string | null;
  captureCount: number;
  updatedAtIso: string;
}

export interface VillageSovereigntyState {
  id: string;
  name: string;
  nearFort: string;
  controller: FortController;
  morale: number;
  taxIncome: number;
  disguiseSecurity: number;
}

export interface FortWarActionInput {
  actionId: string;
  fortId: string;
  actorId: string;
  actorDisplayName?: string;
  actorRole: unknown;
  isHumanPlayer: boolean;
  action: FortWarActionType;
  targetFaction?: FortController;
}

export interface FortFlagSwapEvent {
  fortId: string;
  previousController: FortController;
  newController: FortController;
  hoistedBy: string;
  shivajiOrderMr: string;
  shivajiOrderHi: string;
}

export interface FortWarActionResult {
  ok: boolean;
  code?:
    | 'human_only_war_required'
    | 'invalid_mavla_role'
    | 'fort_not_found'
    | 'duplicate_action'
    | 'invalid_phase_transition'
    | 'siege_already_active'
    | 'already_controlled_by_swarajya'
    | 'persistence_error';
  message: string;
  fort?: FortWarState;
  updatedVillages?: VillageSovereigntyState[];
  conquestEvent?: ConquestHistoryRecord;
  shivajiOrder?: {
    speaker: 'Chhatrapati Shivaji Maharaj (AI)';
    mr: string;
    hi: string;
  };
}

interface ManifestFort {
  id: string;
  name: string;
  nameMr: string;
  category: 'giri_durg' | 'jala_durg' | 'bhui_kot' | 'coastal_fort';
  region?: string;
  lat?: number;
  lon?: number;
  elevationM?: number;
  defenceStrength?: number;
  garrison?: number;
  supplies?: number;
  commander?: string;
  historicalYear?: number;
  historicalNote?: string;
  approachModes?: string[];
  initialController: FortController;
}

interface ManifestVillage {
  id: string;
  name: string;
  nearFort: string;
}

interface RouteEntry {
  id: string;
  from: string;
  to: string;
  passName?: string;
}

export interface FortWarAuthorityOptions {
  store?: WorldPersistenceStore;
  onWorldEvent?: (ev: PersistentWorldEvent) => void;
  onArmyDispatched?: (mov: PersistentArmyMovement, army: PersistentArmyRecord) => void;
  onEconomyUpdated?: (eco: PersistentEconomyState) => void;
}

export const VALID_CONTROLLERS: readonly FortController[] = [
  'Swarajya',
  'Mughal',
  'Adilshahi',
  'Qutb Shahi',
  'Siddis',
] as const;

export const UNIT_COSTS: Record<
  keyof PersistentArmyUnits,
  { batch: number; treasury: number; grain: number; iron: number; wood: number; horses: number; navalSupplies: number; speedKmh: number }
> = {
  mavlaInfantry: { batch: 250, treasury: 200, grain: 80, iron: 40, wood: 10, horses: 0, navalSupplies: 0, speedKmh: 5.0 },
  regularInfantry: { batch: 200, treasury: 180, grain: 70, iron: 35, wood: 10, horses: 0, navalSupplies: 0, speedKmh: 4.5 },
  cavalry: { batch: 150, treasury: 350, grain: 90, iron: 50, wood: 0, horses: 150, navalSupplies: 0, speedKmh: 11.0 },
  lightCavalry: { batch: 120, treasury: 300, grain: 70, iron: 30, wood: 0, horses: 120, navalSupplies: 0, speedKmh: 13.5 },
  archers: { batch: 150, treasury: 220, grain: 55, iron: 20, wood: 45, horses: 0, navalSupplies: 0, speedKmh: 5.2 },
  matchlocks: { batch: 100, treasury: 280, grain: 50, iron: 80, wood: 25, horses: 0, navalSupplies: 0, speedKmh: 4.3 },
  artillery: { batch: 20, treasury: 500, grain: 40, iron: 160, wood: 90, horses: 0, navalSupplies: 0, speedKmh: 2.6 },
  scouts: { batch: 80, treasury: 190, grain: 35, iron: 10, wood: 0, horses: 40, navalSupplies: 0, speedKmh: 12.0 },
  navalUnits: { batch: 2, treasury: 600, grain: 60, iron: 90, wood: 260, horses: 0, navalSupplies: 120, speedKmh: 14.0 },
};

export const WEATHER_SPEED_MULTIPLIER: Record<WorldWeatherMode, number> = {
  clear: 1.0,
  dusk: 0.9,
  mist: 0.78,
  monsoon: 0.62,
  storm: 0.42,
};

const SHIVAJI_REACTIVE_ORDERS: Record<FortWarActionType, { mr: string; hi: string }> = {
  start_siege: {
    mr: 'तुतारी फुंका! हल्ला चालू करा! मावळ्यांनो, स्वराज्याची शान राखून गडाला वेढा घाला.',
    hi: 'तुतारी फूंको! हल्ला चालू करो! मावलो, स्वराज्य की शान रखकर किले को घेरो।',
  },
  declare_siege: {
    mr: 'मावळ्यांनो, शत्रूच्या गडाकडे कूच करा! स्वराज्याची शान राखून शिस्तीने वेढा घाला.',
    hi: 'मावलो, दुर्ग की ओर कूच करो! स्वराज्य की आन रखकर अनुशासन से घेरा डालो।',
  },
  breach_gate: {
    mr: 'महादरवाजा फुटला आहे! ढाल पुढे करा आणि वेगाने आत शिरा!',
    hi: 'महादरवाजा टूट चुका है! ढाल आगे रखो और तेज़ी से भीतर प्रवेश करो!',
  },
  cliff_infiltrate: {
    mr: 'कड्यावरून चढाई यशस्वी झाली! दोर बांधा आणि गनिमी काव्याने पहारेकऱ्यांना गाठा.',
    hi: 'चट्टान से चढ़ाई सफल हुई! रस्सी बांधो और गनीमी कावा से पहरेदारों को घेरो।',
  },
  jasoosi_sabotage: {
    mr: 'जासूस गुप्तहेरांनी उत्तम काम केले! शत्रूची फळी खिळखिळी झाली आहे.',
    hi: 'जासूस गुप्तचरों ने उत्तम कार्य किया! शत्रु की रक्षा-पंक्ति कमज़ोर हो चुकी है।',
  },
  clear_garrison: {
    mr: 'गडावरील शत्रूचा पाडाव झाला आहे! आता बुरुजावर जाऊन भगवा फडकवा!',
    hi: 'किले की शत्रु सेना परास्त हो चुकी है! अब बुर्ज पर जाकर भगवा फहराओ!',
  },
  hoist_bhagwa: {
    mr: 'हर हर महादेव! हा गड पुन्हा स्वराज्याच्या ताब्यात आला आहे — भगवा ध्वज मानाने फडकत आहे!',
    hi: 'हर हर महादेव! यह किला पुनः स्वराज्य के अधीन हुआ — भगवा ध्वज शान से लहरा रहा है!',
  },
};

export function loadEmpireManifest(
  manifestPath = path.resolve(process.cwd(), 'public/assets/world_empire_manifest.json')
): {
  forts: ManifestFort[];
  villages: ManifestVillage[];
  planarTradeRoads?: RouteEntry[];
  coastalSeaRoutes?: RouteEntry[];
} {
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    forts: ManifestFort[];
    villages?: ManifestVillage[];
    planarTradeRoads?: RouteEntry[];
    coastalSeaRoutes?: RouteEntry[];
  };
  return {
    forts: raw.forts,
    villages: raw.villages ?? [],
    planarTradeRoads: raw.planarTradeRoads ?? [],
    coastalSeaRoutes: raw.coastalSeaRoutes ?? [],
  };
}

/** Great-circle Haversine distance between two coordinates in kilometers */
export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

export function computeArmyMarchSpeedKmh(
  units: PersistentArmyUnits,
  routeKind: PersistentArmyMovement['routeKind'],
  weather: WorldWeatherMode
): number {
  let minSpeed = 14.0;
  const landTypes: Array<keyof PersistentArmyUnits> = [
    'mavlaInfantry',
    'regularInfantry',
    'cavalry',
    'lightCavalry',
    'archers',
    'matchlocks',
    'artillery',
    'scouts',
  ];

  if (routeKind === 'coastal_sea_route') {
    minSpeed = units.navalUnits > 0 ? 14.0 : 8.5;
  } else {
    let anyLand = false;
    for (const k of landTypes) {
      if (units[k] > 0) {
        anyLand = true;
        minSpeed = Math.min(minSpeed, UNIT_COSTS[k].speedKmh);
      }
    }
    if (!anyLand) minSpeed = 5.0;
  }

  const terrainFactor =
    routeKind === 'planar_road'
      ? 1.0
      : routeKind === 'ghat_pass'
        ? 0.72
        : routeKind === 'coastal_sea_route'
          ? 1.15
          : 0.62;
  const weatherFactor = WEATHER_SPEED_MULTIPLIER[weather] ?? 1.0;
  return Number(Math.max(1.2, minSpeed * terrainFactor * weatherFactor).toFixed(2));
}

export function fromDbFactionId(raw: unknown): FortController {
  const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, '_');
  if (s === 'mughal') return 'Mughal';
  if (s === 'adilshahi') return 'Adilshahi';
  if (s === 'qutb_shahi' || s === 'qutbshahi') return 'Qutb Shahi';
  if (s === 'siddis' || s === 'siddi') return 'Siddis';
  return 'Swarajya';
}

function createInitialEconomy(): PersistentEconomyState {
  return {
    treasury: 12450,
    food: 5000,
    grain: 4300,
    wood: 8200,
    stone: 5400,
    iron: 6750,
    militarySupplies: 2200,
    horses: 620,
    navalSupplies: 950,
    tradeGoods: 1800,
    updatedAtIso: new Date().toISOString(),
  };
}

function createInitialArmy(): PersistentArmyRecord {
  return {
    armyId: 'army_swarajya_main',
    ownerPlayerId: 'swarajya_shared',
    name: 'Swarajya Royal Vanguard',
    faction: 'Swarajya',
    commanderName: 'Sarsenapati',
    stationedFortId: 'raigad',
    status: 'stationed',
    units: {
      mavlaInfantry: 2200,
      regularInfantry: 800,
      cavalry: 1200,
      lightCavalry: 600,
      archers: 900,
      matchlocks: 300,
      artillery: 240,
      scouts: 220,
      navalUnits: 28,
    },
    supplies: 94,
    morale: 90,
    fatigue: 8,
    health: 100,
    updatedAtIso: new Date().toISOString(),
  };
}

function createInitialVessels(): PersistentNavalVessel[] {
  const now = new Date().toISOString();
  return [
    {
      vesselId: 'ship_bhavani_gurab',
      name: 'Bhavani Gurab',
      vesselClass: 'gurab',
      faction: 'Swarajya',
      homePortFortId: 'sindhudurg',
      currentFortId: 'sindhudurg',
      crewCount: 68,
      hullHp: 100,
      cannons: 12,
      status: 'docked',
      updatedAtIso: now,
    },
    {
      vesselId: 'ship_khanderi_galbat',
      name: 'Khanderi Galbat',
      vesselClass: 'galbat',
      faction: 'Swarajya',
      homePortFortId: 'khanderi',
      currentFortId: 'khanderi',
      crewCount: 42,
      hullHp: 100,
      cannons: 6,
      status: 'patrolling',
      updatedAtIso: now,
    },
    {
      vesselId: 'ship_vijaydurg_pal',
      name: 'Vijaydurg Pal',
      vesselClass: 'pal',
      faction: 'Swarajya',
      homePortFortId: 'vijaydurg',
      currentFortId: 'vijaydurg',
      crewCount: 95,
      hullHp: 100,
      cannons: 18,
      status: 'docked',
      updatedAtIso: now,
    },
    {
      vesselId: 'ship_malvan_trader',
      name: 'Konkan Vyapar Vessel',
      vesselClass: 'trade_vessel',
      faction: 'Swarajya',
      homePortFortId: 'suvarnadurg',
      currentFortId: 'suvarnadurg',
      crewCount: 24,
      hullHp: 96,
      cannons: 2,
      status: 'docked',
      updatedAtIso: now,
    },
  ];
}

export class FortWarAuthority {
  private forts = new Map<string, FortWarState>();
  private villages = new Map<string, VillageSovereigntyState>();
  private roads: RouteEntry[] = [];
  private seaRoutes: RouteEntry[] = [];
  private seenActionIds = new Set<string>();
  private conquestHistory: ConquestHistoryRecord[] = [];
  private economy: PersistentEconomyState = createInitialEconomy();
  private economyLedger: EconomyLedgerEntry[] = [];
  private armies = new Map<string, PersistentArmyRecord>();
  private movements = new Map<string, PersistentArmyMovement>();
  private worldEvents: PersistentWorldEvent[] = [];
  private vessels = new Map<string, PersistentNavalVessel>();
  private campaignYear = 1674;
  private season: WorldSnapshotPayload['season'] = 'post_monsoon';
  private weather: WorldWeatherMode = 'clear';

  private onFlagSwap?: (event: FortFlagSwapEvent) => void;
  private onWorldEvent?: (ev: PersistentWorldEvent) => void;
  private onArmyDispatched?: (mov: PersistentArmyMovement, army: PersistentArmyRecord) => void;
  private onEconomyUpdated?: (eco: PersistentEconomyState) => void;
  private store: WorldPersistenceStore;

  constructor(
    initialData?: {
      forts: ManifestFort[];
      villages?: ManifestVillage[];
      planarTradeRoads?: RouteEntry[];
      coastalSeaRoutes?: RouteEntry[];
    },
    onFlagSwap?: (event: FortFlagSwapEvent) => void,
    options?: FortWarAuthorityOptions
  ) {
    const data = initialData ?? loadEmpireManifest();
    this.roads = data.planarTradeRoads ?? [];
    this.seaRoutes = data.coastalSeaRoutes ?? [];
    this.onFlagSwap = onFlagSwap;
    this.onWorldEvent = options?.onWorldEvent;
    this.onArmyDispatched = options?.onArmyDispatched;
    this.onEconomyUpdated = options?.onEconomyUpdated;
    // Default isolated unit tests (no options.store provided) to memory_only so tests never pollute disk
    this.store = options?.store ?? new WorldPersistenceStore({ forceMode: 'memory_only' });
    const now = new Date().toISOString();

    for (const f of data.forts) {
      this.forts.set(f.id, {
        fortId: f.id,
        name: f.name,
        nameMr: f.nameMr,
        category: f.category,
        region: f.region ?? 'Sahyadri',
        lat: f.lat ?? 18.25,
        lon: f.lon ?? 73.45,
        elevationM: f.elevationM ?? 900,
        defenceStrength: f.defenceStrength ?? 180,
        garrison: f.garrison ?? 1800,
        supplies: f.supplies ?? 82,
        commander: f.commander ?? 'Garrison Officer',
        historicalYear: f.historicalYear ?? 1670,
        historicalNote: f.historicalNote ?? 'Historical fortification of the 17th-century Maratha campaign.',
        approachModes: f.approachModes ?? ['gate_siege'],
        currentController: f.initialController,
        targetFaction: null,
        phase: 'peace',
        initiatedByPlayerId: null,
        breachMethod: null,
        lastActionId: null,
        lastShivajiOrderMr: null,
        lastShivajiOrderHi: null,
        captureCount: 0,
        updatedAtIso: now,
      });
    }

    for (const v of data.villages ?? []) {
      const parent = this.forts.get(v.nearFort);
      const ctrl: FortController = parent?.currentController ?? 'Swarajya';
      this.villages.set(v.id, {
        id: v.id,
        name: v.name,
        nearFort: v.nearFort,
        controller: ctrl,
        morale: ctrl === 'Swarajya' ? 84 : 60,
        taxIncome: ctrl === 'Swarajya' ? 180 : 120,
        disguiseSecurity: ctrl === 'Swarajya' ? 88 : 48,
      });
    }

    const initialArmy = createInitialArmy();
    this.armies.set(initialArmy.armyId, initialArmy);
    for (const ship of createInitialVessels()) {
      this.vessels.set(ship.vesselId, ship);
    }

    // Hydrate durable server-side snapshot if available
    this.hydrateFromLocalSnapshot();
  }

  public async hydrateFromRemoteIfConfigured(): Promise<void> {
    const status = this.store.getStatus();
    if (status.persistenceMode !== 'supabase') return;
    const rows = await this.store.fetchSupabaseForts();
    if (!rows) return;
    for (const row of rows) {
      const id = String(row.id ?? row.fort_id ?? '');
      const existing = this.forts.get(id);
      if (!existing) continue;
      if (row.current_controller) {
        existing.currentController = fromDbFactionId(row.current_controller);
      }
      if (typeof row.garrison_count === 'number') {
        existing.garrison = row.garrison_count;
      }
      if (typeof row.commander_name === 'string' && row.commander_name.trim()) {
        existing.commander = row.commander_name;
      }
      if (typeof row.capture_count === 'number') {
        existing.captureCount = row.capture_count;
      }
      if (row.siege_phase && ['peace', 'siege_declared', 'outer_breach', 'garrison_cleared'].includes(String(row.siege_phase))) {
        existing.phase = String(row.siege_phase) as SiegePhase;
      }
      // Sync linked village sovereignty
      for (const v of this.villages.values()) {
        if (v.nearFort === existing.fortId) {
          v.controller = existing.currentController;
        }
      }
    }
  }

  private hydrateFromLocalSnapshot(): void {
    const snap = this.store.loadLocalSnapshot();
    if (!snap) return;

    if (typeof snap.campaignYear === 'number') this.campaignYear = snap.campaignYear;
    if (snap.season) this.season = snap.season;
    if (snap.weather) this.weather = snap.weather;

    for (const rawFort of snap.forts) {
      const id = String(rawFort.fortId ?? '');
      const existing = this.forts.get(id);
      if (!existing) continue;
      Object.assign(existing, rawFort);
    }
    if (Array.isArray(snap.villages)) {
      for (const rawVillage of snap.villages) {
        const id = String(rawVillage.id ?? '');
        const existing = this.villages.get(id);
        if (!existing) continue;
        Object.assign(existing, rawVillage);
      }
    }
    if (Array.isArray(snap.seenActionIds)) {
      for (const id of snap.seenActionIds) {
        if (typeof id === 'string' && id) this.seenActionIds.add(id);
      }
    }
    if (Array.isArray(snap.conquestHistory)) {
      this.conquestHistory = snap.conquestHistory.slice(0, 500);
    }
    if (snap.economy && typeof snap.economy.treasury === 'number') {
      this.economy = { ...createInitialEconomy(), ...snap.economy };
    }
    if (Array.isArray(snap.economyLedger)) {
      this.economyLedger = snap.economyLedger.slice(0, 500);
    }
    if (Array.isArray(snap.armies) && snap.armies.length > 0) {
      this.armies.clear();
      for (const a of snap.armies) {
        this.armies.set(a.armyId, a);
      }
    }
    if (Array.isArray(snap.movements)) {
      this.movements.clear();
      for (const m of snap.movements) {
        this.movements.set(m.movementId, m);
      }
    }
    if (Array.isArray(snap.worldEvents)) {
      this.worldEvents = snap.worldEvents.slice(0, 300);
    }
    if (Array.isArray(snap.vessels) && snap.vessels.length > 0) {
      this.vessels.clear();
      for (const s of snap.vessels) {
        this.vessels.set(s.vesselId, s);
      }
    }
  }

  private persistSnapshot(): void {
    const status = this.store.getStatus();
    if (status.persistenceMode === 'memory_only') return;
    const payload: WorldSnapshotPayload = {
      schemaVersion: 2,
      savedAtIso: new Date().toISOString(),
      campaignYear: this.campaignYear,
      season: this.season,
      weather: this.weather,
      forts: Array.from(this.forts.values()).map((f) => ({ ...f })),
      villages: Array.from(this.villages.values()).map((v) => ({ ...v })),
      seenActionIds: Array.from(this.seenActionIds).slice(-2000),
      conquestHistory: this.conquestHistory.slice(0, 500),
      economy: { ...this.economy },
      economyLedger: this.economyLedger.slice(0, 500),
      armies: Array.from(this.armies.values()).map((a) => ({ ...a, units: { ...a.units } })),
      movements: Array.from(this.movements.values()).map((m) => ({ ...m })),
      worldEvents: this.worldEvents.slice(0, 300),
      vessels: Array.from(this.vessels.values()).map((s) => ({ ...s })),
    };
    this.store.saveLocalSnapshot(payload);
  }

  private recordWorldEvent(
    eventKind: PersistentWorldEvent['eventKind'],
    title: string,
    description: string,
    fortId: string | null,
    actorId: string | null,
    isVerifiedHistorical = false
  ): PersistentWorldEvent {
    const ev: PersistentWorldEvent = {
      eventId: `evt_${crypto.randomBytes(6).toString('hex')}`,
      eventKind,
      campaignYear: this.campaignYear,
      fortId,
      actorId,
      title,
      description,
      isVerifiedHistorical,
      createdAtIso: new Date().toISOString(),
    };
    this.worldEvents.unshift(ev);
    if (this.worldEvents.length > 300) this.worldEvents.pop();
    this.onWorldEvent?.(ev);
    return ev;
  }

  private appendLedger(
    actionId: string,
    actorId: string,
    category: EconomyLedgerEntry['category'],
    resourceDeltas: EconomyLedgerEntry['resourceDeltas'],
    note: string
  ): void {
    this.economyLedger.unshift({
      actionId,
      actorId,
      category,
      resourceDeltas,
      note,
      createdAtIso: new Date().toISOString(),
    });
    if (this.economyLedger.length > 500) this.economyLedger.pop();
    this.economy.updatedAtIso = new Date().toISOString();
    this.onEconomyUpdated?.({ ...this.economy });
  }

  public getPersistenceStatus(): SupabaseStoreStatus {
    return this.store.getStatus();
  }

  public listForts(): FortWarState[] {
    return Array.from(this.forts.values()).map((f) => ({ ...f }));
  }

  public listVillages(): VillageSovereigntyState[] {
    return Array.from(this.villages.values()).map((v) => ({ ...v }));
  }

  public getFactionCounts(): Record<FortController, number> {
    const counts: Record<FortController, number> = {
      Swarajya: 0,
      Mughal: 0,
      Adilshahi: 0,
      'Qutb Shahi': 0,
      Siddis: 0,
    };
    for (const f of this.forts.values()) {
      counts[f.currentController] = (counts[f.currentController] ?? 0) + 1;
    }
    return counts;
  }

  public getFort(fortId: string): FortWarState | null {
    const f = this.forts.get(fortId);
    return f ? { ...f } : null;
  }

  public getConquestHistory(limit = 50): ConquestHistoryRecord[] {
    return this.conquestHistory.slice(0, Math.max(1, Math.min(200, limit)));
  }

  public getEmpireSnapshot() {
    this.advanceMovements();
    return {
      campaignYear: this.campaignYear,
      season: this.season,
      weather: this.weather,
      factionCounts: this.getFactionCounts(),
      economy: { ...this.economy },
      economyLedger: this.economyLedger.slice(0, 40),
      armies: Array.from(this.armies.values()).map((a) => ({ ...a, units: { ...a.units } })),
      movements: Array.from(this.movements.values()).map((m) => ({ ...m })),
      vessels: Array.from(this.vessels.values()).map((s) => ({ ...s })),
      worldEvents: this.worldEvents.slice(0, 60),
      conquestHistory: this.conquestHistory.slice(0, 40),
      persistence: this.store.getStatus(),
    };
  }

  public setWeather(weather: WorldWeatherMode, actorId: string): { ok: boolean; weather: WorldWeatherMode } {
    const valid: WorldWeatherMode[] = ['clear', 'mist', 'monsoon', 'storm', 'dusk'];
    if (!valid.includes(weather)) {
      return { ok: false, weather: this.weather };
    }
    this.weather = weather;
    this.season = weather === 'monsoon' || weather === 'storm' ? 'monsoon' : 'post_monsoon';
    this.recordWorldEvent(
      'historical',
      `Weather shifted to ${weather}`,
      `Regional travel speed multiplier is now ${Math.round(WEATHER_SPEED_MULTIPLIER[weather] * 100)}%.`,
      null,
      actorId,
      false
    );
    this.persistSnapshot();
    return { ok: true, weather: this.weather };
  }

  public applyAction(input: FortWarActionInput): FortWarActionResult {
    // 1. Strict Human-Only War Lock ("Halla Sirf Hum Kare")
    if (input.isHumanPlayer !== true || !input.actorId || input.actorId === 'shivaji_ai') {
      return {
        ok: false,
        code: 'human_only_war_required',
        message: 'Only real human Mavla players can initiate or fight fort wars. AI never captures forts automatically.',
      };
    }

    // 2. Strict Mavla-Only Role Allowlist
    if (!isValidMavlaRole(input.actorRole)) {
      return {
        ok: false,
        code: 'invalid_mavla_role',
        message: 'Actor role must be one of: vanguard, jasoos_scout, cliff_climber, sea_raider.',
      };
    }
    const _verifiedRole: NetworkMavlaRole = input.actorRole;
    void _verifiedRole;

    // 3. Fort lookup
    const fort = this.forts.get(input.fortId);
    if (!fort) {
      return {
        ok: false,
        code: 'fort_not_found',
        message: `Unknown fort ID: ${input.fortId}`,
      };
    }

    // 4. Idempotency guard (persisted across server restarts!)
    const cleanActionId = String(input.actionId || '').trim();
    if (!cleanActionId || this.seenActionIds.has(cleanActionId)) {
      return {
        ok: false,
        code: 'duplicate_action',
        message: 'Action ID is empty or already processed.',
      };
    }

    const updatedVillages: VillageSovereigntyState[] = [];
    const now = new Date().toISOString();
    let conquestEvent: ConquestHistoryRecord | undefined;

    switch (input.action) {
      case 'start_siege':
      case 'declare_siege': {
        if (fort.phase !== 'peace') {
          return {
            ok: false,
            code: fort.initiatedByPlayerId && fort.initiatedByPlayerId !== input.actorId
              ? 'siege_already_active'
              : 'invalid_phase_transition',
            message:
              fort.initiatedByPlayerId && fort.initiatedByPlayerId !== input.actorId
                ? `A siege on ${fort.name} is already underway (initiated by ${fort.initiatedByPlayerId}).`
                : `Cannot start siege while fort is in phase: ${fort.phase}.`,
          };
        }
        const nextTarget: FortController =
          input.targetFaction && VALID_CONTROLLERS.includes(input.targetFaction)
            ? input.targetFaction
            : fort.currentController === 'Swarajya'
              ? 'Mughal'
              : 'Swarajya';
        if (nextTarget === fort.currentController) {
          return {
            ok: false,
            code: 'already_controlled_by_swarajya',
            message: `Fort is already controlled by ${fort.currentController}.`,
          };
        }
        fort.phase = 'siege_declared';
        fort.targetFaction = nextTarget;
        fort.initiatedByPlayerId = input.actorId;
        fort.breachMethod = null;
        this.recordWorldEvent(
          'siege',
          `Tutari sounded at ${fort.name}`,
          `${input.actorDisplayName || input.actorId} declared a siege on ${fort.name} (${fort.currentController} -> ${nextTarget}).`,
          fort.fortId,
          input.actorId,
          false
        );
        break;
      }

      case 'breach_gate':
      case 'cliff_infiltrate':
      case 'jasoosi_sabotage': {
        if (fort.phase !== 'siege_declared') {
          return {
            ok: false,
            code: 'invalid_phase_transition',
            message: `Must blow Tutari / start siege before ${input.action} (current phase: ${fort.phase}).`,
          };
        }
        fort.phase = 'outer_breach';
        fort.breachMethod =
          input.action === 'breach_gate'
            ? 'gate'
            : input.action === 'cliff_infiltrate'
              ? 'cliff'
              : 'sabotage';
        fort.garrison = Math.max(0, Math.round(fort.garrison * 0.68));
        this.recordWorldEvent(
          'siege',
          `Outer defenses breached at ${fort.name}`,
          `Method: ${fort.breachMethod}. Remaining garrison: ${fort.garrison}.`,
          fort.fortId,
          input.actorId,
          false
        );
        break;
      }

      case 'clear_garrison': {
        if (fort.phase !== 'outer_breach') {
          return {
            ok: false,
            code: 'invalid_phase_transition',
            message: `Must breach outer defenses before clearing garrison (current phase: ${fort.phase}).`,
          };
        }
        fort.phase = 'garrison_cleared';
        fort.garrison = 0;
        break;
      }

      case 'hoist_bhagwa': {
        if (fort.phase !== 'garrison_cleared') {
          return {
            ok: false,
            code: 'invalid_phase_transition',
            message: `Must clear garrison before hoisting the Bhagwa Dhwaj (current phase: ${fort.phase}).`,
          };
        }
        const previousController = fort.currentController;
        const nextController = fort.targetFaction ?? 'Swarajya';
        const breachMethod = fort.breachMethod;
        fort.currentController = nextController;
        fort.targetFaction = null;
        fort.phase = 'peace';
        fort.initiatedByPlayerId = null;
        fort.breachMethod = null;
        fort.garrison = nextController === 'Swarajya' ? 1200 : 1400;
        fort.commander =
          nextController === 'Swarajya'
            ? `Killedar (${input.actorDisplayName || input.actorId})`
            : 'Garrison Officer';
        fort.captureCount += 1;

        // Propagate sovereignty, morale, tax income & disguise security to connected villages
        for (const v of this.villages.values()) {
          if (v.nearFort === fort.fortId) {
            v.controller = nextController;
            if (nextController === 'Swarajya') {
              v.morale = Math.min(100, v.morale + 18);
              v.taxIncome = Math.round(v.taxIncome * 1.15);
              v.disguiseSecurity = Math.min(100, v.disguiseSecurity + 25);
            } else {
              v.morale = Math.max(20, v.morale - 10);
              v.disguiseSecurity = Math.max(20, v.disguiseSecurity - 15);
            }
            updatedVillages.push({ ...v });
          }
        }

        // Conquest loot into server-authoritative economy ledger
        if (nextController === 'Swarajya') {
          this.economy.treasury += 1200;
          this.economy.grain += 450;
          this.economy.militarySupplies += 180;
          this.appendLedger(
            `loot_${cleanActionId}`,
            input.actorId,
            'conquest_loot',
            { treasury: 1200, grain: 450, militarySupplies: 180 },
            `Captured ${fort.name} from ${previousController}`
          );
        }

        conquestEvent = {
          eventId: `conq_${crypto.randomBytes(6).toString('hex')}`,
          actionId: cleanActionId,
          fortId: fort.fortId,
          previousController,
          newController: nextController,
          capturedByPlayerId: input.actorId,
          capturedByDisplayName: input.actorDisplayName || input.actorId,
          breachMethod,
          garrisonAfter: fort.garrison,
          commanderAfter: fort.commander,
          linkedVillagesUpdated: updatedVillages.map((v) => ({
            id: v.id,
            name: v.name,
            controller: v.controller,
            morale: v.morale,
          })),
          outcome: 'victory',
          capturedAtIso: now,
        };
        this.conquestHistory.unshift(conquestEvent);
        if (this.conquestHistory.length > 500) this.conquestHistory.pop();

        this.recordWorldEvent(
          'conquest',
          `${fort.name} captured by ${nextController}`,
          `${previousController} → ${nextController} by ${conquestEvent.capturedByDisplayName}. Updated villages: ${updatedVillages.map((v) => v.name).join(', ') || 'none'}.`,
          fort.fortId,
          input.actorId,
          false
        );

        const order = SHIVAJI_REACTIVE_ORDERS.hoist_bhagwa;
        this.onFlagSwap?.({
          fortId: fort.fortId,
          previousController,
          newController: nextController,
          hoistedBy: input.actorId,
          shivajiOrderMr: order.mr,
          shivajiOrderHi: order.hi,
        });
        break;
      }

      default:
        return {
          ok: false,
          code: 'invalid_phase_transition',
          message: `Unsupported siege action: ${String(input.action)}`,
        };
    }

    this.seenActionIds.add(cleanActionId);
    if (this.seenActionIds.size > 2000) {
      const oldest = this.seenActionIds.values().next().value;
      if (oldest) this.seenActionIds.delete(oldest);
    }

    const order = SHIVAJI_REACTIVE_ORDERS[input.action];
    fort.lastActionId = cleanActionId;
    fort.lastShivajiOrderMr = order.mr;
    fort.lastShivajiOrderHi = order.hi;
    fort.updatedAtIso = now;

    this.persistSnapshot();

    return {
      ok: true,
      message: `Player action "${input.action}" applied to ${fort.name}.`,
      fort: { ...fort },
      updatedVillages: updatedVillages.length > 0 ? updatedVillages : undefined,
      conquestEvent,
      shivajiOrder: {
        speaker: 'Chhatrapati Shivaji Maharaj (AI)',
        mr: order.mr,
        hi: order.hi,
      },
    };
  }

  /**
   * Async wrapper that commits mutations atomically to Supabase when configured
   * and rolls back local state if the remote database rejects the transaction.
   */
  public async applyActionPersisted(input: FortWarActionInput): Promise<FortWarActionResult> {
    const status = this.store.getStatus();
    if (status.persistenceMode !== 'supabase') {
      return this.applyAction(input);
    }

    const beforeFort = this.forts.get(input.fortId) ? { ...this.forts.get(input.fortId)! } : null;
    const result = this.applyAction(input);
    if (!result.ok || !result.fort) return result;

    if (input.action === 'hoist_bhagwa' && result.conquestEvent) {
      const dbRes = await this.store.commitSupabaseConquest({
        actionId: input.actionId,
        fortId: input.fortId,
        newController: result.fort.currentController,
        playerId: input.actorId,
        playerName: input.actorDisplayName || input.actorId,
        breachMethod: result.conquestEvent.breachMethod,
        newGarrison: result.fort.garrison,
        newCommander: result.fort.commander,
      });
      if (!dbRes.ok) {
        if (beforeFort) this.forts.set(input.fortId, beforeFort);
        this.seenActionIds.delete(input.actionId);
        return {
          ok: false,
          code: 'persistence_error',
          message: dbRes.error || 'Failed to persist fort conquest to Supabase.',
        };
      }
    } else if (result.fort.phase !== 'peace') {
      const dbRes = await this.store.upsertSupabaseActiveSiege({
        fortId: result.fort.fortId,
        phase: result.fort.phase,
        targetFaction: result.fort.targetFaction ?? 'Swarajya',
        initiatedByPlayerId: input.actorId,
        breachMethod: result.fort.breachMethod,
        actionId: input.actionId,
      });
      if (!dbRes.ok) {
        if (beforeFort) this.forts.set(input.fortId, beforeFort);
        this.seenActionIds.delete(input.actionId);
        return {
          ok: false,
          code: 'persistence_error',
          message: dbRes.error || 'Failed to persist active siege state to Supabase.',
        };
      }
    }

    return result;
  }

  public recruitUnits(params: {
    actionId: string;
    actorId: string;
    armyId?: string;
    unitType: keyof PersistentArmyUnits;
    batches?: number;
  }): { ok: boolean; message: string; army?: PersistentArmyRecord; economy?: PersistentEconomyState } {
    const cleanId = String(params.actionId || '').trim();
    if (!cleanId || this.seenActionIds.has(cleanId)) {
      return { ok: false, message: 'Duplicate or empty recruitment action ID.' };
    }
    const spec = UNIT_COSTS[params.unitType];
    if (!spec) {
      return { ok: false, message: `Unknown unit type: ${String(params.unitType)}` };
    }
    const army = this.armies.get(params.armyId || 'army_swarajya_main');
    if (!army) {
      return { ok: false, message: 'Army not found.' };
    }
    const batches = Math.max(1, Math.min(10, Math.floor(Number(params.batches || 1))));

    const costTreasury = spec.treasury * batches;
    const costGrain = spec.grain * batches;
    const costIron = spec.iron * batches;
    const costWood = spec.wood * batches;
    const costHorses = spec.horses * batches;
    const costNaval = spec.navalSupplies * batches;

    if (
      this.economy.treasury < costTreasury ||
      this.economy.grain < costGrain ||
      this.economy.iron < costIron ||
      this.economy.wood < costWood ||
      this.economy.horses < costHorses ||
      this.economy.navalSupplies < costNaval
    ) {
      return {
        ok: false,
        message: 'Insufficient empire resources to recruit selected units.',
        economy: { ...this.economy },
      };
    }

    this.economy.treasury -= costTreasury;
    this.economy.grain -= costGrain;
    this.economy.iron -= costIron;
    this.economy.wood -= costWood;
    this.economy.horses -= costHorses;
    this.economy.navalSupplies -= costNaval;

    const addedCount = spec.batch * batches;
    army.units[params.unitType] += addedCount;
    army.morale = Math.min(100, army.morale + 1);
    army.updatedAtIso = new Date().toISOString();

    this.seenActionIds.add(cleanId);
    this.appendLedger(
      cleanId,
      params.actorId,
      'recruit',
      {
        treasury: -costTreasury,
        grain: -costGrain,
        iron: -costIron,
        wood: -costWood,
        horses: -costHorses,
        navalSupplies: -costNaval,
      },
      `Recruited +${addedCount} ${params.unitType} into ${army.name}`
    );
    this.persistSnapshot();

    return {
      ok: true,
      message: `Recruited +${addedCount} ${params.unitType} into ${army.name}.`,
      army: { ...army, units: { ...army.units } },
      economy: { ...this.economy },
    };
  }

  public dispatchArmy(params: {
    actionId: string;
    actorId: string;
    armyId?: string;
    toFortId: string;
  }): {
    ok: boolean;
    message: string;
    movement?: PersistentArmyMovement;
    army?: PersistentArmyRecord;
    economy?: PersistentEconomyState;
  } {
    const cleanId = String(params.actionId || '').trim();
    if (!cleanId || this.seenActionIds.has(cleanId)) {
      return { ok: false, message: 'Duplicate or empty dispatch action ID.' };
    }
    const army = this.armies.get(params.armyId || 'army_swarajya_main');
    if (!army) return { ok: false, message: 'Army not found.' };

    const dest = this.forts.get(params.toFortId);
    if (!dest) return { ok: false, message: `Unknown destination fort: ${params.toFortId}` };

    if (army.stationedFortId === dest.fortId && army.status === 'stationed') {
      return { ok: false, message: `${army.name} is already stationed at ${dest.name}.` };
    }
    if (army.status === 'marching' || army.status === 'sailing') {
      return { ok: false, message: `${army.name} is already in transit. Retreat first to change orders.` };
    }

    const origin = this.forts.get(army.stationedFortId) ?? this.forts.get('raigad')!;
    const grainCost = 180;
    if (this.economy.grain < grainCost) {
      return { ok: false, message: 'Insufficient grain reserves to supply this march.' };
    }

    const isSea = this.seaRoutes.some(
      (r) =>
        (r.from === origin.fortId && r.to === dest.fortId) ||
        (r.to === origin.fortId && r.from === dest.fortId)
    ) || dest.category === 'jala_durg';

    const isRoad = this.roads.some(
      (r) =>
        (r.from === origin.fortId && r.to === dest.fortId) ||
        (r.to === origin.fortId && r.from === dest.fortId)
    );

    const routeKind: PersistentArmyMovement['routeKind'] = isSea
      ? 'coastal_sea_route'
      : isRoad
        ? dest.elevationM > 1100
          ? 'ghat_pass'
          : 'planar_road'
        : 'cross_country';

    const distanceKm = Math.max(8, haversineDistanceKm(origin.lat, origin.lon, dest.lat, dest.lon));
    const speedKmh = computeArmyMarchSpeedKmh(army.units, routeKind, this.weather);
    // Compressed gameplay travel time (real distance drives relative ETA; 12s..45s so players see real marching without teleport)
    const durationSec = Math.max(10, Math.min(45, Math.round((distanceKm / speedKmh) * 3.5)));
    const startedAt = Date.now();

    const movement: PersistentArmyMovement = {
      movementId: `mov_${crypto.randomBytes(5).toString('hex')}`,
      armyId: army.armyId,
      ownerPlayerId: params.actorId,
      fromFortId: origin.fortId,
      toFortId: dest.fortId,
      routeKind,
      distanceKm,
      speedKmh,
      weatherFactor: WEATHER_SPEED_MULTIPLIER[this.weather],
      startedAtIso: new Date(startedAt).toISOString(),
      arrivesAtIso: new Date(startedAt + durationSec * 1000).toISOString(),
      status: 'in_transit',
    };

    this.economy.grain -= grainCost;
    army.status = routeKind === 'coastal_sea_route' ? 'sailing' : 'marching';
    army.fatigue = Math.min(100, army.fatigue + 12);
    army.supplies = Math.max(20, army.supplies - 8);
    army.updatedAtIso = new Date().toISOString();

    this.movements.set(movement.movementId, movement);
    this.seenActionIds.add(cleanId);
    this.appendLedger(
      cleanId,
      params.actorId,
      'dispatch',
      { grain: -grainCost },
      `Dispatched ${army.name} (${origin.name} → ${dest.name}, ${distanceKm} km)`
    );
    this.recordWorldEvent(
      'army_march',
      `${army.name} marching to ${dest.name}`,
      `${distanceKm} km via ${routeKind.replace(/_/g, ' ')} at ${speedKmh} km/h (ETA ${durationSec}s gameplay time).`,
      dest.fortId,
      params.actorId,
      false
    );
    this.onArmyDispatched?.(movement, army);
    this.persistSnapshot();

    return {
      ok: true,
      message: `Dispatched ${army.name} from ${origin.name} to ${dest.name} (${distanceKm} km, ${speedKmh} km/h, ETA ${durationSec}s).`,
      movement: { ...movement },
      army: { ...army, units: { ...army.units } },
      economy: { ...this.economy },
    };
  }

  public retreatArmy(armyId: string, actorId: string): { ok: boolean; message: string; army?: PersistentArmyRecord } {
    const army = this.armies.get(armyId || 'army_swarajya_main');
    if (!army) return { ok: false, message: 'Army not found.' };

    for (const m of this.movements.values()) {
      if (m.armyId === army.armyId && m.status === 'in_transit') {
        m.status = 'retreated';
      }
    }
    army.status = 'stationed';
    army.morale = Math.max(30, army.morale - 4);
    army.updatedAtIso = new Date().toISOString();

    this.recordWorldEvent(
      'army_march',
      `${army.name} recalled`,
      `Returned to ${army.stationedFortId.toUpperCase()} garrison.`,
      army.stationedFortId,
      actorId,
      false
    );
    this.persistSnapshot();
    return {
      ok: true,
      message: `${army.name} recalled to ${army.stationedFortId.toUpperCase()}.`,
      army: { ...army, units: { ...army.units } },
    };
  }

  public assignCommander(fortId: string, commanderName: string, actorId: string): { ok: boolean; message: string; fort?: FortWarState } {
    const fort = this.forts.get(fortId);
    if (!fort) return { ok: false, message: `Unknown fort: ${fortId}` };
    const clean = String(commanderName || '').trim().slice(0, 42);
    if (clean.length < 2) return { ok: false, message: 'Commander name must be at least 2 characters.' };
    fort.commander = clean;
    fort.updatedAtIso = new Date().toISOString();
    this.recordWorldEvent(
      'historical',
      `Commander appointed at ${fort.name}`,
      `${clean} assigned as Killedar by ${actorId}.`,
      fort.fortId,
      actorId,
      false
    );
    this.persistSnapshot();
    return { ok: true, message: `${clean} appointed Killedar of ${fort.name}.`, fort: { ...fort } };
  }

  public collectVillageTaxes(actionId: string, actorId: string): {
    ok: boolean;
    message: string;
    collected?: number;
    economy?: PersistentEconomyState;
  } {
    const cleanId = String(actionId || '').trim();
    if (!cleanId || this.seenActionIds.has(cleanId)) {
      return { ok: false, message: 'Taxes already collected for this action ID.' };
    }
    let gold = 0;
    let grain = 0;
    for (const v of this.villages.values()) {
      if (v.controller === 'Swarajya') {
        gold += v.taxIncome;
        grain += 60;
      }
    }
    if (gold === 0) {
      return { ok: false, message: 'No Swarajya-controlled villages available for tax collection.' };
    }
    this.economy.treasury += gold;
    this.economy.grain += grain;
    this.economy.food += Math.round(grain * 0.5);
    this.seenActionIds.add(cleanId);
    this.appendLedger(
      cleanId,
      actorId,
      'tax',
      { treasury: gold, grain, food: Math.round(grain * 0.5) },
      `Collected regional revenue from Swarajya villages`
    );
    this.persistSnapshot();
    return {
      ok: true,
      message: `Collected ${gold} treasury and ${grain} grain from Swarajya villages.`,
      collected: gold,
      economy: { ...this.economy },
    };
  }

  public dispatchNavalPatrol(vesselId: string, toFortId: string, actorId: string): {
    ok: boolean;
    message: string;
    vessel?: PersistentNavalVessel;
  } {
    const vessel = this.vessels.get(vesselId);
    if (!vessel) return { ok: false, message: `Unknown vessel: ${vesselId}` };
    const fort = this.forts.get(toFortId);
    if (!fort || (fort.category !== 'jala_durg' && fort.category !== 'coastal_fort')) {
      return { ok: false, message: 'Naval vessels can only sail to coastal or sea forts (Jala Durg).' };
    }
    vessel.currentFortId = fort.fortId;
    vessel.status = 'patrolling';
    vessel.updatedAtIso = new Date().toISOString();
    this.recordWorldEvent(
      'naval',
      `${vessel.name} patrolling ${fort.name}`,
      `Konkan fleet repositioned to waters around ${fort.name}.`,
      fort.fortId,
      actorId,
      false
    );
    this.persistSnapshot();
    return { ok: true, message: `${vessel.name} deployed to patrol ${fort.name}.`, vessel: { ...vessel } };
  }

  /** Resolves in-transit army movements whose ETA has elapsed */
  public advanceMovements(nowMs = Date.now()): number {
    let arrivedCount = 0;
    for (const m of this.movements.values()) {
      if (m.status !== 'in_transit') continue;
      if (Date.parse(m.arrivesAtIso) <= nowMs) {
        m.status = 'arrived';
        const army = this.armies.get(m.armyId);
        const dest = this.forts.get(m.toFortId);
        if (army) {
          army.stationedFortId = m.toFortId;
          army.status = 'stationed';
          army.updatedAtIso = new Date(nowMs).toISOString();
        }
        if (army && dest) {
          this.recordWorldEvent(
            'army_march',
            `${army.name} arrived at ${dest.name}`,
            `Completed ${m.distanceKm} km march via ${m.routeKind.replace(/_/g, ' ')}.`,
            dest.fortId,
            m.ownerPlayerId,
            false
          );
        }
        arrivedCount += 1;
      }
    }
    if (arrivedCount > 0) {
      this.persistSnapshot();
    }
    return arrivedCount;
  }
}

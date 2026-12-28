import fs from 'node:fs';
import path from 'node:path';
import { isValidMavlaRole, type NetworkMavlaRole } from './roomLoop';

/**
 * Authoritative Player-Driven Fort Warfare State Machine ("Halla Sirf Hum Kare")
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Hard Guarantees:
 * - ONLY verified human Mavla players (`isHumanPlayer === true` and role strictly
 *   in `vanguard | jasoos_scout | cliff_climber | sea_raider`) can initiate attacks
 *   (`start_siege` / `declare_siege` via Tutari horn), breach gates, scale cliffs,
 *   execute Jasoosi sabotage, clear garrisons, and physically hoist the Bhagwa Dhwaj.
 * - Zero scripted/background AI-only fort or village captures.
 * - Capturing a fort propagates sovereignty, morale, and disguise security to its
 *   connected villages (gaav) and invokes optional WebSocket flag-swap broadcast.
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
    | 'already_controlled_by_swarajya';
  message: string;
  fort?: FortWarState;
  updatedVillages?: VillageSovereigntyState[];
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

export const VALID_CONTROLLERS: readonly FortController[] = [
  'Swarajya',
  'Mughal',
  'Adilshahi',
  'Qutb Shahi',
  'Siddis',
] as const;

const SHIVAJI_REACTIVE_ORDERS: Record<
  FortWarActionType,
  { mr: string; hi: string }
> = {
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
): { forts: ManifestFort[]; villages: ManifestVillage[] } {
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    forts: ManifestFort[];
    villages?: ManifestVillage[];
  };
  return { forts: raw.forts, villages: raw.villages ?? [] };
}

export class FortWarAuthority {
  private forts = new Map<string, FortWarState>();
  private villages = new Map<string, VillageSovereigntyState>();
  private seenActionIds = new Set<string>();
  private onFlagSwap?: (event: FortFlagSwapEvent) => void;

  constructor(
    initialData?: { forts: ManifestFort[]; villages?: ManifestVillage[] },
    onFlagSwap?: (event: FortFlagSwapEvent) => void
  ) {
    const data = initialData ?? loadEmpireManifest();
    this.onFlagSwap = onFlagSwap;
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
  }

  public listForts(): FortWarState[] {
    return Array.from(this.forts.values()).map((f) => ({ ...f }));
  }

  public listVillages(): VillageSovereigntyState[] {
    return Array.from(this.villages.values()).map((v) => ({ ...v }));
  }

  public getFort(fortId: string): FortWarState | null {
    const f = this.forts.get(fortId);
    return f ? { ...f } : null;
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

    // 4. Idempotency guard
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

    switch (input.action) {
      case 'start_siege':
      case 'declare_siege': {
        if (fort.phase !== 'peace') {
          return {
            ok: false,
            code: 'invalid_phase_transition',
            message: `Cannot start siege while fort is in phase: ${fort.phase}.`,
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
        fort.currentController = nextController;
        fort.targetFaction = null;
        fort.phase = 'peace';
        fort.initiatedByPlayerId = null;
        fort.breachMethod = null;
        fort.garrison = nextController === 'Swarajya' ? 1200 : 1400;
        fort.commander = nextController === 'Swarajya' ? `Killedar (${input.actorId})` : 'Garrison Officer';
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

    return {
      ok: true,
      message: `Player action "${input.action}" applied to ${fort.name}.`,
      fort: { ...fort },
      updatedVillages: updatedVillages.length > 0 ? updatedVillages : undefined,
      shivajiOrder: {
        speaker: 'Chhatrapati Shivaji Maharaj (AI)',
        mr: order.mr,
        hi: order.hi,
      },
    };
  }
}

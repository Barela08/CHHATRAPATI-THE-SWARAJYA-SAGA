import {
  dispatchPigeonIntel,
  evaluateStealthTick,
  type AlertLevel,
  type IntelKind,
  type IntelReport,
  type StealthObserver,
  type StealthTickResult,
} from '../stealthSystem';
import type { DisguiseId } from '../terrainGen';

export interface PigeonDispatchState {
  inFlight: boolean;
  progress: number; // 0..1 flight arc toward Shivaji Maharaj's camp
  lastReport: IntelReport | null;
}

export interface StealthControllerSnapshot {
  suspicion: number;
  alertLevel: AlertLevel;
  disguise: DisguiseId;
  detectedByIds: string[];
  pigeon: PigeonDispatchState;
  intelCount: number;
}

const ROLE_STEALTH_BONUS: Record<string, number> = {
  vanguard: 0.9,
  jasoos: 1.55,
  jasoos_scout: 1.55,
  climber: 1.25,
  cliff_climber: 1.25,
  raider: 1.05,
  sea_raider: 1.05,
};

/**
 * Stateful Jasoosi (Espionage) runtime controller coordinating:
 * - Enemy vision-cone checks & suspicion meter rise/decay
 * - Disguise state (merchant, villager, fakir, enemy_guard, none)
 * - Mavla role multiplier (jasoos_scout gains highest concealment)
 * - Coded pigeon-letter intel drop trigger & flight arc tracking
 */
export class StealthSystem {
  private suspicion = 0;
  private alertLevel: AlertLevel = 'unaware';
  private disguise: DisguiseId = 'none';
  private role = 'vanguard';
  private detectedByIds: string[] = [];
  private intelReports: IntelReport[] = [];
  private pigeonInFlight = false;
  private pigeonProgress = 0;
  private pigeonFlightDurationSec = 4.5;
  private elapsedSec = 0;
  private onIntelDelivered?: (report: IntelReport) => void;

  constructor(options?: {
    initialDisguise?: DisguiseId;
    role?: string;
    onIntelDelivered?: (report: IntelReport) => void;
  }) {
    if (options?.initialDisguise) this.disguise = options.initialDisguise;
    if (options?.role) this.role = options.role;
    this.onIntelDelivered = options?.onIntelDelivered;
  }

  public setDisguise(disguise: DisguiseId): void {
    this.disguise = disguise;
  }

  public setRole(role: string): void {
    this.role = role;
  }

  public step(
    subjectPos: { x: number; z: number; isCrouching: boolean; isSprinting: boolean },
    observers: StealthObserver[],
    dtSec: number,
    inRestrictedZone = true
  ): StealthTickResult {
    const dt = Math.max(0, Math.min(0.25, dtSec));
    this.elapsedSec += dt;

    const result = evaluateStealthTick(
      this.suspicion,
      {
        x: subjectPos.x,
        z: subjectPos.z,
        isCrouching: subjectPos.isCrouching,
        isSprinting: subjectPos.isSprinting,
        disguise: this.disguise,
        roleStealthMultiplier: ROLE_STEALTH_BONUS[this.role] ?? 1.0,
      },
      observers,
      dt,
      inRestrictedZone
    );

    this.suspicion = result.suspicion;
    this.alertLevel = result.alertLevel;
    this.detectedByIds = result.detectedByIds;

    // Advance pigeon delivery flight arc
    if (this.pigeonInFlight) {
      this.pigeonProgress = Math.min(1, this.pigeonProgress + dt / this.pigeonFlightDurationSec);
      if (this.pigeonProgress >= 1) {
        this.pigeonInFlight = false;
        const latest = this.intelReports[0];
        if (latest) {
          this.onIntelDelivered?.(latest);
        }
      }
    }

    return result;
  }

  /**
   * Release a coded-letter messenger pigeon toward Chhatrapati Shivaji Maharaj's camp.
   * Returns null if a pigeon is already airborne or compromised under direct pursuit.
   */
  public triggerPigeonIntel(fortId: string, kind: IntelKind): IntelReport | null {
    if (this.pigeonInFlight) return null;
    if (this.alertLevel === 'compromised') return null;

    const report = dispatchPigeonIntel(fortId, kind, this.elapsedSec);
    this.intelReports = [report, ...this.intelReports];
    this.pigeonInFlight = true;
    this.pigeonProgress = 0;
    return report;
  }

  public getSnapshot(): StealthControllerSnapshot {
    return {
      suspicion: this.suspicion,
      alertLevel: this.alertLevel,
      disguise: this.disguise,
      detectedByIds: [...this.detectedByIds],
      pigeon: {
        inFlight: this.pigeonInFlight,
        progress: Number(this.pigeonProgress.toFixed(3)),
        lastReport: this.intelReports[0] ?? null,
      },
      intelCount: this.intelReports.length,
    };
  }

  public reset(): void {
    this.suspicion = 0;
    this.alertLevel = 'unaware';
    this.detectedByIds = [];
    this.pigeonInFlight = false;
    this.pigeonProgress = 0;
  }
}

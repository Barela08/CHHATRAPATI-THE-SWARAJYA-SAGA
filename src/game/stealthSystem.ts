import type { DisguiseId } from './terrainGen';

/**
 * Jasoosi (Espionage & Stealth) pure simulation system inspired by Bahirji Naik's
 * intelligence network. Evaluates disguise effectiveness, enemy vision cones,
 * dynamic suspicion meters, alertness states, and coded pigeon intel delivery.
 */

export type AlertLevel = 'unaware' | 'suspicious' | 'compromised';

export type IntelKind = 'patrol_timings' | 'hidden_tunnel' | 'treasury_location' | 'guard_relief';

export interface StealthObserver {
  id: string;
  x: number;
  z: number;
  yaw: number; // 0 = +Z forward
  visionRange: number;
  visionHalfAngleRad: number;
  disguisePenetration: number; // 1.0 = normal guard, 1.4 = vigilant officer
}

export interface StealthSubject {
  x: number;
  z: number;
  isCrouching: boolean;
  isSprinting: boolean;
  disguise: DisguiseId;
  roleStealthMultiplier: number;
}

export interface IntelReport {
  id: string;
  fortId: string;
  kind: IntelKind;
  summary: string;
  discoveredAtSec: number;
  deliveredViaPigeon: boolean;
}

export interface DisguiseProfile {
  id: DisguiseId;
  labelEn: string;
  labelMr: string;
  suspicionFactor: number; // lower = better concealment
  restrictedZonePenalty: number;
  description: string;
}

export const DISGUISE_PROFILES: readonly DisguiseProfile[] = [
  {
    id: 'none',
    labelEn: 'Mavla Battle Gear',
    labelMr: 'मावळा लढाऊ पोशाख',
    suspicionFactor: 1.0,
    restrictedZonePenalty: 1.2,
    description: 'Full combat readiness, immediately recognized as Maratha soldier.',
  },
  {
    id: 'villager',
    labelEn: 'Hill Villager',
    labelMr: 'स्थानिक ग्रामस्थ',
    suspicionFactor: 0.55,
    restrictedZonePenalty: 1.0,
    description: 'Blends cleanly in outer villages and supply tracks; scrutinized at gates.',
  },
  {
    id: 'merchant',
    labelEn: 'Grain Merchant',
    labelMr: 'धान्य व्यापारी',
    suspicionFactor: 0.42,
    restrictedZonePenalty: 0.72,
    description: 'Permits access near fort bazaars, granaries, and outer gatehouses.',
  },
  {
    id: 'fakir',
    labelEn: 'Wandering Fakir',
    labelMr: 'भटका फकीर',
    suspicionFactor: 0.35,
    restrictedZonePenalty: 0.65,
    description: 'Attracts minimal attention along camp roads during reconnaissance.',
  },
  {
    id: 'enemy_guard',
    labelEn: 'Garrison Guard Uniform',
    labelMr: 'किल्ला रक्षक वेश',
    suspicionFactor: 0.25,
    restrictedZonePenalty: 0.45,
    description: 'Strongest disguise inside ramparts, compromised if closely inspected.',
  },
];

export function getDisguiseProfile(id: DisguiseId): DisguiseProfile {
  return DISGUISE_PROFILES.find((d) => d.id === id) ?? DISGUISE_PROFILES[0];
}

export interface StealthTickResult {
  suspicion: number; // 0..100
  alertLevel: AlertLevel;
  detectedByIds: string[];
  closestObserverDistance: number;
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function isPointInVisionCone(
  observer: StealthObserver,
  px: number,
  pz: number
): { inCone: boolean; distance: number; angularRatio: number } {
  const dx = px - observer.x;
  const dz = pz - observer.z;
  const distance = Math.hypot(dx, dz);

  if (distance > observer.visionRange) {
    return { inCone: false, distance, angularRatio: 1 };
  }
  if (distance < 0.05) {
    return { inCone: true, distance, angularRatio: 0 };
  }

  const targetYaw = Math.atan2(dx, dz);
  const diff = Math.abs(wrapAngleRad(targetYaw - observer.yaw));
  if (diff > observer.visionHalfAngleRad) {
    return { inCone: false, distance, angularRatio: diff / Math.max(0.01, observer.visionHalfAngleRad) };
  }

  return {
    inCone: true,
    distance,
    angularRatio: diff / Math.max(0.01, observer.visionHalfAngleRad),
  };
}

/**
 * Pure simulation tick updating suspicion [0..100] and alert level.
 */
export function evaluateStealthTick(
  currentSuspicion: number,
  subject: StealthSubject,
  observers: StealthObserver[],
  dtSec: number,
  inRestrictedZone = false
): StealthTickResult {
  const disguise = getDisguiseProfile(subject.disguise);
  const postureFactor = subject.isCrouching ? 0.55 : subject.isSprinting ? 1.45 : 1.0;
  const zoneFactor = inRestrictedZone ? disguise.restrictedZonePenalty : 0.78;
  const stealthDivisor = Math.max(0.5, subject.roleStealthMultiplier);

  let maxGainRate = 0;
  let closestDist = Infinity;
  const detectedByIds: string[] = [];

  for (const obs of observers) {
    const check = isPointInVisionCone(obs, subject.x, subject.z);
    if (check.distance < closestDist) closestDist = check.distance;
    if (!check.inCone) continue;

    detectedByIds.push(obs.id);
    const proximityFactor = 1 - Math.min(1, check.distance / Math.max(1, obs.visionRange));
    const centerFactor = 1 - check.angularRatio * 0.45;
    const gainRate =
      (32 + proximityFactor * 56) *
      centerFactor *
      disguise.suspicionFactor *
      postureFactor *
      zoneFactor *
      obs.disguisePenetration /
      stealthDivisor;

    if (gainRate > maxGainRate) maxGainRate = gainRate;
  }

  const nextSuspicion =
    maxGainRate > 0
      ? Math.min(100, currentSuspicion + maxGainRate * Math.max(0, dtSec))
      : Math.max(0, currentSuspicion - 14 * Math.max(0, dtSec));

  const alertLevel: AlertLevel =
    nextSuspicion >= 80 ? 'compromised' : nextSuspicion >= 30 ? 'suspicious' : 'unaware';

  return {
    suspicion: Number(nextSuspicion.toFixed(1)),
    alertLevel,
    detectedByIds,
    closestObserverDistance: Number.isFinite(closestDist) ? Number(closestDist.toFixed(2)) : -1,
  };
}

/**
 * Create a coded pigeon intel report once a Jasoos finishes observing a target.
 */
export function dispatchPigeonIntel(
  fortId: string,
  kind: IntelKind,
  discoveredAtSec: number
): IntelReport {
  const summaries: Record<IntelKind, string> = {
    patrol_timings: 'Mapped guard rotation gaps at Maha Darwaza & North Rampart.',
    hidden_tunnel: 'Located unguarded drainage postern suitable for Mavla infiltration.',
    treasury_location: 'Confirmed garrison coin vault behind South Darbar annex.',
    guard_relief: 'Identified dusk lantern-relief shift lowering watch density by 30%.',
  };
  return {
    id: `intel_${fortId}_${kind}_${Math.floor(discoveredAtSec * 10)}`,
    fortId,
    kind,
    summary: summaries[kind],
    discoveredAtSec: Number(discoveredAtSec.toFixed(1)),
    deliveredViaPigeon: true,
  };
}

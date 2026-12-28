/**
 * Pure directional melee combat & stealth crouch rules for Chhatrapati: The Swarajya Saga.
 *
 * Maps desktop mouse drag deltas and mobile swipe-arc vectors to four authentic
 * talwar attack angles (left backhand, right forehand, overhead cleave, low thrust),
 * validates untrusted network swing values, and calculates stamina/damage/reach/guard-break
 * modifiers shared between engine, HUD reticle, mobile swipe pad, and 20 Hz AOI sync.
 */

export type SwingDirection = 'left' | 'right' | 'overhead' | 'thrust';

export type NetworkSwingDir = SwingDirection | 'none';

export const VALID_SWING_DIRECTIONS: readonly SwingDirection[] = [
  'left',
  'right',
  'overhead',
  'thrust',
] as const;

export const VALID_NETWORK_SWING_DIRS: readonly NetworkSwingDir[] = [
  'none',
  'left',
  'right',
  'overhead',
  'thrust',
] as const;

export const CROUCH_SPEED_FACTOR = 0.52;
export const PARRY_FLASH_DURATION_SEC = 0.28;
export const SWING_DEADZONE_PX = 6;

export interface DirectionalAttackSpec {
  dir: SwingDirection;
  label: string;
  shortLabel: string;
  damageMultiplier: number;
  reachMultiplier: number;
  staminaCost: number;
  shieldBreakBonus: number;
  lungeSpeed: number;
  /** SVG slash arc path in 120x120 reticle viewBox */
  reticleArcPath: string;
  /** Subtle directional wedge chevron path for armed stance preview */
  stanceChevronPoints: string;
}

const ATTACK_SPECS: Record<SwingDirection, DirectionalAttackSpec> = {
  left: {
    dir: 'left',
    label: 'Backhand Slash',
    shortLabel: 'L→R',
    damageMultiplier: 1.0,
    reachMultiplier: 1.02,
    staminaCost: 12,
    shieldBreakBonus: 0,
    lungeSpeed: 4.1,
    reticleArcPath: 'M36 86 A42 42 0 0 1 42 30',
    stanceChevronPoints: '24,60 32,54 32,66',
  },
  right: {
    dir: 'right',
    label: 'Forehand Slash',
    shortLabel: 'R→L',
    damageMultiplier: 1.04,
    reachMultiplier: 1.02,
    staminaCost: 12,
    shieldBreakBonus: 0,
    lungeSpeed: 4.2,
    reticleArcPath: 'M78 30 A42 42 0 0 1 84 86',
    stanceChevronPoints: '96,60 88,54 88,66',
  },
  overhead: {
    dir: 'overhead',
    label: 'Overhead Cleave',
    shortLabel: '↓',
    damageMultiplier: 1.24,
    reachMultiplier: 0.96,
    staminaCost: 15,
    shieldBreakBonus: 0.22,
    lungeSpeed: 3.6,
    reticleArcPath: 'M38 30 A34 34 0 0 1 82 30',
    stanceChevronPoints: '60,22 54,30 66,30',
  },
  thrust: {
    dir: 'thrust',
    label: 'Low Thrust',
    shortLabel: '↑',
    damageMultiplier: 1.12,
    reachMultiplier: 1.18,
    staminaCost: 13,
    shieldBreakBonus: 0.1,
    lungeSpeed: 5.0,
    reticleArcPath: 'M60 88 L60 34',
    stanceChevronPoints: '60,72 54,66 66,66',
  },
};

export function getDirectionalAttackSpec(dir: SwingDirection): DirectionalAttackSpec {
  return ATTACK_SPECS[dir];
}

/**
 * Resolve directional talwar stance from a pointer drag or touch swipe delta.
 * Uses screen coordinates (+dx right, +dy down):
 * - Dominant left drag (dx < 0) arms `left` backhand slash
 * - Dominant right drag (dx > 0) arms `right` forehand slash
 * - Dominant upward drag (dy < 0) arms `overhead` cleave
 * - Dominant downward drag (dy > 0) arms `thrust` pierce
 */
export function resolveSwingDirectionFromDelta(
  dx: number,
  dy: number,
  fallback: SwingDirection = 'right',
  deadzonePx: number = SWING_DEADZONE_PX
): SwingDirection {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (Math.hypot(dx, dy) < deadzonePx) {
    return fallback;
  }
  if (absX >= absY * 0.92) {
    return dx < 0 ? 'left' : 'right';
  }
  return dy < 0 ? 'overhead' : 'thrust';
}

/**
 * Sanitize untrusted multiplayer swing direction strings from WebSocket payloads.
 */
export function sanitizeNetworkSwingDir(raw: unknown): NetworkSwingDir {
  if (typeof raw !== 'string') return 'none';
  const normalized = raw.trim().toLowerCase();
  return (VALID_NETWORK_SWING_DIRS as readonly string[]).includes(normalized)
    ? (normalized as NetworkSwingDir)
    : 'none';
}

/**
 * Compute movement speed multiplier when crouched in stealth posture.
 * Sprinting overrides crouch seamlessly for quick evasion.
 */
export function computeStealthCrouchFactor(isCrouching: boolean, isSprinting: boolean): number {
  if (isCrouching && !isSprinting) {
    return CROUCH_SPEED_FACTOR;
  }
  return 1.0;
}

/**
 * Compute enemy detection range reduction factor while crouching in grass/shadows.
 */
export function computeCrouchStealthVisibility(isCrouching: boolean, isSprinting: boolean): number {
  if (isCrouching && !isSprinting) {
    return 0.58;
  }
  return 1.0;
}

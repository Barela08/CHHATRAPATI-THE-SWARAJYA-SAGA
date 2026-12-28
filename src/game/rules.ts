import type { AabbCollider, EnemyAiState, EnemyArchetype } from '../types/game';

/**
 * Pure decoupled game simulation rules, terrain height queries, collision math,
 * combat resolution, enemy AI policies, and scoring logic.
 * Zero Babylon.js / DOM dependencies so Node's native test runner tests it directly.
 */

export const ARENA_HALF_SIZE = 34; // Playable Shivneri courtyard plateau radius
export const PLAYER_RADIUS = 0.55;
export const ENEMY_RADIUS = 0.58;
export const GRAVITY = 26;
export const PLAYER_JUMP_SPEED = 10.2;
export const PLAYER_WALK_SPEED = 5.4;
export const PLAYER_RUN_SPEED = 8.4;
export const PLAYER_DODGE_SPEED = 11.8;
export const COYOTE_TIME_SEC = 0.11;
export const JUMP_BUFFER_SEC = 0.13;
export const PARRY_WINDOW_SEC = 0.24;

export interface StaticObstacle extends AabbCollider {}

/**
 * Static stone wall / bastion / terrace obstacles shared across physics collision,
 * 3D environment placement, camera pull-in, and the minimap renderer.
 */
export const FORT_COLLIDERS: StaticObstacle[] = [
  // North Maha Darwaza Left & Right massive flanking bastions (leaving wide central gateway arch open)
  { id: 'gate_west', minX: -14.5, maxX: -4.2, minZ: 21.5, maxZ: 29.0, height: 10.5, blocksCamera: true },
  { id: 'gate_east', minX: 4.2, maxX: 14.5, minZ: 21.5, maxZ: 29.0, height: 10.5, blocksCamera: true },
  // Outer curtain walls (East, West, South-West, South-East)
  { id: 'wall_west_north', minX: -29.5, maxX: -25.5, minZ: 4.0, maxZ: 25.0, height: 7.5, blocksCamera: true },
  { id: 'wall_west_south', minX: -29.5, maxX: -25.5, minZ: -25.0, maxZ: 4.0, height: 7.5, blocksCamera: true },
  { id: 'wall_east_north', minX: 25.5, maxX: 29.5, minZ: 4.0, maxZ: 25.0, height: 7.5, blocksCamera: true },
  { id: 'wall_east_south', minX: 25.5, maxX: 29.5, minZ: -25.0, maxZ: 4.0, height: 7.5, blocksCamera: true },
  { id: 'wall_north_west', minX: -25.5, maxX: -14.5, minZ: 23.2, maxZ: 26.6, height: 7.5, blocksCamera: true },
  { id: 'wall_north_east', minX: 14.5, maxX: 25.5, minZ: 23.2, maxZ: 26.6, height: 7.5, blocksCamera: true },
  { id: 'wall_south', minX: -26.5, maxX: 26.5, minZ: -27.5, maxZ: -24.0, height: 7.8, blocksCamera: true },
  // Royal Darbar pavilion pillars along South terrace edge
  { id: 'pillar_sw', minX: -8.6, maxX: -7.2, minZ: -17.2, maxZ: -15.8, height: 5.5, blocksCamera: false },
  { id: 'pillar_se', minX: 7.2, maxX: 8.6, minZ: -17.2, maxZ: -15.8, height: 5.5, blocksCamera: false },
  { id: 'pillar_sw_mid', minX: -3.2, maxX: -1.8, minZ: -17.2, maxZ: -15.8, height: 5.5, blocksCamera: false },
  { id: 'pillar_se_mid', minX: 1.8, maxX: 3.2, minZ: -17.2, maxZ: -15.8, height: 5.5, blocksCamera: false },
  // Low courtyard cover stones / brazier plinths
  { id: 'plinth_west', minX: -13.2, maxX: -11.4, minZ: 6.2, maxZ: 8.0, height: 1.25, blocksCamera: false },
  { id: 'plinth_east', minX: 11.4, maxX: 13.2, minZ: 6.2, maxZ: 8.0, height: 1.25, blocksCamera: false },
  // Bhagwa flagpole stone dais on West bastion inner side
  { id: 'flag_dais', minX: -19.2, maxX: -15.2, minZ: -4.2, maxZ: -0.2, height: 1.0, blocksCamera: false },
  // Water cistern (Haud) stone curb on East side
  { id: 'cistern_curb', minX: 14.5, maxX: 21.0, minZ: -10.5, maxZ: -4.5, height: 0.72, blocksCamera: false },
];

export const SHIVAJI_TERRACE_POS = { x: 0, z: -19.8 };

/**
 * Deterministic Shivneri plateau terrain elevation function.
 * Flat cobblestone central courtyard (y=0), raised South Royal Darbar terrace (y=1.35)
 * connected by a smooth central stone ramp, gentle rocky rise outside fort walls,
 * and steep Sahyadri cliff drop beyond outer perimeter.
 */
export function getTerrainHeight(x: number, z: number): number {
  // South raised Darbar terrace (where Chhatrapati Shivaji Maharaj AI observes)
  if (z <= -13.0 && z >= -25.0 && Math.abs(x) <= 13.0) {
    if (z >= -16.2) {
      // Smooth central ramp or stepped stone transition
      const t = Math.max(0, Math.min(1, (-13.0 - z) / 3.2));
      return smoothstep(t) * 1.35;
    }
    return 1.35;
  }

  // Slight organic flagstone undulation inside courtyard
  const distFromCenter = Math.hypot(x, z);
  const microWave =
    (Math.sin(x * 0.21) * Math.cos(z * 0.19) + Math.sin((x + z) * 0.08) * 0.5) * 0.08;

  if (Math.abs(x) < 25.0 && z < 23.0 && z > -24.0) {
    // Central combat lane kept flat for crisp footing
    const flatness = Math.max(0, Math.min(1, (distFromCenter - 8) / 14));
    return microWave * flatness;
  }

  // North approach path descending slightly past Maha Darwaza
  if (Math.abs(x) <= 6.5 && z >= 22.0 && z <= 42.0) {
    const t = Math.max(0, Math.min(1, (z - 22.0) / 20.0));
    return -t * 2.2;
  }

  // Outer Sahyadri mountain ridge / drop-off surrounding the fort plateau
  const outerDist = Math.max(Math.abs(x) - 29.0, Math.abs(z) - 27.0);
  if (outerDist > 0) {
    const ridgeNoise =
      Math.sin(x * 0.09) * 1.8 + Math.cos(z * 0.085) * 1.6 + Math.sin((x - z) * 0.04) * 2.4;
    if (outerDist < 12) {
      return -(outerDist / 12) * 5.2 + ridgeNoise * 0.28;
    }
    // Deep valleys rising into distant Sahyadri peaks
    const peakDist = Math.max(0, outerDist - 24);
    const farPeak = Math.min(48, peakDist * 0.65) * (0.65 + 0.35 * Math.sin(Math.atan2(z, x) * 5.0));
    return -5.2 + ridgeNoise * 0.5 + farPeak;
  }

  return microWave;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Clamp actor XZ position inside playable fort courtyard bounds and resolve
 * circle-vs-AABB collisions against fort walls, bastions, pillars, and cistern.
 */
export function resolveCircleObstacles(
  x: number,
  z: number,
  y: number,
  radius: number,
  obstacles: StaticObstacle[] = FORT_COLLIDERS
): { x: number; z: number; collided: boolean } {
  let nx = Math.max(-24.8, Math.min(24.8, x));
  let nz = Math.max(-23.2, Math.min(22.6, z));
  let collided = nx !== x || nz !== z;

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    // Allow jumping cleanly onto low plinths
    if (y >= o.height - 0.15) continue;

    const closestX = Math.max(o.minX, Math.min(nx, o.maxX));
    const closestZ = Math.max(o.minZ, Math.min(nz, o.maxZ));
    const dx = nx - closestX;
    const dz = nz - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      collided = true;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        nx += (dx / dist) * push;
        nz += (dz / dist) * push;
      } else {
        // Inside AABB fallback: push out along nearest axis
        const penLeft = Math.abs(nx - o.minX);
        const penRight = Math.abs(o.maxX - nx);
        const penFront = Math.abs(nz - o.minZ);
        const penBack = Math.abs(o.maxZ - nz);
        const minPen = Math.min(penLeft, penRight, penFront, penBack);
        if (minPen === penLeft) nx = o.minX - radius;
        else if (minPen === penRight) nx = o.maxX + radius;
        else if (minPen === penFront) nz = o.minZ - radius;
        else nz = o.maxZ + radius;
      }
    }
  }

  return { x: nx, z: nz, collided };
}

/**
 * Ray-vs-AABB pull-in check for the third-person camera so it never clips inside fort walls.
 */
export function computeSafeCameraDistance(
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  maxDistance: number,
  obstacles: StaticObstacle[] = FORT_COLLIDERS
): number {
  let bestT = maxDistance;
  const minDist = 2.0;

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (!o.blocksCamera) continue;

    // Slab intersection test in 3D
    const tMinX =
      Math.abs(dirX) < 1e-5
        ? originX >= o.minX && originX <= o.maxX
          ? -Infinity
          : Infinity
        : (o.minX - originX) / dirX;
    const tMaxX =
      Math.abs(dirX) < 1e-5
        ? originX >= o.minX && originX <= o.maxX
          ? Infinity
          : -Infinity
        : (o.maxX - originX) / dirX;
    const tx1 = Math.min(tMinX, tMaxX);
    const tx2 = Math.max(tMinX, tMaxX);

    const tMinZ =
      Math.abs(dirZ) < 1e-5
        ? originZ >= o.minZ && originZ <= o.maxZ
          ? -Infinity
          : Infinity
        : (o.minZ - originZ) / dirZ;
    const tMaxZ =
      Math.abs(dirZ) < 1e-5
        ? originZ >= o.minZ && originZ <= o.maxZ
          ? Infinity
          : -Infinity
        : (o.maxZ - originZ) / dirZ;
    const tz1 = Math.min(tMinZ, tMaxZ);
    const tz2 = Math.max(tMinZ, tMaxZ);

    const tEnter = Math.max(tx1, tz1);
    const tExit = Math.min(tx2, tz2);

    if (tEnter <= tExit && tEnter > 0 && tEnter < bestT) {
      const hitY = originY + dirY * tEnter;
      if (hitY <= o.height + 0.6 && hitY >= -1.0) {
        bestT = Math.max(minDist, tEnter - 0.45);
      }
    }
  }

  return bestT;
}

export interface CombatHitInput {
  baseDamage: number;
  defenderBlocking: boolean;
  defenderBlockElapsedSec: number;
  defenderDodging: boolean;
  defenderStamina: number;
  angleDiffRad: number; // angle between defender forward and direction to attacker (0 = facing attacker)
}

export interface CombatHitResult {
  hpDamage: number;
  staminaCost: number;
  blocked: boolean;
  parried: boolean;
  evaded: boolean;
  guardBroken: boolean;
}

/**
 * Pure melee combat resolution with frontal shield block arc, timed parry window,
 * dodge invulnerability frames, and guard-break stamina depletion.
 */
export function resolveCombatHit(input: CombatHitInput): CombatHitResult {
  if (input.defenderDodging) {
    return {
      hpDamage: 0,
      staminaCost: 0,
      blocked: false,
      parried: false,
      evaded: true,
      guardBroken: false,
    };
  }

  const inFrontArc = Math.abs(input.angleDiffRad) <= Math.PI * 0.52;
  if (input.defenderBlocking && inFrontArc) {
    // Timed parry window
    if (input.defenderBlockElapsedSec <= PARRY_WINDOW_SEC) {
      return {
        hpDamage: 0,
        staminaCost: 6,
        blocked: true,
        parried: true,
        evaded: false,
        guardBroken: false,
      };
    }

    const blockStaminaDrain = Math.round(input.baseDamage * 1.1);
    if (input.defenderStamina >= blockStaminaDrain) {
      return {
        hpDamage: Math.round(input.baseDamage * 0.12),
        staminaCost: blockStaminaDrain,
        blocked: true,
        parried: false,
        evaded: false,
        guardBroken: false,
      };
    }

    // Guard break when stamina exhausted
    return {
      hpDamage: Math.round(input.baseDamage * 0.65),
      staminaCost: input.defenderStamina,
      blocked: false,
      parried: false,
      evaded: false,
      guardBroken: true,
    };
  }

  return {
    hpDamage: Math.round(input.baseDamage),
    staminaCost: 0,
    blocked: false,
    parried: false,
    evaded: false,
    guardBroken: false,
  };
}

/**
 * Normalize angle difference into [-PI, PI].
 */
export function normalizeAngleDiff(angleRad: number): number {
  let a = angleRad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface EnemyArchetypeConfig {
  archetype: EnemyArchetype;
  maxHp: number;
  moveSpeed: number;
  attackRange: number;
  preferredRange: number;
  attackDamage: number;
  windupSec: number;
  activeSec: number;
  recoverSec: number;
  hasShield: boolean;
  scoreValue: number;
}

export const ENEMY_CONFIGS: Record<EnemyArchetype, EnemyArchetypeConfig> = {
  swordsman: {
    archetype: 'swordsman',
    maxHp: 65,
    moveSpeed: 4.1,
    attackRange: 2.3,
    preferredRange: 1.9,
    attackDamage: 14,
    windupSec: 0.56,
    activeSec: 0.22,
    recoverSec: 0.72,
    hasShield: false,
    scoreValue: 150,
  },
  shieldbearer: {
    archetype: 'shieldbearer',
    maxHp: 110,
    moveSpeed: 2.9,
    attackRange: 2.4,
    preferredRange: 2.1,
    attackDamage: 18,
    windupSec: 0.68,
    activeSec: 0.25,
    recoverSec: 0.92,
    hasShield: true,
    scoreValue: 260,
  },
  spearman: {
    archetype: 'spearman',
    maxHp: 75,
    moveSpeed: 4.5,
    attackRange: 3.4,
    preferredRange: 3.1,
    attackDamage: 17,
    windupSec: 0.52,
    activeSec: 0.22,
    recoverSec: 0.8,
    hasShield: false,
    scoreValue: 220,
  },
};

export interface AiPolicyInput {
  archetype: EnemyArchetype;
  state: EnemyAiState;
  distanceToPlayer: number;
  hasAttackToken: boolean;
  stateTimerSec: number;
  strafeSign: number;
}

export interface AiPolicyDecision {
  nextState: EnemyAiState;
  moveForward: number; // -1..1
  moveStrafe: number; // -1..1
  requestToken: boolean;
  releaseToken: boolean;
  dealStrike: boolean;
}

/**
 * Distinct movement and tactical decision policies per enemy archetype.
 * - Swordsman: aggressive chaser closing directly to strike.
 * - Shieldbearer: steady frontal advance holding guard stance.
 * - Spearman: flanking orbiter maintaining spear reach before thrusting.
 */
export function evaluateEnemyAiPolicy(input: AiPolicyInput): AiPolicyDecision {
  const cfg = ENEMY_CONFIGS[input.archetype];

  if (input.state === 'ko') {
    return { nextState: 'ko', moveForward: 0, moveStrafe: 0, requestToken: false, releaseToken: true, dealStrike: false };
  }

  if (input.state === 'stagger') {
    const done = input.stateTimerSec >= 0.42;
    return {
      nextState: done ? 'approach' : 'stagger',
      moveForward: -0.25,
      moveStrafe: 0,
      requestToken: false,
      releaseToken: true,
      dealStrike: false,
    };
  }

  if (input.state === 'windup') {
    if (input.stateTimerSec >= cfg.windupSec) {
      return {
        nextState: 'attack',
        moveForward: input.archetype === 'spearman' ? 0.6 : 0.35,
        moveStrafe: 0,
        requestToken: false,
        releaseToken: false,
        dealStrike: true,
      };
    }
    return {
      nextState: 'windup',
      moveForward: 0.08,
      moveStrafe: 0,
      requestToken: false,
      releaseToken: false,
      dealStrike: false,
    };
  }

  if (input.state === 'attack') {
    if (input.stateTimerSec >= cfg.activeSec) {
      return {
        nextState: 'recover',
        moveForward: 0,
        moveStrafe: 0,
        requestToken: false,
        releaseToken: true,
        dealStrike: false,
      };
    }
    return { nextState: 'attack', moveForward: 0.25, moveStrafe: 0, requestToken: false, releaseToken: false, dealStrike: false };
  }

  if (input.state === 'recover') {
    if (input.stateTimerSec >= cfg.recoverSec) {
      return {
        nextState: input.archetype === 'spearman' ? 'circle' : 'approach',
        moveForward: 0,
        moveStrafe: 0,
        requestToken: false,
        releaseToken: true,
        dealStrike: false,
      };
    }
    return {
      nextState: 'recover',
      moveForward: -0.15,
      moveStrafe: 0.1 * input.strafeSign,
      requestToken: false,
      releaseToken: false,
      dealStrike: false,
    };
  }

  // Distance evaluation for approach / circle states
  if (input.distanceToPlayer <= cfg.attackRange) {
    if (input.hasAttackToken) {
      return {
        nextState: 'windup',
        moveForward: 0,
        moveStrafe: 0,
        requestToken: false,
        releaseToken: false,
        dealStrike: false,
      };
    }
    return {
      nextState: 'circle',
      moveForward: input.distanceToPlayer > cfg.preferredRange ? 0.2 : -0.22,
      moveStrafe: (input.archetype === 'shieldbearer' ? 0.35 : 0.72) * input.strafeSign,
      requestToken: true,
      releaseToken: false,
      dealStrike: false,
    };
  }

  // Spearman actively orbits when slightly outside thrust distance
  if (input.archetype === 'spearman' && input.distanceToPlayer < 6.8 && !input.hasAttackToken) {
    return {
      nextState: 'circle',
      moveForward: input.distanceToPlayer > cfg.preferredRange + 1.2 ? 0.45 : 0.05,
      moveStrafe: 0.85 * input.strafeSign,
      requestToken: input.distanceToPlayer <= cfg.attackRange + 0.9,
      releaseToken: false,
      dealStrike: false,
    };
  }

  return {
    nextState: 'approach',
    moveForward: 1.0,
    moveStrafe: input.archetype === 'shieldbearer' ? 0.1 * input.strafeSign : 0.2 * input.strafeSign,
    requestToken: input.distanceToPlayer <= cfg.attackRange + 1.4,
    releaseToken: false,
    dealStrike: false,
  };
}

/**
 * Compute player mastery rank and final score bonus at Victory.
 */
export function computeMissionScore(stats: {
  baseKillScore: number;
  parries: number;
  damageTaken: number;
  elapsedSec: number;
  victory: boolean;
}): { totalScore: number; rank: 'S' | 'A' | 'B' | 'C' } {
  const parryBonus = stats.parries * 90;
  const timeBonus = stats.victory ? Math.max(0, Math.round((120 - stats.elapsedSec) * 4)) : 0;
  const noHitBonus = stats.victory && stats.damageTaken === 0 ? 350 : 0;
  const totalScore = Math.max(0, Math.round(stats.baseKillScore + parryBonus + timeBonus + noHitBonus));

  if (!stats.victory) {
    return { totalScore, rank: 'C' };
  }
  if (totalScore >= 1450 && stats.damageTaken <= 25) {
    return { totalScore, rank: 'S' };
  }
  if (totalScore >= 1100 && stats.damageTaken <= 55) {
    return { totalScore, rank: 'A' };
  }
  if (totalScore >= 850) {
    return { totalScore, rank: 'B' };
  }
  return { totalScore, rank: 'C' };
}

/**
 * Exponential frame-rate-independent smoothing factor.
 */
export function expDampFactor(sharpness: number, dt: number): number {
  return 1 - Math.exp(-sharpness * Math.max(0, Math.min(dt, 0.05)));
}

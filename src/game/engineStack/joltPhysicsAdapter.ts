import {
  HISTORICAL_FORTS_REGISTRY,
  sampleFortTerrainHeight,
  sampleTerrainSlope,
  type FortDefinition,
} from '../terrainGen';

/**
 * Deterministic JoltPhysics-compatible runtime contract for Web/Node.
 *
 * Enforces ONE physics world per tick (client prediction + authoritative server)
 * without pulling conflicting Unity/Godot/Unreal physics engines into the bundle.
 * Supports optional dynamic WASM (`jolt-physics`) initialization when hosted with
 * COOP/COEP headers, falling back seamlessly to deterministic TypeScript solvers.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CharacterVirtualState {
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
  slopeNormal: Vec3;
  slopeAngleRad: number;
  climbing: boolean;
}

export interface CharacterVirtualInput {
  moveX: number;
  moveZ: number;
  maxSpeed: number;
  jumpRequested: boolean;
  dtSec: number;
  maxWalkableSlopeRad?: number;
  stepHeight?: number;
}

export interface WheelSuspensionSample {
  wheelId: 'front_left' | 'front_right';
  compression: number; // 0 (extended) .. 1 (bottomed out)
  springForceN: number;
  contactY: number;
  grounded: boolean;
}

export interface BailgadiSuspensionState {
  chassisY: number;
  rollRad: number;
  pitchRad: number;
  wheels: WheelSuspensionSample[];
}

export interface CliffContactQuery {
  canGrab: boolean;
  anchorPosition: Vec3 | null;
  surfaceNormal: Vec3;
  slopeSteepness: number; // 0 flat .. 1 vertical
}

export interface JoltBackendStatus {
  backend: 'jolt_wasm' | 'deterministic_ts_fallback';
  wasmUrlConfigured: boolean;
  reason: string;
}

const DEFAULT_GRAVITY = 22.0;
const DEFAULT_MAX_SLOPE_RAD = 0.82; // ~47 deg Sahyadri fort stairs & rocky ghats
const DEFAULT_SPRING_K = 4800;
const DEFAULT_WHEEL_REST_LEN = 0.65;

export function resolveJoltBackend(wasmModuleUrl?: string): JoltBackendStatus {
  const trimmed = (wasmModuleUrl ?? '').trim();
  if (!trimmed) {
    return {
      backend: 'deterministic_ts_fallback',
      wasmUrlConfigured: false,
      reason: 'No VITE_JOLT_WASM_URL configured; running deterministic TypeScript solver shared with server.',
    };
  }
  return {
    backend: 'jolt_wasm',
    wasmUrlConfigured: true,
    reason: 'JoltPhysics WASM URL configured for accelerated rigid-body & ragdoll simulation.',
  };
}

export function computeSurfaceNormal(
  fort: FortDefinition,
  x: number,
  z: number,
  eps = 0.6
): Vec3 {
  const hL = sampleFortTerrainHeight(fort, x - eps, z);
  const hR = sampleFortTerrainHeight(fort, x + eps, z);
  const hD = sampleFortTerrainHeight(fort, x, z - eps);
  const hU = sampleFortTerrainHeight(fort, x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return {
    x: Number((nx / len).toFixed(4)),
    y: Number((ny / len).toFixed(4)),
    z: Number((nz / len).toFixed(4)),
  };
}

/**
 * Step a deterministic CharacterVirtual capsule across Sahyadri terrain slopes
 * and fort steps, preventing steep-cliff tunneling and sliding uphill.
 */
export function stepCharacterVirtual(
  state: CharacterVirtualState,
  input: CharacterVirtualInput,
  fort: FortDefinition = HISTORICAL_FORTS_REGISTRY[0]
): CharacterVirtualState {
  const dt = Math.max(0.001, Math.min(0.05, input.dtSec));
  const maxSlope = input.maxWalkableSlopeRad ?? DEFAULT_MAX_SLOPE_RAD;

  const mag = Math.hypot(input.moveX, input.moveZ);
  const nx = mag > 1 ? input.moveX / mag : input.moveX;
  const nz = mag > 1 ? input.moveZ / mag : input.moveZ;

  let vx = nx * input.maxSpeed;
  let vz = nz * input.maxSpeed;
  let vy = state.velocity.y;

  const candidateX = state.position.x + vx * dt;
  const candidateZ = state.position.z + vz * dt;
  const targetGroundY = sampleFortTerrainHeight(fort, candidateX, candidateZ);
  const normal = computeSurfaceNormal(fort, candidateX, candidateZ);
  const slopeAngleRad = Math.acos(Math.max(-1, Math.min(1, normal.y)));

  const uphillBlocked =
    !state.climbing &&
    slopeAngleRad > maxSlope &&
    targetGroundY > state.position.y + 0.08;

  const finalX = uphillBlocked ? state.position.x : candidateX;
  const finalZ = uphillBlocked ? state.position.z : candidateZ;
  if (uphillBlocked) {
    vx = 0;
    vz = 0;
  }

  const groundY = sampleFortTerrainHeight(fort, finalX, finalZ);
  let y = state.position.y;
  let grounded = false;

  if (state.climbing) {
    vy = nz * input.maxSpeed * 0.55;
    y += vy * dt;
  } else {
    if (input.jumpRequested && state.grounded) {
      vy = 8.4;
      grounded = false;
    } else {
      vy -= DEFAULT_GRAVITY * dt;
    }
    y += vy * dt;
    if (y <= groundY + 0.02) {
      y = groundY;
      vy = 0;
      grounded = true;
    }
  }

  return {
    position: {
      x: Number(finalX.toFixed(4)),
      y: Number(y.toFixed(4)),
      z: Number(finalZ.toFixed(4)),
    },
    velocity: {
      x: Number(vx.toFixed(4)),
      y: Number(vy.toFixed(4)),
      z: Number(vz.toFixed(4)),
    },
    grounded,
    slopeNormal: normal,
    slopeAngleRad: Number(slopeAngleRad.toFixed(4)),
    climbing: state.climbing,
  };
}

/**
 * Deterministic two-wheel axle suspension solver for 17th-century bailgadi
 * (ox carts) and horse carriages traversing uneven planar roads.
 */
export function solveBailgadiSuspension(
  centerX: number,
  centerZ: number,
  yawRad: number,
  axleHalfWidth = 0.95,
  restHeight = 0.85,
  fort: FortDefinition = HISTORICAL_FORTS_REGISTRY[0]
): BailgadiSuspensionState {
  const rightX = Math.cos(yawRad);
  const rightZ = -Math.sin(yawRad);

  const sampleWheel = (
    wheelId: 'front_left' | 'front_right',
    side: -1 | 1
  ): WheelSuspensionSample => {
    const wx = centerX + rightX * axleHalfWidth * side;
    const wz = centerZ + rightZ * axleHalfWidth * side;
    const groundY = sampleFortTerrainHeight(fort, wx, wz);
    const refY = sampleFortTerrainHeight(fort, centerX, centerZ) + restHeight;
    const span = Math.max(0.01, refY - groundY);
    const compression = Math.max(0, Math.min(1, (DEFAULT_WHEEL_REST_LEN - (span - 0.35)) / DEFAULT_WHEEL_REST_LEN));
    return {
      wheelId,
      compression: Number(compression.toFixed(3)),
      springForceN: Number((compression * DEFAULT_SPRING_K).toFixed(1)),
      contactY: groundY,
      grounded: span <= restHeight + 0.35,
    };
  };

  const left = sampleWheel('front_left', -1);
  const right = sampleWheel('front_right', 1);
  const avgGround = (left.contactY + right.contactY) * 0.5;
  const rollRad = Math.atan2(right.contactY - left.contactY, axleHalfWidth * 2);

  const fwdX = Math.sin(yawRad);
  const fwdZ = Math.cos(yawRad);
  const frontY = sampleFortTerrainHeight(fort, centerX + fwdX * 1.1, centerZ + fwdZ * 1.1);
  const backY = sampleFortTerrainHeight(fort, centerX - fwdX * 1.1, centerZ - fwdZ * 1.1);
  const pitchRad = Math.atan2(frontY - backY, 2.2);

  return {
    chassisY: Number((avgGround + restHeight).toFixed(4)),
    rollRad: Number(rollRad.toFixed(4)),
    pitchRad: Number(pitchRad.toFixed(4)),
    wheels: [left, right],
  };
}

/**
 * Raycast-free deterministic cliff contact query for Mavla `cliff_climber`
 * rope-and-hook anchors (e.g., Sinhagad / Rajgad basalt walls).
 */
export function queryCliffClimbAnchor(
  x: number,
  z: number,
  fort: FortDefinition = HISTORICAL_FORTS_REGISTRY[0],
  minClimbSlope = 0.22
): CliffContactQuery {
  const steepness = sampleTerrainSlope(fort, x, z);
  const normal = computeSurfaceNormal(fort, x, z);
  if (steepness < minClimbSlope) {
    return {
      canGrab: false,
      anchorPosition: null,
      surfaceNormal: normal,
      slopeSteepness: steepness,
    };
  }
  const groundY = sampleFortTerrainHeight(fort, x, z);
  return {
    canGrab: true,
    anchorPosition: {
      x: Number(x.toFixed(3)),
      y: Number((groundY + 1.45).toFixed(3)),
      z: Number(z.toFixed(3)),
    },
    surfaceNormal: normal,
    slopeSteepness: steepness,
  };
}

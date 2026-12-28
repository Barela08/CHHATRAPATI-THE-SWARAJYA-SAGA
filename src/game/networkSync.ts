import type { MavlaRoleId } from './terrainGen';

/**
 * Authoritative 20Hz Multiplayer Tick, Client Prediction, Sequence Reconciliation,
 * Lag Compensation & Skeletal Animation / IK Foot-Grounding Sync Engine.
 *
 * Transport priority: WebRTC DataChannel (unreliable ordered-false snapshots)
 * with graceful WebSocket fallback (reliable JSON/msgpack frames).
 *
 * Pure TypeScript so simulation math is identical on server & client and
 * fully unit-testable via Node's test runner.
 */

export const SERVER_TICK_HZ = 20;
export const SERVER_TICK_MS = 1000 / SERVER_TICK_HZ; // 50ms
export const MAX_RECONCILE_BUFFER = 64;
export const MAX_LAG_COMP_HISTORY_MS = 500;

export type AnimClipId =
  | 'idle'
  | 'walk'
  | 'run'
  | 'crouch_stealth'
  | 'climb_rope'
  | 'attack_slash_1'
  | 'attack_slash_2'
  | 'shield_block'
  | 'hit_react'
  | 'dodge_roll';

export interface ReplicatedIkFootState {
  leftFootOffsetY: number; // clamped [-0.45, 0.45]
  rightFootOffsetY: number;
  pelvisOffsetY: number;
  groundSlopeRad: number;
}

export interface ReplicatedPlayerState {
  playerId: string;
  role: Exclude<MavlaRoleId, never>; // Strictly Mavla roles — NEVER Shivaji Maharaj
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  animClip: AnimClipId;
  animNormalizedTime: number; // 0..1
  swingDir: 'none' | 'left' | 'right' | 'overhead' | 'thrust';
  isBlocking: boolean;
  ikFeet: ReplicatedIkFootState;
  lastAckInputSeq: number;
  serverTick: number;
  serverTimestampMs: number;
}

export interface PendingInputCommand {
  seq: number;
  moveX: number; // clamped [-1, 1]
  moveZ: number; // clamped [-1, 1]
  dtSec: number;
  speed: number;
}

export interface HistorySample {
  serverTimestampMs: number;
  x: number;
  y: number;
  z: number;
}

export function clampIkFootState(state: ReplicatedIkFootState): ReplicatedIkFootState {
  const clampY = (v: number) => Number(Math.max(-0.45, Math.min(0.45, v)).toFixed(3));
  return {
    leftFootOffsetY: clampY(state.leftFootOffsetY),
    rightFootOffsetY: clampY(state.rightFootOffsetY),
    pelvisOffsetY: clampY(state.pelvisOffsetY),
    groundSlopeRad: Number(Math.max(-0.78, Math.min(0.78, state.groundSlopeRad)).toFixed(3)),
  };
}

/**
 * Compute lightweight two-bone foot IK offset targets from terrain height samples
 * under left and right feet so Mavla boots stay grounded on uneven Sahyadri slopes.
 */
export function computeSlopeFootIk(
  leftGroundY: number,
  rightGroundY: number,
  rootY: number
): ReplicatedIkFootState {
  const leftDelta = leftGroundY - rootY;
  const rightDelta = rightGroundY - rootY;
  const pelvisOffset = Math.min(leftDelta, rightDelta, 0);
  const slopeRad = Math.atan2(rightGroundY - leftGroundY, 0.36);

  return clampIkFootState({
    leftFootOffsetY: leftDelta - pelvisOffset,
    rightFootOffsetY: rightDelta - pelvisOffset,
    pelvisOffsetY: pelvisOffset,
    groundSlopeRad: slopeRad,
  });
}

/**
 * Apply one deterministic input command (shared by client prediction & server replay).
 */
export function stepPredictedPosition(
  pos: { x: number; z: number },
  cmd: PendingInputCommand
): { x: number; z: number } {
  const mx = Math.max(-1, Math.min(1, cmd.moveX));
  const mz = Math.max(-1, Math.min(1, cmd.moveZ));
  const len = Math.hypot(mx, mz);
  const nx = len > 1 ? mx / len : mx;
  const nz = len > 1 ? mz / len : mz;
  const dt = Math.max(0, Math.min(0.1, cmd.dtSec));
  return {
    x: Number((pos.x + nx * cmd.speed * dt).toFixed(4)),
    z: Number((pos.z + nz * cmd.speed * dt).toFixed(4)),
  };
}

/**
 * Reconcile authoritative server state against unacknowledged local inputs.
 * Discards acked commands and replays remaining inputs smoothly.
 */
export function reconcilePredictedState(
  authoritative: { x: number; z: number; lastAckInputSeq: number },
  pendingInputs: PendingInputCommand[]
): { x: number; z: number; remainingInputs: PendingInputCommand[] } {
  const remainingInputs = pendingInputs
    .filter((cmd) => cmd.seq > authoritative.lastAckInputSeq)
    .slice(-MAX_RECONCILE_BUFFER);

  let pos = { x: authoritative.x, z: authoritative.z };
  for (const cmd of remainingInputs) {
    pos = stepPredictedPosition(pos, cmd);
  }
  return { x: pos.x, z: pos.z, remainingInputs };
}

/**
 * Rewind entity position for server-side lag-compensated melee/projectile checks.
 */
export function sampleLagCompensatedPosition(
  history: HistorySample[],
  targetTimestampMs: number
): HistorySample | null {
  if (history.length === 0) return null;
  const sorted = [...history].sort((a, b) => a.serverTimestampMs - b.serverTimestampMs);

  const newest = sorted[sorted.length - 1];
  const minAllowed = newest.serverTimestampMs - MAX_LAG_COMP_HISTORY_MS;
  const clampedTs = Math.max(minAllowed, Math.min(newest.serverTimestampMs, targetTimestampMs));

  if (clampedTs <= sorted[0].serverTimestampMs) return sorted[0];
  if (clampedTs >= newest.serverTimestampMs) return newest;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (clampedTs >= a.serverTimestampMs && clampedTs <= b.serverTimestampMs) {
      const span = Math.max(1, b.serverTimestampMs - a.serverTimestampMs);
      const t = (clampedTs - a.serverTimestampMs) / span;
      return {
        serverTimestampMs: clampedTs,
        x: Number((a.x + (b.x - a.x) * t).toFixed(4)),
        y: Number((a.y + (b.y - a.y) * t).toFixed(4)),
        z: Number((a.z + (b.z - a.z) * t).toFixed(4)),
      };
    }
  }
  return newest;
}

export interface TransportFallbackPlan {
  primary: 'webrtc_datachannel';
  fallback: 'websocket';
  selected: 'webrtc_datachannel' | 'websocket' | 'offline_local';
  reason: string;
}

export function selectMultiplayerTransport(
  wsConfigured: boolean,
  webrtcSupported: boolean
): TransportFallbackPlan {
  if (!wsConfigured) {
    return {
      primary: 'webrtc_datachannel',
      fallback: 'websocket',
      selected: 'offline_local',
      reason: 'No VITE_MULTIPLAYER_WS_URL configured; running local single-player vertical slice.',
    };
  }
  if (webrtcSupported) {
    return {
      primary: 'webrtc_datachannel',
      fallback: 'websocket',
      selected: 'webrtc_datachannel',
      reason: 'WebRTC DataChannel available for low-latency snapshots with WebSocket signaling.',
    };
  }
  return {
    primary: 'webrtc_datachannel',
    fallback: 'websocket',
    selected: 'websocket',
    reason: 'WebRTC unavailable in current browser; falling back to reliable WebSocket transport.',
  };
}

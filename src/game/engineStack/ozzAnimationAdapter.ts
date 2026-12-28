import type { NetworkSwingDir } from '../directionalCombat';
import {
  computeSlopeFootIk,
  type AnimClipId,
  type ReplicatedIkFootState,
} from '../networkSync';

/**
 * Memory-efficient ozz-animation-compatible runtime pose blender.
 *
 * Blends:
 * 1. Base locomotion clip (idle / walk / run / crouch_stealth)
 * 2. Additive directional talwar swing layer (left / right / overhead / thrust)
 * 3. Upper-body dhal shield-block mask (independent of lower-body gait)
 * 4. Two-bone leg IK slope grounding (reusing computeSlopeFootIk)
 *
 * Emits compact 20 Hz network animation descriptors instead of raw bone matrices.
 */

export interface BoneLayerWeights {
  locomotionWeight: number;
  upperBodyBlockWeight: number;
  additiveSwingWeight: number;
  swingDirection: NetworkSwingDir;
}

export interface CompactAnimSyncFrame {
  animClip: AnimClipId;
  animNormalizedTime: number;
  swingDir: NetworkSwingDir;
  isBlocking: boolean;
  slopeNormal: { x: number; y: number; z: number };
  ikFeet: ReplicatedIkFootState;
  layers: BoneLayerWeights;
}

export interface PoseBlendInput {
  horizontalSpeed: number;
  isCrouching: boolean;
  isBlocking: boolean;
  isDodging: boolean;
  isClimbing: boolean;
  swingDir: NetworkSwingDir;
  swingPhase01: number; // 0..1 while swinging
  locomotionPhase01: number;
  leftGroundY: number;
  rightGroundY: number;
  rootY: number;
  slopeNormal: { x: number; y: number; z: number };
}

function clamp01(v: number): number {
  return Number(Math.max(0, Math.min(1, v)).toFixed(3));
}

export function selectBaseLocomotionClip(input: Pick<
  PoseBlendInput,
  'horizontalSpeed' | 'isCrouching' | 'isDodging' | 'isClimbing' | 'swingDir' | 'isBlocking'
>): AnimClipId {
  if (input.isDodging) return 'dodge_roll';
  if (input.isClimbing) return 'climb_rope';
  if (input.swingDir === 'left' || input.swingDir === 'overhead') return 'attack_slash_1';
  if (input.swingDir === 'right' || input.swingDir === 'thrust') return 'attack_slash_2';
  if (input.isBlocking && input.horizontalSpeed < 0.25) return 'shield_block';
  if (input.isCrouching) return 'crouch_stealth';
  if (input.horizontalSpeed >= 5.2) return 'run';
  if (input.horizontalSpeed >= 0.35) return 'walk';
  return 'idle';
}

/**
 * Evaluate layered ozz-style pose weights + slope IK into a compact 20 Hz frame.
 */
export function evaluateOzzPoseFrame(input: PoseBlendInput): CompactAnimSyncFrame {
  const animClip = selectBaseLocomotionClip(input);
  const swingActive = input.swingDir !== 'none';
  const upperBodyBlockWeight = input.isBlocking && !swingActive ? 0.92 : input.isBlocking ? 0.35 : 0;
  const additiveSwingWeight = swingActive
    ? clamp01(Math.sin(Math.min(1, Math.max(0, input.swingPhase01)) * Math.PI))
    : 0;

  const ikFeet = computeSlopeFootIk(input.leftGroundY, input.rightGroundY, input.rootY);

  return {
    animClip,
    animNormalizedTime: clamp01(swingActive ? input.swingPhase01 : input.locomotionPhase01),
    swingDir: input.swingDir,
    isBlocking: input.isBlocking,
    slopeNormal: {
      x: Number(input.slopeNormal.x.toFixed(3)),
      y: Number(input.slopeNormal.y.toFixed(3)),
      z: Number(input.slopeNormal.z.toFixed(3)),
    },
    ikFeet,
    layers: {
      locomotionWeight: swingActive ? 0.55 : 1.0,
      upperBodyBlockWeight: Number(upperBodyBlockWeight.toFixed(3)),
      additiveSwingWeight,
      swingDirection: input.swingDir,
    },
  };
}

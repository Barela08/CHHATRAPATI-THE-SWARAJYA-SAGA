/**
 * Analytical Two-Bone Leg Inverse Kinematics (IK) Solver & Slope-Normal Foot Alignment.
 *
 * Ensures Mavla character rigs ground their left/right feet dynamically onto uneven
 * Sahyadri fort slopes without floating or clipping through stone ramps and cliffs.
 * Pure math module (engine-agnostic: works with both Babylon.js and Three.js bone rigs).
 */

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface TwoBoneIkSolution {
  /** Hip pitch angle in radians (positive lifts thigh forward) */
  hipPitchRad: number;
  /** Knee bend angle in radians (>= 0, never hyperextends) */
  kneeBendRad: number;
  /** Ankle compensation pitch in radians aligning foot parallel to ground slope */
  anklePitchRad: number;
  /** Ankle compensation roll in radians aligning foot across side slopes */
  ankleRollRad: number;
  /** Clamped reach distance from hip to target ankle */
  reachMeters: number;
  /** True when target was beyond full leg extension and clamped */
  clamped: boolean;
}

export interface DualFootIkPose {
  pelvisOffsetY: number;
  leftLeg: TwoBoneIkSolution;
  rightLeg: TwoBoneIkSolution;
}

export interface LegIkConfig {
  upperLegLength: number; // femur meters (e.g. 0.44)
  lowerLegLength: number; // tibia meters (e.g. 0.42)
  maxPelvisDrop: number;  // max downward crouch compensation (e.g. 0.35)
  maxFootOffset: number;  // max lift/drop per foot (e.g. 0.45)
  footHeightAboveSole: number; // ankle bone height above ground (e.g. 0.08)
}

export const DEFAULT_MAVLA_LEG_IK: LegIkConfig = {
  upperLegLength: 0.44,
  lowerLegLength: 0.42,
  maxPelvisDrop: 0.34,
  maxFootOffset: 0.45,
  footHeightAboveSole: 0.08,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalize(v: Vec3Like): Vec3Like {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len <= 1e-6) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Derive foot ankle pitch (forward/back) and roll (side-to-side) alignment angles
 * from a terrain surface normal and the character's world yaw (0 = +Z forward).
 */
export function computeSlopeFootAngles(
  slopeNormal: Vec3Like,
  characterYawRad: number
): { pitchRad: number; rollRad: number } {
  const n = normalize(slopeNormal);
  const sinY = Math.sin(characterYawRad);
  const cosY = Math.cos(characterYawRad);

  // Transform world normal into character-local frame (Z forward, X right, Y up)
  const localForwardZ = n.x * sinY + n.z * cosY;
  const localRightX = n.x * cosY - n.z * sinY;
  const localUpY = Math.max(0.15, n.y);

  const pitchRad = clamp(Math.atan2(localForwardZ, localUpY), -0.62, 0.62);
  const rollRad = clamp(Math.atan2(-localRightX, localUpY), -0.52, 0.52);

  return {
    pitchRad: Number(pitchRad.toFixed(4)),
    rollRad: Number(rollRad.toFixed(4)),
  };
}

/**
 * Solve two-bone analytical leg IK using the Law of Cosines.
 * `hipToTarget`: vector from hip joint to desired ankle position in character-local space
 * (x = right, y = vertical, z = forward).
 */
export function solveTwoBoneLegIK(
  hipToTarget: Vec3Like,
  slopeNormal: Vec3Like,
  characterYawRad: number,
  config: LegIkConfig = DEFAULT_MAVLA_LEG_IK
): TwoBoneIkSolution {
  const L1 = Math.max(0.05, config.upperLegLength);
  const L2 = Math.max(0.05, config.lowerLegLength);
  const minReach = Math.abs(L1 - L2) + 0.04;
  const maxReach = (L1 + L2) * 0.992; // Avoid singular straight-knee lock

  const rawDist = Math.hypot(hipToTarget.x, hipToTarget.y, hipToTarget.z);
  const reach = clamp(rawDist, minReach, maxReach);
  const clamped = rawDist < minReach || rawDist > maxReach;

  // Law of cosines for interior knee angle
  const cosKnee = clamp((L1 * L1 + L2 * L2 - reach * reach) / (2 * L1 * L2), -1, 1);
  const interiorKnee = Math.acos(cosKnee);
  const kneeBendRad = clamp(Math.PI - interiorKnee, 0, 2.35);

  // Interior angle at hip between femur and line-of-action to target
  const cosHipOffset = clamp((L1 * L1 + reach * reach - L2 * L2) / (2 * L1 * reach), -1, 1);
  const hipOffset = Math.acos(cosHipOffset);

  // Base forward elevation angle of target vector relative to straight down (-Y)
  const downAngle = Math.atan2(hipToTarget.z, Math.max(0.01, -hipToTarget.y));
  const hipPitchRad = clamp(downAngle + hipOffset, -1.35, 1.35);

  const footAngles = computeSlopeFootAngles(slopeNormal, characterYawRad);
  const anklePitchRad = clamp(footAngles.pitchRad - (hipPitchRad - kneeBendRad), -0.85, 0.85);

  return {
    hipPitchRad: Number(hipPitchRad.toFixed(4)),
    kneeBendRad: Number(kneeBendRad.toFixed(4)),
    anklePitchRad: Number(anklePitchRad.toFixed(4)),
    ankleRollRad: footAngles.rollRad,
    reachMeters: Number(reach.toFixed(4)),
    clamped,
  };
}

/**
 * Compute full grounded left/right leg IK pose and pelvis height drop
 * from world terrain height samples beneath each Mavla boot.
 */
export class IKController {
  private config: LegIkConfig;
  private smoothedPelvisOffset = 0;

  constructor(config: LegIkConfig = DEFAULT_MAVLA_LEG_IK) {
    this.config = config;
  }

  public solveDualFootPose(params: {
    rootY: number;
    leftGroundY: number;
    rightGroundY: number;
    leftNormal: Vec3Like;
    rightNormal: Vec3Like;
    yawRad: number;
    dtSec?: number;
    strideForwardLeft?: number;
    strideForwardRight?: number;
    strideLiftLeft?: number;
    strideLiftRight?: number;
  }): DualFootIkPose {
    const {
      rootY,
      leftGroundY,
      rightGroundY,
      leftNormal,
      rightNormal,
      yawRad,
      dtSec = 1 / 60,
      strideForwardLeft = 0,
      strideForwardRight = 0,
      strideLiftLeft = 0,
      strideLiftRight = 0,
    } = params;

    const restHipY = this.config.upperLegLength + this.config.lowerLegLength * 0.92;
    const rawLeftDelta = clamp(leftGroundY - rootY, -this.config.maxFootOffset, this.config.maxFootOffset);
    const rawRightDelta = clamp(rightGroundY - rootY, -this.config.maxFootOffset, this.config.maxFootOffset);

    // Lower pelvis to match lowest planted foot so the standing leg never floats
    const targetPelvisDrop = clamp(Math.min(rawLeftDelta, rawRightDelta, 0), -this.config.maxPelvisDrop, 0);
    const blend = 1 - Math.exp(-14 * Math.max(0.001, dtSec));
    this.smoothedPelvisOffset += (targetPelvisDrop - this.smoothedPelvisOffset) * blend;

    const hipWorldOffsetY = restHipY + this.smoothedPelvisOffset;
    const leftTargetY = rawLeftDelta + this.config.footHeightAboveSole + Math.max(0, strideLiftLeft) - hipWorldOffsetY;
    const rightTargetY = rawRightDelta + this.config.footHeightAboveSole + Math.max(0, strideLiftRight) - hipWorldOffsetY;

    return {
      pelvisOffsetY: Number(this.smoothedPelvisOffset.toFixed(4)),
      leftLeg: solveTwoBoneLegIK(
        { x: -0.14, y: leftTargetY, z: strideForwardLeft },
        leftNormal,
        yawRad,
        this.config
      ),
      rightLeg: solveTwoBoneLegIK(
        { x: 0.14, y: rightTargetY, z: strideForwardRight },
        rightNormal,
        yawRad,
        this.config
      ),
    };
  }
}

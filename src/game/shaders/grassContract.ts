/**
 * Procedural Sahyadri Grass Shader Contract (WebGPU WGSL primary + WebGL2 GLSL fallback).
 *
 * Drives instanced grass blades using:
 * - Terrain height & slope mask (culls blades on steep basalt cliffs)
 * - Planar road mask (clears blades along flattened mountain passes)
 * - Dynamic monsoon wind gusts
 * - Real-time trample/flatten trail from Mavla footstep positions
 * - Distance-based blade scaling & fade culling for mobile 60 FPS budgets
 */

export interface GrassUniformContract {
  timeSec: number;
  windStrength: number;
  windDirX: number;
  windDirZ: number;
  cullDistanceMeters: number;
  /** Up to 8 recent Mavla/NPC world positions for real-time trample trails */
  tramplePositions: Array<{ x: number; y: number; z: number; radius: number }>;
}

export interface GrassQualityBudget {
  tier: 'low' | 'medium' | 'high';
  maxInstances: number;
  cullDistanceMeters: number;
  segmentsPerBlade: number;
  estimatedVramMb: number;
}

export function getGrassQualityBudget(tier: 'low' | 'medium' | 'high'): GrassQualityBudget {
  if (tier === 'low') {
    return { tier: 'low', maxInstances: 4096, cullDistanceMeters: 28, segmentsPerBlade: 2, estimatedVramMb: 1.5 };
  }
  if (tier === 'medium') {
    return { tier: 'medium', maxInstances: 16384, cullDistanceMeters: 48, segmentsPerBlade: 3, estimatedVramMb: 4.8 };
  }
  return { tier: 'high', maxInstances: 49152, cullDistanceMeters: 78, segmentsPerBlade: 4, estimatedVramMb: 12.6 };
}

/**
 * Compute normalized grass density [0..1] for procedural placement CPU/GPU consistency.
 */
export function evaluateGrassMask(
  slope: number,
  distanceFromCamera: number,
  cullDistanceMeters: number,
  onPlanarRoad: boolean
): number {
  if (onPlanarRoad || slope >= 0.34 || distanceFromCamera >= cullDistanceMeters) {
    return 0;
  }
  const slopeFade = Math.max(0, Math.min(1, 1 - slope / 0.34));
  const distFade = Math.max(
    0,
    Math.min(1, 1 - (distanceFromCamera - cullDistanceMeters * 0.68) / (cullDistanceMeters * 0.32))
  );
  return Number((slopeFade * distFade).toFixed(4));
}

export const GRASS_VERTEX_GLSL = /* glsl */ `
precision highp float;

attribute vec3 position;
attribute vec2 uv;
attribute vec4 instanceTransform; // xyz = world origin, w = blade scale & yaw hash

uniform mat4 worldViewProjection;
uniform vec3 uCameraPos;
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uCullDistance;
uniform vec4 uTrampleActors[8]; // xyz = world pos, w = trample radius

varying float vHeightT;
varying float vFade;
varying float vSlopeShade;

void main() {
  vec3 origin = instanceTransform.xyz;
  float seed = instanceTransform.w;
  float dist = distance(origin.xz, uCameraPos.xz);
  vFade = 1.0 - smoothstep(uCullDistance * 0.65, uCullDistance, dist);
  vHeightT = clamp(uv.y, 0.0, 1.0);

  if (vFade <= 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float yaw = fract(sin(seed * 78.233) * 43758.5453) * 6.283185;
  float c = cos(yaw);
  float s = sin(yaw);

  vec3 local = vec3(
    position.x * c - position.z * s,
    position.y * vFade,
    position.x * s + position.z * c
  );

  // Monsoon wind gust displacement weighted toward blade tip
  float gust = sin(uTime * 2.1 + origin.x * 0.35 + origin.z * 0.27)
             + 0.45 * sin(uTime * 4.3 + origin.x * 0.85 - origin.z * 0.61);
  float bend = vHeightT * vHeightT * gust * uWindStrength * 0.22;
  local.x += uWindDir.x * bend;
  local.z += uWindDir.y * bend;

  // Real-time Mavla footstep trample flattening
  float flatten = 0.0;
  vec2 pushDir = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    vec4 actor = uTrampleActors[i];
    if (actor.w <= 0.01) continue;
    vec2 delta = origin.xz - actor.xz;
    float d = length(delta);
    if (d < actor.w) {
      float strength = 1.0 - (d / actor.w);
      flatten = max(flatten, strength);
      if (d > 0.001) pushDir += normalize(delta) * strength;
    }
  }
  local.y *= (1.0 - flatten * 0.72 * vHeightT);
  local.xz += pushDir * (0.28 * vHeightT);

  vSlopeShade = mix(0.62, 1.0, vHeightT) * (1.0 - flatten * 0.18);
  gl_Position = worldViewProjection * vec4(origin + local, 1.0);
}
`;

export const GRASS_FRAGMENT_GLSL = /* glsl */ `
precision highp float;

uniform vec3 uBaseColor;
uniform vec3 uTipColor;
uniform vec3 uSunColor;

varying float vHeightT;
varying float vFade;
varying float vSlopeShade;

void main() {
  if (vFade <= 0.01) discard;
  vec3 albedo = mix(uBaseColor, uTipColor, smoothstep(0.15, 0.95, vHeightT));
  vec3 lit = albedo * vSlopeShade + uSunColor * pow(vHeightT, 3.0) * 0.14;
  gl_FragColor = vec4(lit, vFade);
}
`;

export const GRASS_COMPUTE_WGSL = /* wgsl */ `
// WebGPU Primary Compute Shader Contract for Procedural Sahyadri Grass Culling
struct GrassInstance {
  posScale: vec4<f32>,
  meta: vec4<f32>, // x = slope, y = roadMask (1 = road), z = yaw, w = seed
};

struct CullUniforms {
  cameraPos: vec4<f32>,
  cullDist: f32,
  maxSlope: f32,
  totalCount: u32,
  pad: u32,
};

@group(0) @binding(0) var<storage, read> allInstances: array<GrassInstance>;
@group(0) @binding(1) var<storage, read_write> visibleInstances: array<GrassInstance>;
@group(0) @binding(2) var<storage, read_write> drawCounter: atomic<u32>;
@group(0) @binding(3) var<uniform> params: CullUniforms;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= params.totalCount) { return; }

  let inst = allInstances[idx];
  if (inst.meta.y > 0.5 || inst.meta.x >= params.maxSlope) { return; }

  let d = distance(inst.posScale.xz, params.cameraPos.xz);
  if (d >= params.cullDist) { return; }

  let outIdx = atomicAdd(&drawCounter, 1u);
  visibleInstances[outIdx] = inst;
}
`;

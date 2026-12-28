/**
 * Deterministic multi-octave value/Perlin-style noise + ridged multifractal
 * Sahyadri terrain generator with dynamically flattened planar roads/passes
 * and a scalable registry of historical Maratha Hill Forts (Giri Durg) and
 * Sea Forts (Jala Durg).
 *
 * Pure TypeScript module (zero DOM/WebGL imports) so both server-side physics
 * validation and client-side terrain meshes share identical height queries.
 */

export type FortCategory = 'giri_durg' | 'jala_durg';

export type MavlaRoleId = 'vanguard' | 'jasoos' | 'climber' | 'raider';

export type DisguiseId = 'none' | 'merchant' | 'fakir' | 'villager' | 'enemy_guard';

export type TacticalFormationId =
  | 'shield_wall'
  | 'ganimi_kava_pincer'
  | 'cliff_infiltration'
  | 'coastal_flank';

export interface RoadSegment {
  id: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  halfWidth: number;
  blendWidth: number;
  targetElevation: number;
}

export interface FortDefinition {
  id: string;
  nameEn: string;
  nameMr: string;
  category: FortCategory;
  region: string;
  elevationMeters: number;
  seed: number;
  /** Relative plateau or island radius in world units */
  plateauRadius: number;
  /** Approximate historic capture / prominence year */
  yearLabel: string;
  /** Key architectural landmarks */
  landmarks: string[];
  /** Primary approach mechanic */
  approachMode: 'gate_siege_or_stealth' | 'cliff_rope_climb' | 'naval_coastal_raid';
  /** Release status — only Shivneri courtyard prototype is playable today */
  releaseStatus: 'playable_prototype' | 'planned';
  /** Deterministic planar mountain passes or coastal causeways */
  planarRoads: RoadSegment[];
}

export interface MavlaRoleSpec {
  id: MavlaRoleId;
  nameEn: string;
  nameMr: string;
  specialty: string;
  hpBonus: number;
  staminaBonus: number;
  speedMultiplier: number;
  stealthMultiplier: number;
  equipment: string[];
}

export const MAVLA_ROLES: readonly MavlaRoleSpec[] = [
  {
    id: 'vanguard',
    nameEn: 'Vanguard Swordsman',
    nameMr: 'मावळा तलवारबाज',
    specialty: 'Balanced Talwar & Dhal frontline siege combatant',
    hpBonus: 15,
    staminaBonus: 0,
    speedMultiplier: 1.0,
    stealthMultiplier: 0.9,
    equipment: ['Maratha Talwar', 'Hide-Rim Dhal', 'Pheta'],
  },
  {
    id: 'jasoos',
    nameEn: 'Bahirji-Style Scout',
    nameMr: 'जासूस / गुप्तहेर',
    specialty: 'Disguise infiltration, vision-cone evasion & coded pigeon intel',
    hpBonus: -10,
    staminaBonus: 15,
    speedMultiplier: 1.08,
    stealthMultiplier: 1.55,
    equipment: ['Disguise Cloak', 'Dagger (Kataar)', 'Coded Letter Cylinder'],
  },
  {
    id: 'climber',
    nameEn: 'Giri Durg Climber',
    nameMr: 'कड्यावरील चढाईपटू',
    specialty: 'High-stamina steep cliff scaling & rope anchor deployment',
    hpBonus: -5,
    staminaBonus: 30,
    speedMultiplier: 1.06,
    stealthMultiplier: 1.25,
    equipment: ['Coir Rope & Iron Hook', 'Short Talwar', 'Light Leather Guards'],
  },
  {
    id: 'raider',
    nameEn: 'Jala Durg Sea Raider',
    nameMr: 'आरमार सागरी योद्धा',
    specialty: 'Fast-strike coastal assault & agile dodging for sea forts',
    hpBonus: 5,
    staminaBonus: 20,
    speedMultiplier: 1.12,
    stealthMultiplier: 1.05,
    equipment: ['Curved Cutlass', 'Buckler Shield', 'Coastal Boarding Hook'],
  },
];

export function getMavlaRoleSpec(roleId: MavlaRoleId): MavlaRoleSpec {
  return MAVLA_ROLES.find((r) => r.id === roleId) ?? MAVLA_ROLES[0];
}

export const HISTORICAL_FORTS_REGISTRY: readonly FortDefinition[] = [
  {
    id: 'shivneri',
    nameEn: 'Shivneri Fort',
    nameMr: 'शिवनेरी किल्ला',
    category: 'giri_durg',
    region: 'Junnar, Pune',
    elevationMeters: 1024,
    seed: 1630,
    plateauRadius: 34,
    yearLabel: '1630',
    landmarks: ['Maha Darwaza', 'Darbar Terrace', 'Badami Talav Cistern', 'Bhagwa Bastion'],
    approachMode: 'gate_siege_or_stealth',
    releaseStatus: 'playable_prototype',
    planarRoads: [
      { id: 'shivneri_north_pass', startX: 0, startZ: 20, endX: 0, endZ: 75, halfWidth: 5.5, blendWidth: 9.0, targetElevation: -2.0 },
    ],
  },
  {
    id: 'torna',
    nameEn: 'Torna (Prachandagad)',
    nameMr: 'तोरणा (प्रचंडगड)',
    category: 'giri_durg',
    region: 'Velhe, Pune',
    elevationMeters: 1403,
    seed: 1646,
    plateauRadius: 42,
    yearLabel: '1646',
    landmarks: ['Bini Darwaza', 'Zunjar Machi', 'Budhla Machi', 'Menghai Devi Shrine'],
    approachMode: 'cliff_rope_climb',
    releaseStatus: 'planned',
    planarRoads: [
      { id: 'torna_ridge_track', startX: -60, startZ: -12, endX: 48, endZ: 18, halfWidth: 4.0, blendWidth: 10.0, targetElevation: 8.5 },
    ],
  },
  {
    id: 'rajgad',
    nameEn: 'Rajgad Fort',
    nameMr: 'राजगड',
    category: 'giri_durg',
    region: 'Bhor, Pune',
    elevationMeters: 1376,
    seed: 1648,
    plateauRadius: 46,
    yearLabel: '1648',
    landmarks: ['Padmavati Machi', 'Suvela Machi', 'Sanjivani Machi', 'Bale Killa'],
    approachMode: 'gate_siege_or_stealth',
    releaseStatus: 'planned',
    planarRoads: [
      { id: 'rajgad_padmavati_pass', startX: 0, startZ: -70, endX: 0, endZ: 25, halfWidth: 5.0, blendWidth: 11.0, targetElevation: 6.0 },
    ],
  },
  {
    id: 'pratapgad',
    nameEn: 'Pratapgad Fort',
    nameMr: 'प्रतापगड',
    category: 'giri_durg',
    region: 'Satara / Jawali',
    elevationMeters: 1080,
    seed: 1659,
    plateauRadius: 38,
    yearLabel: '1659',
    landmarks: ['Upper Citadel', 'Lower Fort Bastions', 'Jawali Forest Valley', 'Afzal Buruj'],
    approachMode: 'gate_siege_or_stealth',
    releaseStatus: 'planned',
    planarRoads: [
      { id: 'pratapgad_ghat_road', startX: -75, startZ: 30, endX: 35, endZ: 10, halfWidth: 4.8, blendWidth: 12.0, targetElevation: 3.5 },
    ],
  },
  {
    id: 'sinhagad',
    nameEn: 'Sinhagad (Kondhana)',
    nameMr: 'सिंहगड (कोंढाणा)',
    category: 'giri_durg',
    region: 'Haveli, Pune',
    elevationMeters: 1312,
    seed: 1670,
    plateauRadius: 40,
    yearLabel: '1670',
    landmarks: ['Donagiri Cliff Face', 'Pune Darwaza', 'Kalyan Darwaza', 'Devtake Cistern'],
    approachMode: 'cliff_rope_climb',
    releaseStatus: 'planned',
    planarRoads: [
      { id: 'sinhagad_kalyan_path', startX: -55, startZ: -30, endX: 15, endZ: 28, halfWidth: 3.8, blendWidth: 8.5, targetElevation: 5.0 },
    ],
  },
  {
    id: 'raigad',
    nameEn: 'Raigad Fort',
    nameMr: 'रायगड',
    category: 'giri_durg',
    region: 'Mahad, Raigad',
    elevationMeters: 820,
    seed: 1674,
    plateauRadius: 52,
    yearLabel: '1674',
    landmarks: ['Rajya Sabha', 'Maha Darwaza', 'Hirakani Buruj', 'Jagdishwar Temple'],
    approachMode: 'gate_siege_or_stealth',
    releaseStatus: 'planned',
    planarRoads: [
      { id: 'raigad_procession_way', startX: 0, startZ: -80, endX: 0, endZ: 32, halfWidth: 6.2, blendWidth: 12.0, targetElevation: 7.0 },
    ],
  },
  {
    id: 'sindhudurg',
    nameEn: 'Sindhudurg Sea Fort',
    nameMr: 'सिंधुदुर्ग जलदुर्ग',
    category: 'jala_durg',
    region: 'Malvan Coast, Konkan',
    elevationMeters: 14,
    seed: 1664,
    plateauRadius: 44,
    yearLabel: '1664',
    landmarks: ['Curved Interlocking Bastions', 'Concealed Sea Gate', 'Freshwater Wells', 'Maratha Naval Slipway'],
    approachMode: 'naval_coastal_raid',
    releaseStatus: 'planned',
    planarRoads: [
      { id: 'sindhudurg_channel', startX: -70, startZ: 0, endX: -36, endZ: 0, halfWidth: 8.0, blendWidth: 14.0, targetElevation: -0.5 },
    ],
  },
  {
    id: 'vijaydurg',
    nameEn: 'Vijaydurg Sea Fort',
    nameMr: 'विजयदुर्ग',
    category: 'jala_durg',
    region: 'Devgad Coast, Konkan',
    elevationMeters: 22,
    seed: 1653,
    plateauRadius: 48,
    yearLabel: '1653',
    landmarks: ['Triple Curtain Walls', 'Submerged Rock Reef Wall', 'Naval Dockyard', 'Observation Towers'],
    approachMode: 'naval_coastal_raid',
    releaseStatus: 'planned',
    planarRoads: [
      { id: 'vijaydurg_jetty_approach', startX: 40, startZ: -65, endX: 12, endZ: -25, halfWidth: 7.5, blendWidth: 13.0, targetElevation: 0.0 },
    ],
  },
];

export function getFortById(fortId: string): FortDefinition {
  return HISTORICAL_FORTS_REGISTRY.find((f) => f.id === fortId) ?? HISTORICAL_FORTS_REGISTRY[0];
}

// ---------------------------------------------------------------------------
// Deterministic Seeded Perlin-Style Gradient Noise + Ridged Multifractal
// ---------------------------------------------------------------------------

function hash2D(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return (n / 0xffffffff) * 2 - 1;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 2D smooth gradient/value noise in range [-1, 1] */
export function perlinNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const u = fade(fx);
  const v = fade(fz);

  const n00 = hash2D(ix, iz, seed);
  const n10 = hash2D(ix + 1, iz, seed);
  const n01 = hash2D(ix, iz + 1, seed);
  const n11 = hash2D(ix + 1, iz + 1, seed);

  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v);
}

/** Multi-octave fractional Brownian motion (fBm) in [-1, 1] */
export function fbmNoise2D(
  x: number,
  z: number,
  seed: number,
  octaves = 5,
  lacunarity = 2.02,
  gain = 0.5
): number {
  let sum = 0;
  let amplitude = 1;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    sum += perlinNoise2D(x * frequency, z * frequency, seed + i * 31) * amplitude;
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }

  return norm > 0 ? sum / norm : 0;
}

/** Ridged multifractal noise ideal for dramatic Deccan basalt cliffs [0, 1] */
export function ridgedMultifractal2D(
  x: number,
  z: number,
  seed: number,
  octaves = 4
): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let weight = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    const raw = 1 - Math.abs(perlinNoise2D(x * frequency, z * frequency, seed + i * 97));
    const signal = raw * raw * weight;
    weight = Math.max(0.1, Math.min(1, signal * 1.8));
    sum += signal * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.1;
  }

  return norm > 0 ? sum / norm : 0;
}

/** Shortest distance from point (px, pz) to a line segment */
export function distanceToRoadSegment(px: number, pz: number, seg: RoadSegment): number {
  const dx = seg.endX - seg.startX;
  const dz = seg.endZ - seg.startZ;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-6) return Math.hypot(px - seg.startX, pz - seg.startZ);
  const t = Math.max(0, Math.min(1, ((px - seg.startX) * dx + (pz - seg.startZ) * dz) / lenSq));
  const projX = seg.startX + t * dx;
  const projZ = seg.startZ + t * dz;
  return Math.hypot(px - projX, pz - projZ);
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Sample deterministic Sahyadri or Konkan elevation for any registered fort,
 * including dynamically flattened planar mountain passes and roads.
 */
export function sampleFortTerrainHeight(fort: FortDefinition, x: number, z: number): number {
  const r = Math.hypot(x, z);
  let height: number;

  if (fort.category === 'jala_durg') {
    // Coastal island bastion rising out of Arabian Sea (water level y = 0)
    const islandNoise = fbmNoise2D(x * 0.03, z * 0.03, fort.seed, 3) * 1.8;
    if (r < fort.plateauRadius * 0.72) {
      height = 3.2 + islandNoise * 0.15;
    } else if (r < fort.plateauRadius) {
      const t = (r - fort.plateauRadius * 0.72) / (fort.plateauRadius * 0.28);
      height = lerp(3.2, -0.4, smoothstep01(t)) + islandNoise * 0.25;
    } else {
      const seaT = Math.min(1, (r - fort.plateauRadius) / 40);
      height = lerp(-0.4, -7.5, seaT) + islandNoise * 0.2;
    }
  } else {
    // Sahyadri basalt table-top plateau (Giri Durg) surrounded by terraced ridges
    const ridge = ridgedMultifractal2D(x * 0.018, z * 0.018, fort.seed, 4);
    const detail = fbmNoise2D(x * 0.055, z * 0.055, fort.seed + 7, 3) * 1.4;
    if (r < fort.plateauRadius * 0.75) {
      height = detail * 0.09; // Flat combat courtyard
    } else if (r < fort.plateauRadius * 1.15) {
      const t = (r - fort.plateauRadius * 0.75) / (fort.plateauRadius * 0.4);
      height = lerp(0, -14.0, smoothstep01(t)) + ridge * 2.2;
    } else {
      const farT = Math.min(1, (r - fort.plateauRadius * 1.15) / 85);
      height = -14.0 + ridge * (18.0 + farT * 36.0) + detail;
    }
  }

  // Apply dynamically flattened "Planar Roads" / mountain passes
  for (const road of fort.planarRoads) {
    const dist = distanceToRoadSegment(x, z, road);
    if (dist <= road.halfWidth) {
      height = road.targetElevation;
    } else if (dist < road.halfWidth + road.blendWidth) {
      const blendT = smoothstep01((dist - road.halfWidth) / road.blendWidth);
      height = lerp(road.targetElevation, height, blendT);
    }
  }

  return Number(height.toFixed(4));
}

/**
 * Compute surface normal slope [0 = flat, 1 = vertical cliff] for procedural
 * grass placement masking and IK foot-grounding alignment.
 */
export function sampleTerrainSlope(fort: FortDefinition, x: number, z: number, eps = 0.75): number {
  const hL = sampleFortTerrainHeight(fort, x - eps, z);
  const hR = sampleFortTerrainHeight(fort, x + eps, z);
  const hD = sampleFortTerrainHeight(fort, x, z - eps);
  const hU = sampleFortTerrainHeight(fort, x, z + eps);

  const dx = (hR - hL) / (2 * eps);
  const dz = (hU - hD) / (2 * eps);
  const ny = 1 / Math.sqrt(dx * dx + dz * dz + 1);
  return Number((1 - ny).toFixed(4));
}

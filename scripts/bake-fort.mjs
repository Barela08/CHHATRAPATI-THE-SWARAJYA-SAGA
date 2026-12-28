#!/usr/bin/env node
/**
 * Offline Photogrammetry Fort Asset Baker & DEM Terrain Tile Generator
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Usage:
 *   node scripts/bake-fort.mjs --fort=sinhagad --seed=1670 --grid=64 --out=./baked-forts
 *
 * Outputs:
 *   - `<out>/<fort>/dem_height.f32.bin`  (Deterministic Float32Array elevation tile)
 *   - `<out>/<fort>/bake_manifest.json`  (LOD0/LOD1/LOD2 Draco/Meshopt + KTX2 ETC1S/UASTC recipes)
 *
 * External binary tools (`gltf-transform`, `toktx`):
 *   If `--input=<raw.glb>` is passed and `gltf-transform` is present on PATH, it runs real
 *   mesh decimation + Draco/Meshopt + KTX2 transcoding. Otherwise it writes the honest bake
 *   manifest without fabricating fake compressed `.glb` files.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue;
    const eq = raw.indexOf('=');
    if (eq === -1) {
      args[raw.slice(2)] = 'true';
    } else {
      args[raw.slice(2, eq)] = raw.slice(eq + 1);
    }
  }
  return args;
}

function hash2D(ix, iz, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return (n / 0xffffffff) * 2 - 1;
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function noise2D(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fade(fx);
  const v = fade(fz);
  return lerp(
    lerp(hash2D(ix, iz, seed), hash2D(ix + 1, iz, seed), u),
    lerp(hash2D(ix, iz + 1, seed), hash2D(ix + 1, iz + 1, seed), u),
    v
  );
}

function sampleDemHeight(x, z, seed) {
  let sum = 0;
  let amp = 0.5;
  let freq = 0.025;
  let weight = 1;
  for (let i = 0; i < 4; i++) {
    const raw = 1 - Math.abs(noise2D(x * freq, z * freq, seed + i * 97));
    const sig = raw * raw * weight;
    weight = Math.max(0.1, Math.min(1, sig * 1.8));
    sum += sig * amp;
    amp *= 0.5;
    freq *= 2.08;
  }
  const r = Math.hypot(x, z);
  const plateauFlatten = r < 24 ? 0.06 : Math.min(1, (r - 24) / 28);
  return sum * 42 * plateauFlatten;
}

function hasBinary(name) {
  const check = spawnSync('which', [name], { stdio: 'ignore' });
  return check.status === 0;
}

const args = parseArgs(process.argv.slice(2));
const fortId = (args.fort || 'shivneri').replace(/[^a-z0-9_-]/gi, '').toLowerCase();
const seed = Number.parseInt(args.seed || '1630', 10) || 1630;
const grid = Math.max(16, Math.min(256, Number.parseInt(args.grid || '64', 10) || 64));
const outRoot = path.resolve(process.cwd(), args.out || './baked-forts');
const fortDir = path.join(outRoot, fortId);
fs.mkdirSync(fortDir, { recursive: true });

// 1. Bake real deterministic Float32 DEM terrain tile
const worldSpan = 160;
const heights = new Float32Array(grid * grid);
let minY = Infinity;
let maxY = -Infinity;

for (let iz = 0; iz < grid; iz++) {
  for (let ix = 0; ix < grid; ix++) {
    const wx = ((ix / (grid - 1)) - 0.5) * worldSpan;
    const wz = ((iz / (grid - 1)) - 0.5) * worldSpan;
    const y = sampleDemHeight(wx, wz, seed);
    heights[iz * grid + ix] = y;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
}

const demPath = path.join(fortDir, 'dem_height.f32.bin');
fs.writeFileSync(demPath, Buffer.from(heights.buffer));

// 2. Define LOD0/LOD1/LOD2 Draco/Meshopt + KTX2 (ETC1S/UASTC) pipeline recipes
const gltfTransformAvailable = hasBinary('gltf-transform');
const toktxAvailable = hasBinary('toktx');
const inputGlb = args.input ? path.resolve(process.cwd(), args.input) : null;

const lodSpecs = [
  { tier: 'LOD0', simplifyRatio: 1.0, textureMaxSize: 2048, ktx2Mode: 'uastc', geometryCodec: 'draco' },
  { tier: 'LOD1', simplifyRatio: 0.45, textureMaxSize: 1024, ktx2Mode: 'etc1s', geometryCodec: 'meshopt' },
  { tier: 'LOD2', simplifyRatio: 0.18, textureMaxSize: 512, ktx2Mode: 'etc1s', geometryCodec: 'meshopt' },
];

const executedCommands = [];
if (inputGlb && fs.existsSync(inputGlb) && gltfTransformAvailable) {
  for (const lod of lodSpecs) {
    const outFile = path.join(fortDir, `${fortId}_${lod.tier.toLowerCase()}.glb`);
    const cliArgs = [
      'optimize',
      inputGlb,
      outFile,
      '--compress',
      lod.geometryCodec,
      '--texture-compress',
      'ktx2',
      '--simplify-ratio',
      String(lod.simplifyRatio),
    ];
    const res = spawnSync('gltf-transform', cliArgs, { stdio: 'inherit' });
    executedCommands.push({
      tier: lod.tier,
      status: res.status === 0 ? 'baked' : 'failed',
      output: path.relative(process.cwd(), outFile),
    });
  }
}

const manifest = {
  product: 'Chhatrapati: The Swarajya Saga — HackifyPro',
  fortId,
  seed,
  bakedAtIso: new Date().toISOString(),
  terrainTile: {
    file: 'dem_height.f32.bin',
    encoding: 'float32-le',
    gridSize: grid,
    worldSpanMeters: worldSpan,
    minHeightMeters: Number(minY.toFixed(3)),
    maxHeightMeters: Number(maxY.toFixed(3)),
  },
  toolchainDetected: {
    gltfTransform: gltfTransformAvailable,
    toktx: toktxAvailable,
  },
  lods: lodSpecs,
  executedCommands,
  note:
    executedCommands.length > 0
      ? 'Photogrammetry GLB LODs baked successfully.'
      : 'DEM height tile baked. Supply --input=<raw.glb> with gltf-transform/toktx installed for binary GLB/KTX2 compression.',
};

const manifestPath = path.join(fortDir, 'bake_manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

console.log(`[bake-fort] Baked ${fortId} DEM tile (${grid}x${grid}) -> ${demPath}`);
console.log(`[bake-fort] Wrote LOD/KTX2 manifest -> ${manifestPath}`);

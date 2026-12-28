import {
  Color3,
  DynamicTexture,
  Engine,
  PBRMaterial,
  RawCubeTexture,
  Texture,
  type Scene,
} from '@babylonjs/core';
import type { AtmosphereMode } from '../types/game';

export interface WorldMaterials {
  basaltWall: PBRMaterial;
  basaltDark: PBRMaterial;
  cobblestone: PBRMaterial;
  roadStone: PBRMaterial;
  terrain: PBRMaterial;
  terraceStone: PBRMaterial;
  teakWood: PBRMaterial;
  roofTile: PBRMaterial;
  brass: PBRMaterial;
  iron: PBRMaterial;
  steelBlade: PBRMaterial;
  bhagwaCloth: PBRMaterial;
  water: PBRMaterial;
  foliage: PBRMaterial;
  bark: PBRMaterial;
  grass: PBRMaterial;
  setWetness?: (wetness: number, allowClearCoat?: boolean) => void;
  setEnvironmentMode?: (mode: AtmosphereMode) => void;
  dispose: () => void;
}

const GENERATED_TEX = {
  basalt: '/src/assets/images/basalt_fort_wall_1798462030791.jpg',
  cobble: '/src/assets/images/fort_cobblestone_1798462032195.jpg',
  terrain: '/src/assets/images/sahyadri_terrain_1798462032469.jpg',
};

interface PbrMapSet {
  normal: DynamicTexture;
  metalRough: DynamicTexture;
  ao: DynamicTexture;
}

/**
 * Generates a tileable procedural PBR texture triplet (Normal, packed Metallic/Roughness, AO)
 * directly on offscreen canvases so every fort surface has genuine micro-relief,
 * cracks, weathering imperfections, and crevice occlusion without external downloads.
 *
 * Babylon.js PBRMaterial packing:
 * - metalRough.G = roughness (0 smooth .. 255 matte)
 * - metalRough.B = metallic (0 dielectric .. 255 metal)
 */
function createPbrMapSet(
  scene: Scene,
  name: string,
  size: number,
  uScale: number,
  vScale: number,
  mode: 'stone' | 'flagstone' | 'wood' | 'weave' | 'tile',
  baseRoughness: number
): PbrMapSet {
  const normal = new DynamicTexture(`${name}_nrm`, { width: size, height: size }, scene, true);
  const metalRough = new DynamicTexture(`${name}_mr`, { width: size, height: size }, scene, true);
  const ao = new DynamicTexture(`${name}_ao`, { width: size, height: size }, scene, true);

  const nCtx = normal.getContext();
  const mrCtx = metalRough.getContext();
  const aoCtx = ao.getContext();

  const nImg = nCtx.getImageData(0, 0, size, size);
  const mrImg = mrCtx.getImageData(0, 0, size, size);
  const aoImg = aoCtx.getImageData(0, 0, size, size);

  const h = new Float32Array(size * size);
  const crackMask = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0.5;
      let crack = 0;
      const hash = Math.abs((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1);
      const grain = (hash - 0.5) * 0.14;

      if (mode === 'stone') {
        const coarse = Math.sin(x * 0.14) * Math.cos(y * 0.17) * 0.2;
        const micro = Math.sin(x * 0.65 + y * 0.4) * 0.06;
        const mortarH = y % 32 < 2 ? -0.42 : 0;
        const rowShift = Math.floor(y / 32) % 2 === 0 ? 0 : 24;
        const mortarV = (x + rowShift) % 48 < 2 ? -0.36 : 0;
        crack = mortarH < 0 || mortarV < 0 ? 1 : 0;
        v = 0.52 + coarse + micro + grain + mortarH + mortarV;
      } else if (mode === 'flagstone') {
        // Dressed walkway slabs with fine mineral grain & subtle diagonal weathering cracks
        const row = Math.floor(y / 32);
        const shift = (row % 2) * 32;
        const seamH = y % 32 < 2 ? 1 : 0;
        const seamV = (x + shift) % 64 < 2 ? 1 : 0;
        const diagCrack =
          Math.abs(Math.sin((x + y * 0.7) * 0.095 + Math.cos(x * 0.06) * 1.4)) < 0.03 ? 0.65 : 0;
        crack = Math.max(seamH, seamV, diagCrack);
        const slabTint = Math.sin((row * 7.3 + Math.floor((x + shift) / 64) * 11.7)) * 0.1;
        v = 0.55 + slabTint + grain * 1.15 - crack * 0.42;
      } else if (mode === 'wood') {
        const plank = x % 32 < 2 ? 0.35 : 0;
        const fiber = Math.sin(x * 0.48 + Math.sin(y * 0.09) * 2.4) * 0.2;
        crack = plank;
        v = 0.5 + fiber + grain * 0.6 - plank;
      } else if (mode === 'tile') {
        const arc = Math.sin((x % 24) / 24 * Math.PI) * 0.32;
        const lap = y % 28 < 3 ? 0.42 : 0;
        crack = lap > 0 ? 1 : 0;
        v = 0.48 + arc - lap + grain * 0.65;
      } else {
        // Woven silk / cotton texture
        v = 0.5 + Math.sin(x * 0.9) * 0.12 + Math.sin(y * 0.9) * 0.12 + grain * 0.3;
      }

      h[y * size + x] = v;
      crackMask[y * size + x] = crack;
    }
  }

  const strength = mode === 'weave' ? 1.5 : 2.8;
  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const dx = (h[y * size + xNext] - h[y * size + xPrev]) * strength;
      const dy = (h[yNext * size + x] - h[yPrev * size + x]) * strength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;

      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;

      const c = crackMask[y * size + x];
      const roughVal = Math.max(
        0.18,
        Math.min(0.98, baseRoughness + c * 0.22 - (h[y * size + x] - 0.5) * 0.16)
      );
      const rByte = Math.round(roughVal * 255);
      mrImg.data[idx] = 255;
      mrImg.data[idx + 1] = rByte;
      mrImg.data[idx + 2] = 0; // dielectric by default
      mrImg.data[idx + 3] = 255;

      const aoVal = Math.max(0.32, Math.min(1, 0.96 - c * 0.52 + (h[y * size + x] - 0.5) * 0.12));
      const aoByte = Math.round(aoVal * 255);
      aoImg.data[idx] = aoByte;
      aoImg.data[idx + 1] = aoByte;
      aoImg.data[idx + 2] = aoByte;
      aoImg.data[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  mrCtx.putImageData(mrImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  normal.update();
  metalRough.update();
  ao.update();

  for (const t of [normal, metalRough, ao]) {
    t.uScale = uScale;
    t.vScale = vScale;
    t.wrapU = Texture.WRAP_ADDRESSMODE;
    t.wrapV = Texture.WRAP_ADDRESSMODE;
  }

  return { normal, metalRough, ao };
}

/**
 * Generates an instant, zero-network procedural 6-face RGBA cubemap for PBR IBL reflections.
 * Ensures metals (brass, steel talwar), clearcoat wet basalt, and water puddles reflect
 * accurate Golden Hour / Monsoon / Night skies even offline or on software WebGL.
 */
function createProceduralEnvCube(scene: Scene, mode: AtmosphereMode): RawCubeTexture {
  const size = 16;
  const palettes: Record<
    AtmosphereMode,
    { zenith: [number, number, number]; horizon: [number, number, number]; ground: [number, number, number] }
  > = {
    clear: {
      zenith: [86, 130, 186],
      horizon: [242, 198, 138],
      ground: [92, 68, 48],
    },
    monsoon_rain: {
      zenith: [66, 82, 98],
      horizon: [132, 150, 166],
      ground: [46, 52, 58],
    },
    night_watch: {
      zenith: [18, 28, 56],
      horizon: [44, 62, 104],
      ground: [22, 18, 16],
    },
  };
  const pal = palettes[mode];
  const fillFace = (top: [number, number, number], bot: [number, number, number]) => {
    const buf = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      const t = y / (size - 1);
      const r = Math.round(top[0] * (1 - t) + bot[0] * t);
      const g = Math.round(top[1] * (1 - t) + bot[1] * t);
      const b = Math.round(top[2] * (1 - t) + bot[2] * t);
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        buf[idx] = r;
        buf[idx + 1] = g;
        buf[idx + 2] = b;
        buf[idx + 3] = 255;
      }
    }
    return buf;
  };
  const sideFace = fillFace(pal.zenith, pal.horizon);
  const posY = fillFace(pal.zenith, pal.zenith);
  const negY = fillFace(pal.ground, pal.ground);
  return new RawCubeTexture(
    scene,
    [sideFace, sideFace, posY, negY, sideFace, sideFace],
    size,
    Engine.TEXTUREFORMAT_RGBA,
    Engine.TEXTURETYPE_UNSIGNED_BYTE,
    false,
    false,
    Texture.TRILINEAR_SAMPLINGMODE
  );
}

function createBhagwaTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('bhagwaTex', { width: 256, height: 128 }, scene, true);
  const ctx = tex.getContext();
  const grad = ctx.createLinearGradient(0, 0, 256, 128);
  grad.addColorStop(0, '#c84b0d');
  grad.addColorStop(0.5, '#ea6c1b');
  grad.addColorStop(1, '#d35312');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = 'rgba(255, 208, 130, 0.2)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 128; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(235, 192, 96, 0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 124);
  tex.update();
  return tex;
}

function createWoodTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('teakTex', { width: 128, height: 128 }, scene, true);
  const ctx = tex.getContext();
  ctx.fillStyle = '#4a3122';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 2) {
    const shade = 52 + Math.sin(x * 0.35) * 14 + ((Math.sin(x * 13.7) * 999) % 1) * 10;
    ctx.fillStyle = `rgb(${Math.round(shade * 1.32)}, ${Math.round(shade * 0.84)}, ${Math.round(shade * 0.54)})`;
    ctx.fillRect(x, 0, 2, 128);
  }
  tex.update();
  return tex;
}

function createDressedRoadTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('roadStoneTex', { width: 256, height: 256 }, scene, true);
  const ctx = tex.getContext();
  ctx.fillStyle = '#474038';
  ctx.fillRect(0, 0, 256, 256);

  // Staggered dressed basalt flagstone courses with warm Deccan dust & grain
  const rows = 4;
  const cols = 8;
  const cellW = 256 / cols;
  const cellH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    const shift = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * cellW + shift;
      const hash = Math.sin(r * 11.3 + c * 7.7);
      const tone = 68 + Math.round(hash * 13);
      const dust = Math.round(Math.abs(Math.cos(r * 2.4 + c * 4.1)) * 10);
      ctx.fillStyle = `rgb(${tone + dust + 6}, ${tone + dust + 1}, ${tone - 5})`;
      ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
      // Fine weathered mineral highlights & micro-scuffs
      ctx.fillStyle = 'rgba(204, 184, 156, 0.08)';
      ctx.fillRect(x + 4, y + 5 + Math.abs(Math.round(hash * 16)), cellW - 10, 4);
      ctx.fillStyle = 'rgba(28, 24, 20, 0.16)';
      ctx.fillRect(x + 6, y + cellH - 9, cellW - 12, 3);
    }
  }
  // Subtle recessed mortar seams
  ctx.strokeStyle = 'rgba(26, 22, 18, 0.85)';
  ctx.lineWidth = 2.2;
  for (let r = 0; r <= rows; r++) {
    const y = r * cellH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  tex.update();
  tex.uScale = 5.0;
  tex.vScale = 1.6;
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  return tex;
}

export function createWorldMaterials(scene: Scene): WorldMaterials {
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  let currentEnvTex: RawCubeTexture | null = createProceduralEnvCube(scene, 'clear');
  scene.environmentTexture = currentEnvTex;
  scene.environmentIntensity = 0.78;

  const makeTiledTex = (url: string, uScale: number, vScale: number) => {
    const t = track(new Texture(url, scene, false, false));
    t.uScale = uScale;
    t.vScale = vScale;
    t.wrapU = Texture.WRAP_ADDRESSMODE;
    t.wrapV = Texture.WRAP_ADDRESSMODE;
    return t;
  };

  const trackMapSet = (set: PbrMapSet) => {
    track(set.normal);
    track(set.metalRough);
    track(set.ao);
    return set;
  };

  const stoneMaps = trackMapSet(createPbrMapSet(scene, 'stone', 128, 3, 2, 'stone', 0.82));
  const roadMaps = trackMapSet(createPbrMapSet(scene, 'flagstone', 128, 5.0, 1.6, 'flagstone', 0.74));
  const woodMaps = trackMapSet(createPbrMapSet(scene, 'wood', 128, 2, 2, 'wood', 0.72));
  const tileMaps = trackMapSet(createPbrMapSet(scene, 'tile', 128, 4, 2, 'tile', 0.78));
  const weaveMaps = trackMapSet(createPbrMapSet(scene, 'weave', 64, 4, 2, 'weave', 0.86));

  const applyPbrMaps = (mat: PBRMaterial, set: PbrMapSet, bumpLevel: number) => {
    mat.bumpTexture = set.normal;
    mat.bumpTexture.level = bumpLevel;
    mat.metallicTexture = set.metalRough;
    mat.useRoughnessFromMetallicTextureAlpha = false;
    mat.useRoughnessFromMetallicTextureGreen = true;
    mat.useMetallnessFromMetallicTextureBlue = true;
    mat.ambientTexture = set.ao;
    mat.ambientTextureStrength = 0.72;
    mat.metallic = 0.04;
    mat.roughness = 1.0;
    mat.environmentIntensity = 0.82;
  };

  const basaltWall = track(new PBRMaterial('basaltWall', scene));
  basaltWall.albedoTexture = makeTiledTex(GENERATED_TEX.basalt, 3.0, 1.8);
  basaltWall.albedoColor = new Color3(0.84, 0.79, 0.74);
  applyPbrMaps(basaltWall, stoneMaps, 0.62);

  const basaltDark = track(new PBRMaterial('basaltDark', scene));
  basaltDark.albedoTexture = makeTiledTex(GENERATED_TEX.basalt, 2.0, 1.4);
  basaltDark.albedoColor = new Color3(0.64, 0.6, 0.56);
  applyPbrMaps(basaltDark, stoneMaps, 0.56);

  const cobblestone = track(new PBRMaterial('cobblestone', scene));
  cobblestone.albedoTexture = makeTiledTex(GENERATED_TEX.cobble, 10, 10);
  cobblestone.albedoColor = new Color3(0.86, 0.82, 0.76);
  applyPbrMaps(cobblestone, stoneMaps, 0.55);

  const roadStone = track(new PBRMaterial('roadStone', scene));
  roadStone.albedoTexture = track(createDressedRoadTexture(scene));
  roadStone.albedoColor = new Color3(0.82, 0.78, 0.72);
  applyPbrMaps(roadStone, roadMaps, 0.58);

  const terrain = track(new PBRMaterial('terrain', scene));
  terrain.albedoTexture = makeTiledTex(GENERATED_TEX.terrain, 22, 22);
  terrain.albedoColor = new Color3(0.92, 0.87, 0.78);
  terrain.metallic = 0.0;
  terrain.roughness = 0.94;
  terrain.environmentIntensity = 0.42;

  const terraceStone = track(new PBRMaterial('terraceStone', scene));
  terraceStone.albedoTexture = makeTiledTex(GENERATED_TEX.cobble, 4.5, 2.5);
  terraceStone.albedoColor = new Color3(0.92, 0.84, 0.74);
  applyPbrMaps(terraceStone, roadMaps, 0.52);

  const teakWood = track(new PBRMaterial('teakWood', scene));
  teakWood.albedoTexture = track(createWoodTexture(scene));
  applyPbrMaps(teakWood, woodMaps, 0.62);

  const roofTile = track(new PBRMaterial('roofTile', scene));
  roofTile.albedoColor = new Color3(0.5, 0.21, 0.13);
  applyPbrMaps(roofTile, tileMaps, 0.74);

  const brass = track(new PBRMaterial('brass', scene));
  brass.albedoColor = new Color3(0.86, 0.66, 0.24);
  brass.metallic = 0.92;
  brass.roughness = 0.24;
  brass.environmentIntensity = 1.25;

  const iron = track(new PBRMaterial('iron', scene));
  iron.albedoColor = new Color3(0.28, 0.29, 0.32);
  iron.metallic = 0.86;
  iron.roughness = 0.44;
  iron.environmentIntensity = 1.05;

  const steelBlade = track(new PBRMaterial('steelBlade', scene));
  steelBlade.albedoColor = new Color3(0.82, 0.85, 0.9);
  steelBlade.metallic = 0.96;
  steelBlade.roughness = 0.16;
  steelBlade.emissiveColor = new Color3(0.05, 0.05, 0.06);
  steelBlade.environmentIntensity = 1.4;

  const bhagwaCloth = track(new PBRMaterial('bhagwaCloth', scene));
  bhagwaCloth.albedoTexture = track(createBhagwaTexture(scene));
  applyPbrMaps(bhagwaCloth, weaveMaps, 0.4);
  bhagwaCloth.emissiveColor = new Color3(0.24, 0.08, 0.01);
  bhagwaCloth.sheen.isEnabled = true;
  bhagwaCloth.sheen.intensity = 0.48;
  bhagwaCloth.sheen.color = new Color3(1.0, 0.72, 0.35);
  bhagwaCloth.backFaceCulling = false;

  const water = track(new PBRMaterial('water', scene));
  water.albedoColor = new Color3(0.08, 0.24, 0.28);
  water.metallic = 0.14;
  water.roughness = 0.06;
  water.alpha = 0.84;
  water.clearCoat.isEnabled = true;
  water.clearCoat.intensity = 1.0;
  water.clearCoat.roughness = 0.04;
  water.environmentIntensity = 1.35;

  const foliage = track(new PBRMaterial('foliage', scene));
  foliage.albedoColor = new Color3(0.22, 0.3, 0.12);
  foliage.metallic = 0.0;
  foliage.roughness = 0.88;
  foliage.subSurface.isTranslucencyEnabled = true;
  foliage.subSurface.translucencyIntensity = 0.16;
  foliage.environmentIntensity = 0.42;

  const bark = track(new PBRMaterial('bark', scene));
  bark.albedoColor = new Color3(0.26, 0.19, 0.13);
  applyPbrMaps(bark, woodMaps, 0.75);

  const grass = track(new PBRMaterial('sahyadriGrass', scene));
  grass.albedoColor = new Color3(0.21, 0.27, 0.11);
  grass.metallic = 0.0;
  grass.roughness = 0.9;
  grass.backFaceCulling = false;
  grass.environmentIntensity = 0.35;

  return {
    basaltWall,
    basaltDark,
    cobblestone,
    roadStone,
    terrain,
    terraceStone,
    teakWood,
    roofTile,
    brass,
    iron,
    steelBlade,
    bhagwaCloth,
    water,
    foliage,
    bark,
    grass,
    setWetness: (wetness: number, allowClearCoat = true) => {
      const w = Math.max(0, Math.min(1, wetness));
      const darken = 1 - w * 0.28;
      const wetCoat = allowClearCoat && w > 0.04;

      const applyWetStone = (mat: PBRMaterial, baseR: number, baseG: number, baseB: number) => {
        mat.albedoColor.set(baseR * darken, baseG * darken, baseB * (1 - w * 0.14));
        mat.roughness = 1.0 - w * 0.68;
        if (mat.clearCoat.isEnabled !== wetCoat) {
          mat.clearCoat.isEnabled = wetCoat;
        }
        if (wetCoat) {
          mat.clearCoat.intensity = w * 0.92;
          mat.clearCoat.roughness = 0.28 - w * 0.22;
        }
        mat.environmentIntensity = 0.78 + w * 0.72;
      };

      applyWetStone(basaltWall, 0.84, 0.79, 0.74);
      applyWetStone(basaltDark, 0.64, 0.6, 0.56);
      applyWetStone(cobblestone, 0.86, 0.82, 0.76);
      applyWetStone(roadStone, 0.82, 0.78, 0.72);
      applyWetStone(terraceStone, 0.92, 0.84, 0.74);

      teakWood.roughness = 1.0 - w * 0.45;
      if (teakWood.clearCoat.isEnabled !== wetCoat) teakWood.clearCoat.isEnabled = wetCoat;
      if (wetCoat) {
        teakWood.clearCoat.intensity = w * 0.55;
        teakWood.clearCoat.roughness = 0.34 - w * 0.2;
      }

      roofTile.roughness = 1.0 - w * 0.52;
      if (roofTile.clearCoat.isEnabled !== wetCoat) roofTile.clearCoat.isEnabled = wetCoat;
      if (wetCoat) {
        roofTile.clearCoat.intensity = w * 0.7;
        roofTile.clearCoat.roughness = 0.32 - w * 0.22;
      }
    },
    setEnvironmentMode: (mode: AtmosphereMode) => {
      const nextCube = createProceduralEnvCube(scene, mode);
      scene.environmentTexture = nextCube;
      scene.environmentIntensity = mode === 'night_watch' ? 0.62 : mode === 'monsoon_rain' ? 0.72 : 0.85;
      currentEnvTex?.dispose();
      currentEnvTex = nextCube;
    },
    dispose: () => {
      currentEnvTex?.dispose();
      currentEnvTex = null;
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}

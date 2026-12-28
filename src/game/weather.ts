import {
  Color3,
  ColorCurves,
  DefaultRenderingPipeline,
  Mesh,
  MeshBuilder,
  MirrorTexture,
  PBRMaterial,
  Plane,
  StandardMaterial,
  TransformNode,
  type DirectionalLight,
  type FreeCamera,
  type HemisphericLight,
  type Scene,
} from '@babylonjs/core';
import type { AtmosphereMode } from '../types/game';
import { getTerrainHeight } from './rules';
import type { WorldMaterials } from './textures';

export interface WindVector {
  x: number;
  z: number;
  strength: number;
}

export interface WeatherRig {
  root: TransformNode;
  setMode: (mode: AtmosphereMode, fogEnabled: boolean) => void;
  update: (dt: number, timeSec: number, centerX: number, centerZ: number) => void;
  getWindVector: () => WindVector;
  getWetness: () => number;
  dispose: () => void;
}

interface RainDropState {
  mesh: Mesh;
  ox: number;
  oy: number;
  oz: number;
  speed: number;
}

interface SplashRippleState {
  mesh: Mesh;
  age: number;
  maxAge: number;
}

interface AmbientMoteState {
  mesh: Mesh;
  ox: number;
  oy: number;
  oz: number;
  speed: number;
  phase: number;
  kind: 'dust' | 'leaf';
}

const PUDDLE_LOCATIONS = [
  { x: -3.6, z: 2.2, sx: 4.8, sz: 3.1, rot: 0.35 },
  { x: 4.8, z: -1.8, sx: 4.1, sz: 2.7, rot: -0.45 },
  { x: -6.5, z: 9.8, sx: 5.2, sz: 2.9, rot: 0.12 },
  { x: 2.1, z: 12.6, sx: 4.4, sz: 2.5, rot: -0.2 },
  { x: -1.4, z: -7.5, sx: 3.4, sz: 2.3, rot: 0.6 },
];

/**
 * Real-time Babylon.js Weather, Rain, Splash Ripples, Reflective PBR Courtyard Puddles,
 * Ambient Dust/Leaf Particles, Wet-Surface Accumulation, HDR Bloom & Color Grading.
 *
 * Adaptive budgets keep desktop GPUs gorgeous (HDR Bloom, ColorCurves, FXAA, MirrorTexture
 * planar reflections, denser particle pools) while remaining smooth on mobile/software WebGL.
 */
export function buildWeatherSystem(
  scene: Scene,
  camera: FreeCamera,
  materials: WorldMaterials,
  dirLight: DirectionalLight,
  hemiLight: HemisphericLight,
  isLowBudget: boolean
): WeatherRig {
  const root = new TransformNode('weatherSystem', scene);

  const rainCount = isLowBudget ? 56 : 140;
  const splashCount = isLowBudget ? 12 : 24;
  const moteCount = isLowBudget ? 16 : 36;

  let mode: AtmosphereMode = 'clear';
  let targetWetness = 0;
  let currentWetness = 0;
  let lastAppliedWetness = -1;
  let windDirX = 0.62;
  let windDirZ = -0.3;
  let windStrength = 0.55;
  let gustFactor = 1.0;
  let fogEnabled = true;

  // --- HDR Post-Processing Pipeline (Bloom, FXAA, Color Grading, ACES Tone Mapping) ---
  // Only allocate full multi-pass DefaultRenderingPipeline on hardware GPUs (!isLowBudget)
  // so software WebGL / low-end mobile devices stay smooth with zero frame stalls.
  let pipeline: DefaultRenderingPipeline | null = null;
  const colorCurves = new ColorCurves();
  if (!isLowBudget) {
    try {
      pipeline = new DefaultRenderingPipeline('swarajyaHdrPipeline', true, scene, [camera]);
      pipeline.fxaaEnabled = true;
      pipeline.bloomEnabled = true;
      pipeline.bloomThreshold = 0.84;
      pipeline.bloomWeight = 0.24;
      pipeline.bloomKernel = 48;
      pipeline.bloomScale = 0.5;
      pipeline.imageProcessingEnabled = true;
      pipeline.imageProcessing.toneMappingEnabled = true;
      pipeline.imageProcessing.toneMappingType = 1; // ACES filmic
      pipeline.imageProcessing.colorCurvesEnabled = true;
      pipeline.imageProcessing.colorCurves = colorCurves;
      pipeline.imageProcessing.vignetteEnabled = true;
      pipeline.imageProcessing.vignetteWeight = 0.72;
      pipeline.imageProcessing.vignetteCameraFov = 0.86;
    } catch {
      pipeline = null;
    }
  }

  // Fallback direct scene image processing config when pipeline is skipped
  const imgProc = pipeline?.imageProcessing ?? scene.imageProcessingConfiguration;
  imgProc.toneMappingEnabled = true;
  imgProc.toneMappingType = 1;
  imgProc.colorCurvesEnabled = true;
  imgProc.colorCurves = colorCurves;
  imgProc.vignetteEnabled = true;
  imgProc.vignetteWeight = 0.72;
  imgProc.vignetteCameraFov = 0.86;

  // --- Rain Streak & Splash Materials ---
  const rainMat = new StandardMaterial('rainStreakMat', scene);
  rainMat.emissiveColor = new Color3(0.76, 0.85, 0.94);
  rainMat.diffuseColor = new Color3(0.8, 0.88, 0.96);
  rainMat.alpha = 0.44;
  rainMat.disableLighting = true;

  const splashMat = new StandardMaterial('rainSplashMat', scene);
  splashMat.emissiveColor = new Color3(0.8, 0.9, 0.98);
  splashMat.alpha = 0.52;
  splashMat.disableLighting = true;

  // --- Reflective PBR Courtyard Puddle Material (+ Planar MirrorTexture on GPU) ---
  const puddleMat = new PBRMaterial('rainPuddlePbrMat', scene);
  puddleMat.albedoColor = new Color3(0.06, 0.11, 0.14);
  puddleMat.metallic = 0.18;
  puddleMat.roughness = 0.05;
  puddleMat.alpha = 0;
  puddleMat.clearCoat.isEnabled = !isLowBudget;
  puddleMat.clearCoat.intensity = 1.0;
  puddleMat.clearCoat.roughness = 0.03;
  puddleMat.environmentIntensity = 1.85;

  let mirrorTex: MirrorTexture | null = null;
  if (!isLowBudget) {
    try {
      mirrorTex = new MirrorTexture('puddlePlanarMirror', 256, scene, true);
      mirrorTex.mirrorPlane = new Plane(0, -1, 0, 0.045);
      mirrorTex.level = 0.55;
      puddleMat.reflectionTexture = mirrorTex;
    } catch {
      mirrorTex = null;
    }
  }

  // --- Ambient Dust Motes & Wind-Blown Leaf Materials ---
  const dustMat = new StandardMaterial('dustMoteMat', scene);
  dustMat.emissiveColor = new Color3(1.0, 0.86, 0.6);
  dustMat.alpha = 0.52;
  dustMat.disableLighting = true;

  const leafMat = new StandardMaterial('windLeafMat', scene);
  leafMat.diffuseColor = new Color3(0.42, 0.34, 0.14);
  leafMat.emissiveColor = new Color3(0.08, 0.06, 0.02);
  leafMat.backFaceCulling = false;

  // --- Pooled Rain Streak Meshes ---
  const drops: RainDropState[] = [];
  const dropBase = MeshBuilder.CreateBox(
    'rainStreakBase',
    { width: 0.028, height: 1.55, depth: 0.028 },
    scene
  );
  dropBase.material = rainMat;
  dropBase.isPickable = false;
  dropBase.setEnabled(false);
  dropBase.parent = root;

  for (let i = 0; i < rainCount; i++) {
    const inst = i === 0 ? dropBase : (dropBase.clone(`rainDrop_${i}`) as Mesh);
    inst.setEnabled(false);
    inst.parent = root;
    drops.push({
      mesh: inst,
      ox: Math.sin(i * 19.3) * 19,
      oy: ((i * 7.1) % 18) + 2,
      oz: Math.cos(i * 27.7) * 19,
      speed: 22 + (i % 7) * 2.4,
    });
  }

  // --- Pooled Expanding Splash Ripples ---
  const splashes: SplashRippleState[] = [];
  const splashBase = MeshBuilder.CreateTorus(
    'rainSplashBase',
    { diameter: 0.36, thickness: 0.036, tessellation: 12 },
    scene
  );
  splashBase.material = splashMat;
  splashBase.isPickable = false;
  splashBase.setEnabled(false);
  splashBase.parent = root;

  for (let i = 0; i < splashCount; i++) {
    const mesh = i === 0 ? splashBase : (splashBase.clone(`rainSplash_${i}`) as Mesh);
    const sx = Math.sin(i * 13.4) * 14;
    const sz = Math.cos(i * 17.9) * 14;
    mesh.position.set(sx, getTerrainHeight(sx, sz) + 0.045, sz);
    mesh.setEnabled(false);
    mesh.parent = root;
    splashes.push({
      mesh,
      age: (i / splashCount) * 0.65,
      maxAge: 0.48 + (i % 4) * 0.08,
    });
  }

  // --- Specular / Planar-Reflective Courtyard Puddles ---
  const puddles: Mesh[] = [];
  for (let i = 0; i < PUDDLE_LOCATIONS.length; i++) {
    const p = PUDDLE_LOCATIONS[i];
    const disc = MeshBuilder.CreateDisc(
      `courtyardPuddle_${i}`,
      { radius: 1, tessellation: 20 },
      scene
    );
    disc.rotation.x = Math.PI / 2;
    disc.rotation.y = p.rot;
    disc.scaling.set(p.sx * 0.5, p.sz * 0.5, 1);
    disc.position.set(p.x, getTerrainHeight(p.x, p.z) + 0.042, p.z);
    disc.material = puddleMat;
    disc.isPickable = false;
    disc.receiveShadows = true;
    disc.setEnabled(false);
    disc.parent = root;
    puddles.push(disc);
  }

  // --- Pooled Dust Motes & Wind-Driven Leaves ---
  const motes: AmbientMoteState[] = [];
  const dustBase = MeshBuilder.CreateSphere('dustMoteBase', { diameter: 0.08, segments: 4 }, scene);
  dustBase.material = dustMat;
  dustBase.isPickable = false;
  dustBase.setEnabled(false);
  dustBase.parent = root;

  const leafBase = MeshBuilder.CreateBox(
    'windLeafBase',
    { width: 0.22, height: 0.02, depth: 0.11 },
    scene
  );
  leafBase.material = leafMat;
  leafBase.isPickable = false;
  leafBase.setEnabled(false);
  leafBase.parent = root;

  for (let i = 0; i < moteCount; i++) {
    const isLeaf = i % 3 === 0;
    const mesh = isLeaf
      ? (leafBase.clone(`windLeaf_${i}`) as Mesh)
      : (dustBase.clone(`dustMote_${i}`) as Mesh);
    mesh.setEnabled(true);
    mesh.parent = root;
    motes.push({
      mesh,
      ox: Math.sin(i * 11.7) * 18,
      oy: 0.9 + (i % 7) * 0.95,
      oz: Math.cos(i * 16.3) * 18,
      speed: isLeaf ? 2.4 + (i % 4) * 0.7 : 0.75 + (i % 3) * 0.25,
      phase: i * 0.85,
      kind: isLeaf ? 'leaf' : 'dust',
    });
  }

  const registerMirrorCasters = () => {
    if (!mirrorTex) return;
    mirrorTex.renderList = scene.meshes.filter(
      (m) =>
        m.name !== 'rainPuddlePbrMat' &&
        !m.name.startsWith('courtyardPuddle_') &&
        !m.name.startsWith('rainDrop_') &&
        !m.name.startsWith('rainSplash_') &&
        (m.name === 'skyDome' ||
          m.name === 'sunDisc' ||
          m.name.startsWith('fort_') ||
          m.name.startsWith('gate') ||
          m.name.startsWith('brazier') ||
          m.name === 'bhagwaZenda')
    );
  };

  const applyAtmosphereLighting = () => {
    materials.setEnvironmentMode?.(mode);

    if (mode === 'monsoon_rain') {
      dirLight.diffuse = new Color3(0.72, 0.82, 0.94);
      dirLight.specular = new Color3(0.88, 0.94, 1.0);
      dirLight.intensity = 1.08;
      hemiLight.diffuse = new Color3(0.48, 0.58, 0.72);
      hemiLight.groundColor = new Color3(0.22, 0.25, 0.29);
      hemiLight.intensity = 0.82;
      scene.fogColor = new Color3(0.39, 0.46, 0.54);
      scene.fogDensity = fogEnabled ? 0.0155 : 0;
      imgProc.exposure = 1.24;
      imgProc.contrast = 1.1;
      imgProc.vignetteWeight = 0.78;
      colorCurves.globalSaturation = -16;
      colorCurves.shadowsHue = 212;
      colorCurves.shadowsDensity = 24;
      colorCurves.highlightsHue = 205;
      colorCurves.highlightsDensity = 12;
      dustMat.emissiveColor = new Color3(0.72, 0.8, 0.88);
      dustMat.alpha = 0.28;
      targetWetness = 1.0;
      windDirX = 0.84;
      windDirZ = -0.42;
      windStrength = 1.55;
      if (pipeline) {
        pipeline.bloomWeight = 0.22;
      }
    } else if (mode === 'night_watch') {
      dirLight.diffuse = new Color3(0.48, 0.62, 0.92);
      dirLight.specular = new Color3(0.72, 0.84, 1.0);
      dirLight.intensity = 0.68;
      hemiLight.diffuse = new Color3(0.24, 0.34, 0.56);
      hemiLight.groundColor = new Color3(0.14, 0.11, 0.09);
      hemiLight.intensity = 0.56;
      scene.fogColor = new Color3(0.08, 0.12, 0.22);
      scene.fogDensity = fogEnabled ? 0.0135 : 0;
      imgProc.exposure = 1.38;
      imgProc.contrast = 1.14;
      imgProc.vignetteWeight = 0.86;
      colorCurves.globalSaturation = 6;
      colorCurves.shadowsHue = 228;
      colorCurves.shadowsDensity = 34;
      colorCurves.highlightsHue = 32;
      colorCurves.highlightsDensity = 20;
      dustMat.emissiveColor = new Color3(1.0, 0.72, 0.34);
      dustMat.alpha = 0.45;
      targetWetness = 0.28;
      windDirX = 0.52;
      windDirZ = -0.26;
      windStrength = 0.82;
      if (pipeline) {
        pipeline.bloomWeight = 0.34;
      }
    } else {
      // Crisp Sahyadri daylight: cool slate-blue sky overcast contrast + warm golden sunlight
      dirLight.diffuse = new Color3(1.0, 0.9, 0.72);
      dirLight.specular = new Color3(1.0, 0.94, 0.8);
      dirLight.intensity = 1.9;
      hemiLight.diffuse = new Color3(0.74, 0.84, 0.98);
      hemiLight.groundColor = new Color3(0.5, 0.43, 0.35);
      hemiLight.intensity = 1.08;
      scene.fogColor = new Color3(0.66, 0.72, 0.78);
      scene.fogDensity = fogEnabled ? 0.004 : 0;
      imgProc.exposure = 1.15;
      imgProc.contrast = 1.16;
      imgProc.vignetteWeight = 0.65;
      colorCurves.globalSaturation = 6;
      colorCurves.shadowsHue = 216;
      colorCurves.shadowsDensity = 16;
      colorCurves.highlightsHue = 40;
      colorCurves.highlightsDensity = 16;
      dustMat.emissiveColor = new Color3(1.0, 0.9, 0.68);
      dustMat.alpha = 0.46;
      targetWetness = 0.0;
      windDirX = 0.62;
      windDirZ = -0.3;
      windStrength = 0.58;
      if (pipeline) {
        pipeline.bloomWeight = 0.2;
      }
    }
  };

  applyAtmosphereLighting();
  // Defer planar mirror caster list slightly so fort environment meshes already exist
  setTimeout(registerMirrorCasters, 250);

  return {
    root,
    setMode(nextMode: AtmosphereMode, nextFogEnabled: boolean) {
      mode = nextMode;
      fogEnabled = nextFogEnabled;
      applyAtmosphereLighting();
      registerMirrorCasters();
    },
    getWindVector() {
      return { x: windDirX, z: windDirZ, strength: windStrength * gustFactor };
    },
    getWetness() {
      return currentWetness;
    },
    update(dt: number, timeSec: number, centerX: number, centerZ: number) {
      gustFactor = 1 + Math.sin(timeSec * 0.85) * 0.24 + Math.cos(timeSec * 1.9) * 0.08;

      // Smooth wet surface accumulation / evaporation on all PBR stone/wood/tile materials
      // (throttled to >0.025 deltas to prevent needless GPU uniform/shader churn)
      const wetRate = targetWetness > currentWetness ? 0.85 : 0.45;
      currentWetness += (targetWetness - currentWetness) * Math.min(1, dt * wetRate);
      if (Math.abs(currentWetness - lastAppliedWetness) > 0.025) {
        lastAppliedWetness = currentWetness;
        materials.setWetness?.(currentWetness, !isLowBudget);
      }

      // Update specular/planar-reflective courtyard puddles visibility
      const puddleAlpha = Math.max(0, Math.min(0.68, (currentWetness - 0.08) * 0.78));
      puddleMat.alpha = puddleAlpha;
      const showPuddles = puddleAlpha > 0.02;
      for (let i = 0; i < puddles.length; i++) {
        if (puddles[i].isEnabled() !== showPuddles) {
          puddles[i].setEnabled(showPuddles);
        }
      }

      // Always swirl ambient golden dust motes & wind-blown leaves
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.ox += windDirX * m.speed * windStrength * gustFactor * dt;
        m.oz += windDirZ * m.speed * windStrength * gustFactor * dt;
        if (m.kind === 'leaf') {
          m.oy -= (0.65 + Math.sin(timeSec * 2.2 + m.phase) * 0.35) * dt;
          m.mesh.rotation.x = timeSec * 2.4 + m.phase;
          m.mesh.rotation.z = Math.sin(timeSec * 3.1 + m.phase) * 1.2;
        } else {
          m.oy += Math.sin(timeSec * 0.9 + m.phase) * 0.22 * dt;
        }
        if (Math.abs(m.ox) > 20 || Math.abs(m.oz) > 20 || m.oy < 0.25) {
          m.ox = Math.sin(i * 17.3 + timeSec * 0.7) * 16 - windDirX * 6;
          m.oz = Math.cos(i * 23.1 + timeSec * 0.5) * 16 - windDirZ * 6;
          m.oy = m.kind === 'leaf' ? 5.5 + (i % 5) * 0.85 : 0.9 + (i % 6) * 0.85;
        }
        m.mesh.position.set(centerX + m.ox, m.oy, centerZ + m.oz);
      }

      const isRaining = mode === 'monsoon_rain';
      if (!isRaining) {
        for (let i = 0; i < drops.length; i++) drops[i].mesh.setEnabled(false);
        for (let i = 0; i < splashes.length; i++) splashes[i].mesh.setEnabled(false);
        return;
      }

      // Dynamic wind gusts shifting rain slant along live wind vector
      const tiltX = windDirX * 0.24 * gustFactor;
      const tiltZ = windDirZ * 0.24 * gustFactor;

      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        d.mesh.setEnabled(true);
        d.oy -= d.speed * dt;
        d.ox += windDirX * 5.2 * gustFactor * dt;
        d.oz += windDirZ * 5.2 * gustFactor * dt;

        if (d.oy < 0.1) {
          d.oy = 16 + (i % 6) * 1.5;
          d.ox = Math.sin(i * 19.3 + timeSec * 1.7) * 19;
          d.oz = Math.cos(i * 27.7 + timeSec * 1.3) * 19;
        }

        d.mesh.position.set(centerX + d.ox, d.oy, centerZ + d.oz);
        d.mesh.rotation.z = -tiltX;
        d.mesh.rotation.x = tiltZ;
      }

      for (let i = 0; i < splashes.length; i++) {
        const s = splashes[i];
        s.mesh.setEnabled(true);
        s.age += dt;
        if (s.age >= s.maxAge) {
          s.age = 0;
          const sx = centerX + Math.sin(i * 15.1 + timeSec * 5.2) * 14;
          const sz = centerZ + Math.cos(i * 21.7 + timeSec * 4.3) * 14;
          s.mesh.position.set(sx, getTerrainHeight(sx, sz) + 0.045, sz);
        }
        const t = s.age / s.maxAge;
        const scale = 0.38 + t * 2.35;
        s.mesh.scaling.set(scale, 1, scale);
      }
    },
    dispose() {
      mirrorTex?.dispose();
      pipeline?.dispose();
      rainMat.dispose();
      splashMat.dispose();
      puddleMat.dispose();
      dustMat.dispose();
      leafMat.dispose();
      root.dispose();
    },
  };
}

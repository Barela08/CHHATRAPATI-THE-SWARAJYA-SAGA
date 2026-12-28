import {
  Color3,
  Color4,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PointLight,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  type Scene,
} from '@babylonjs/core';
import type { AtmosphereMode } from '../types/game';
import { FORT_COLLIDERS, getTerrainHeight } from './rules';
import type { WorldMaterials } from './textures';
import type { WindVector } from './weather';

export interface EnvironmentRig {
  root: TransformNode;
  setAtmosphere: (mode: AtmosphereMode) => void;
  update: (timeSec: number, dt: number, wind?: WindVector) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

interface BirdActor {
  node: TransformNode;
  leftWing: Mesh;
  rightWing: Mesh;
  radius: number;
  speed: number;
  altitude: number;
  phase: number;
  centerX: number;
  centerZ: number;
}

/**
 * Builds the Shivneri-inspired 3D fort environment:
 * - Dynamic sky dome re-painted live for Golden Hour / Monsoon Rain / Night Watch (+ stars & moon)
 * - Volumetric golden-hour god-ray light shafts streaming across the Maha Darwaza courtyard
 * - Piece-by-piece Maha Darwaza twin bastion gateway, curtain walls, pilasters & kangura battlements
 * - Dressed basalt Raja Marg stone approach pathway with raised drainage curbs
 * - Raised South Darbar pavilion (wada pillars, sloped terracotta tile roof, brass kalash)
 * - Wind-coupled Bhagwa Zenda swallowtail saffron pennant, tree canopies & Sahyadri grass tufts
 * - Rippling stone cistern (Haud) water basin & flickering braziers reacting to live wind
 */
export function buildShivneriEnvironment(
  scene: Scene,
  materials: WorldMaterials,
  shadowGenerator: ShadowGenerator | null
): EnvironmentRig {
  const root = new TransformNode('shivneriEnvironment', scene);
  const shadowCasters: Mesh[] = [];
  const animatedLights: Array<{ light: PointLight; base: number; phase: number }> = [];
  const swayingTrees: Array<{ node: TransformNode; phase: number }> = [];
  const grassTufts: Array<{ node: TransformNode; phase: number }> = [];
  const birds: BirdActor[] = [];
  const flames: Array<{ mesh: Mesh; baseScale: number; phase: number }> = [];

  const registerCaster = (m: Mesh) => {
    m.receiveShadows = true;
    shadowCasters.push(m);
    if (shadowGenerator) {
      shadowGenerator.addShadowCaster(m);
    }
    return m;
  };

  // --- Dynamic Sky Dome (Re-painted live per AtmosphereMode, exempt from scene fog) ---
  const skyDome = MeshBuilder.CreateSphere('skyDome', { diameter: 380, segments: 24 }, scene);
  skyDome.parent = root;
  const skyTex = new DynamicTexture('skyGradTex', { width: 256, height: 256 }, scene, false);
  const skyMat = new StandardMaterial('skyMat', scene);
  skyMat.emissiveTexture = skyTex;
  skyMat.disableLighting = true;
  skyMat.fogEnabled = false;
  skyMat.backFaceCulling = false;
  skyDome.material = skyMat;
  skyDome.infiniteDistance = true;

  // Sun / Moon disc in NW sky behind Maha Darwaza
  const sunDisc = MeshBuilder.CreateSphere('sunDisc', { diameter: 16, segments: 12 }, scene);
  sunDisc.position.set(-78, 46, 132);
  sunDisc.parent = root;
  const sunMat = new StandardMaterial('sunMat', scene);
  sunMat.emissiveColor = new Color3(1.0, 0.94, 0.76);
  sunMat.disableLighting = true;
  sunMat.fogEnabled = false;
  sunDisc.material = sunMat;

  // Subtle high drifting translucent cloud wisps (exempt from fog so no solid oval blobs)
  const cloudMat = new StandardMaterial('cloudMat', scene);
  cloudMat.emissiveColor = new Color3(0.92, 0.94, 0.97);
  cloudMat.alpha = 0.14;
  cloudMat.disableLighting = true;
  cloudMat.fogEnabled = false;
  const clouds: Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + 0.18;
    const dist = 122 + (i % 3) * 14;
    const cloud = MeshBuilder.CreateSphere(
      `cloud_${i}`,
      { diameter: 26 + (i % 3) * 12, segments: 8 },
      scene
    );
    cloud.scaling.set(2.4 + (i % 2) * 0.8, 0.16, 1.1);
    cloud.position.set(Math.cos(angle) * dist, 52 + (i % 3) * 10, Math.sin(angle) * dist);
    cloud.rotation.y = -angle;
    cloud.material = cloudMat;
    cloud.isPickable = false;
    cloud.parent = root;
    clouds.push(cloud);
  }

  // --- Volumetric God-Ray Light Shafts (Additive angled light beams across Maha Darwaza) ---
  const godRayMat = new StandardMaterial('godRayMat', scene);
  godRayMat.emissiveColor = new Color3(1.0, 0.84, 0.56);
  godRayMat.alpha = 0.085;
  godRayMat.disableLighting = true;
  godRayMat.backFaceCulling = false;
  const godRays: Mesh[] = [];
  const raySpecs = [
    { x: -1.8, y: 8.5, z: 18.0, h: 24, rTop: 1.6, rBot: 6.2 },
    { x: 3.4, y: 9.2, z: 13.5, h: 25, rTop: 1.2, rBot: 5.4 },
    { x: -8.0, y: 8.8, z: 6.0, h: 22, rTop: 1.4, rBot: 5.8 },
  ];
  raySpecs.forEach((r, idx) => {
    const cone = MeshBuilder.CreateCylinder(
      `godRay_${idx}`,
      { diameterTop: r.rTop * 2, diameterBottom: r.rBot * 2, height: r.h, tessellation: 14, cap: Mesh.NO_CAP },
      scene
    );
    cone.position.set(r.x, r.y, r.z);
    cone.rotation.z = -0.44;
    cone.rotation.x = 0.28;
    cone.material = godRayMat;
    cone.isPickable = false;
    cone.parent = root;
    godRays.push(cone);
  });

  // Valley mist plane below plateau cliffs
  const valleyMist = MeshBuilder.CreateGround('valleyMist', { width: 280, height: 280 }, scene);
  valleyMist.position.y = -4.2;
  const mistMat = new StandardMaterial('valleyMistMat', scene);
  mistMat.emissiveColor = new Color3(0.84, 0.72, 0.56);
  mistMat.alpha = 0.22;
  mistMat.disableLighting = true;
  valleyMist.material = mistMat;
  valleyMist.parent = root;

  const paintSky = (mode: AtmosphereMode) => {
    const ctx = skyTex.getContext();
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    if (mode === 'monsoon_rain') {
      grad.addColorStop(0.0, '#1e2834');
      grad.addColorStop(0.32, '#3a4a5c');
      grad.addColorStop(0.55, '#647686');
      grad.addColorStop(0.75, '#465462');
      grad.addColorStop(1.0, '#1e242a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      sunMat.emissiveColor = new Color3(0.72, 0.8, 0.9);
      sunDisc.setEnabled(false);
      cloudMat.emissiveColor = new Color3(0.36, 0.44, 0.52);
      cloudMat.alpha = 0.24;
      mistMat.emissiveColor = new Color3(0.42, 0.49, 0.58);
      mistMat.alpha = 0.34;
      godRayMat.emissiveColor = new Color3(0.7, 0.82, 0.94);
      godRayMat.alpha = 0.025;
      scene.clearColor = new Color4(0.39, 0.46, 0.54, 1.0);
    } else if (mode === 'night_watch') {
      grad.addColorStop(0.0, '#070b18');
      grad.addColorStop(0.38, '#101a34');
      grad.addColorStop(0.58, '#1d2d52');
      grad.addColorStop(0.78, '#121a30');
      grad.addColorStop(1.0, '#070a12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      // Crisp starfield specks across upper night dome
      ctx.fillStyle = 'rgba(232, 240, 255, 0.88)';
      for (let i = 0; i < 80; i++) {
        const sx = (i * 73 + 17) % 256;
        const sy = (i * 29 + 5) % 120;
        ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
      }
      sunMat.emissiveColor = new Color3(0.84, 0.9, 1.0);
      sunDisc.setEnabled(true);
      cloudMat.emissiveColor = new Color3(0.18, 0.24, 0.38);
      cloudMat.alpha = 0.16;
      mistMat.emissiveColor = new Color3(0.1, 0.14, 0.24);
      mistMat.alpha = 0.28;
      godRayMat.emissiveColor = new Color3(0.52, 0.66, 0.98);
      godRayMat.alpha = 0.032;
      scene.clearColor = new Color4(0.08, 0.12, 0.22, 1.0);
    } else {
      // Dramatic Sahyadri overcast slate-blue cumulus breaking into warm sunlit horizon (placed in visible horizon band y=104..152)
      grad.addColorStop(0.0, '#22364c');
      grad.addColorStop(0.32, '#3d5874');
      grad.addColorStop(0.45, '#5a7692');
      grad.addColorStop(0.54, '#8fa6ba');
      grad.addColorStop(0.6, '#d8ceb8');
      grad.addColorStop(0.65, '#edd2a4');
      grad.addColorStop(0.76, '#7e766b');
      grad.addColorStop(1.0, '#2d2823');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      // Soft multi-puff sunlit cumulus clouds painted smoothly across the dome
      const fillOval = (ox: number, oy: number, rx: number, ry: number) => {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(1, ry / Math.max(1, rx));
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      const drawCloudBank = (cx: number, cy: number, rx: number, ry: number, litColor: string, shadeColor: string) => {
        ctx.fillStyle = shadeColor;
        for (let k = -2; k <= 2; k++) {
          fillOval(cx + k * rx * 0.42, cy + Math.abs(k) * 2.0, rx * (0.72 - Math.abs(k) * 0.1), ry * 0.78);
        }
        ctx.fillStyle = litColor;
        for (let k = -2; k <= 2; k++) {
          fillOval(cx + k * rx * 0.4 - 2, cy - ry * 0.28 + Math.abs(k) * 1.6, rx * (0.6 - Math.abs(k) * 0.08), ry * 0.6);
        }
      };

      // Band directly behind Maha Darwaza & courtyard horizon
      drawCloudBank(38, 128, 36, 12, 'rgba(244, 240, 232, 0.78)', 'rgba(64, 82, 104, 0.56)');
      drawCloudBank(118, 122, 48, 14, 'rgba(250, 245, 234, 0.82)', 'rgba(60, 78, 98, 0.6)');
      drawCloudBank(202, 130, 42, 12, 'rgba(246, 240, 228, 0.74)', 'rgba(66, 86, 108, 0.54)');
      drawCloudBank(76, 142, 34, 9, 'rgba(255, 242, 214, 0.68)', 'rgba(92, 106, 122, 0.42)');
      drawCloudBank(168, 140, 38, 10, 'rgba(255, 240, 208, 0.7)', 'rgba(88, 102, 118, 0.45)');
      drawCloudBank(242, 142, 28, 8, 'rgba(252, 238, 210, 0.62)', 'rgba(92, 106, 122, 0.4)');

      sunMat.emissiveColor = new Color3(1.0, 0.94, 0.76);
      sunDisc.setEnabled(true);
      cloudMat.emissiveColor = new Color3(0.92, 0.94, 0.97);
      cloudMat.alpha = 0.08;
      mistMat.emissiveColor = new Color3(0.68, 0.74, 0.8);
      mistMat.alpha = 0.16;
      godRayMat.emissiveColor = new Color3(1.0, 0.9, 0.7);
      godRayMat.alpha = 0.036;
      scene.clearColor = new Color4(0.5, 0.6, 0.7, 1.0);
    }
    skyTex.update();
  };

  paintSky('clear');

  // --- Dressed Basalt Raja Marg Courtyard Approach Road + Curbs ---
  const roadStrip = MeshBuilder.CreateBox(
    'rajaMargRoad',
    { width: 6.2, height: 0.08, depth: 36.5 },
    scene
  );
  roadStrip.position.set(0, 0.032, 5.2);
  roadStrip.material = materials.roadStone;
  roadStrip.receiveShadows = true;
  roadStrip.parent = root;
  roadStrip.freezeWorldMatrix();

  for (const side of [-1, 1]) {
    const curb = MeshBuilder.CreateBox(
      `rajaMargCurb_${side}`,
      { width: 0.36, height: 0.14, depth: 36.5 },
      scene
    );
    curb.position.set(side * 3.25, 0.06, 5.2);
    curb.material = materials.basaltDark;
    curb.receiveShadows = true;
    curb.parent = root;
    curb.freezeWorldMatrix();
  }

  // Carved stone threshold slabs rising visually along Raja Marg approach toward Maha Darwaza
  for (let s = 0; s < 8; s++) {
    const sz = -3.0 + s * 3.4;
    const slab = MeshBuilder.CreateBox(
      `approachSlab_${s}`,
      { width: 6.1, height: 0.095, depth: 1.55 },
      scene
    );
    slab.position.set(0, 0.052 + (s >= 5 ? (s - 4) * 0.025 : 0), sz);
    slab.material = materials.basaltDark;
    slab.receiveShadows = true;
    slab.parent = root;
    slab.freezeWorldMatrix();
  }

  // Low natural rounded Sahyadri basalt boulders framing the courtyard edges (no sharp pyramids)
  const approachRocks = [
    [-7.8, -1.8, 0.95], [-10.2, 14.2, 1.25], [8.2, -0.8, 1.05], [10.4, 15.0, 1.2],
    [-14.8, 19.6, 1.35], [14.8, 19.6, 1.3],
  ];
  approachRocks.forEach(([rx, rz, sz], idx) => {
    const boulder = MeshBuilder.CreateIcoSphere(
      `approachRock_${idx}`,
      { radius: sz * 0.85, subdivisions: 2, flat: true },
      scene
    );
    boulder.position.set(rx, getTerrainHeight(rx, rz) + sz * 0.16, rz);
    boulder.scaling.set(1.55, 0.46 + (idx % 2) * 0.12, 1.18);
    boulder.rotation.set(0.08 * (idx % 3), idx * 1.1, 0.06);
    boulder.material = materials.basaltDark;
    boulder.receiveShadows = true;
    boulder.parent = root;
    boulder.freezeWorldMatrix();
  });

  // --- Fort Walls & Bastions aligned to FORT_COLLIDERS ---
  const addKanguraRow = (
    parent: TransformNode,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    topY: number
  ) => {
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const horizontal = spanX >= spanZ;
    const length = horizontal ? spanX : spanZ;
    const count = Math.max(2, Math.floor(length / 2.2));
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const mx = horizontal ? minX + spanX * t : (minX + maxX) * 0.5;
      const mz = horizontal ? (minZ + maxZ) * 0.5 : minZ + spanZ * t;
      const merlon = MeshBuilder.CreateBox(
        `merlon_${i}_${Math.round(mx)}_${Math.round(mz)}`,
        { width: horizontal ? 1.15 : 0.9, height: 1.05, depth: horizontal ? 0.9 : 1.15 },
        scene
      );
      merlon.position.set(mx, topY + 0.5, mz);
      merlon.material = materials.basaltDark;
      merlon.parent = parent;
      merlon.receiveShadows = true;
      merlon.freezeWorldMatrix();
    }
  };

  for (const obs of FORT_COLLIDERS) {
    if (obs.id.startsWith('pillar_') || obs.id.startsWith('plinth_') || obs.id === 'cistern_curb' || obs.id === 'flag_dais') {
      continue;
    }
    const w = obs.maxX - obs.minX;
    const d = obs.maxZ - obs.minZ;
    const cx = (obs.minX + obs.maxX) * 0.5;
    const cz = (obs.minZ + obs.maxZ) * 0.5;
    const wall = MeshBuilder.CreateBox(
      `fort_${obs.id}`,
      { width: w, height: obs.height + 1.5, depth: d },
      scene
    );
    wall.position.set(cx, (obs.height - 1.5) * 0.5, cz);
    wall.material = materials.basaltWall;
    wall.parent = root;
    registerCaster(wall);
    wall.freezeWorldMatrix();

    // Stone coping ledge along wall top + ground plinth footing trim
    const ledge = MeshBuilder.CreateBox(
      `ledge_${obs.id}`,
      { width: w + 0.45, height: 0.44, depth: d + 0.45 },
      scene
    );
    ledge.position.set(cx, obs.height + 0.08, cz);
    ledge.material = materials.basaltDark;
    ledge.parent = root;
    ledge.receiveShadows = true;
    ledge.freezeWorldMatrix();

    const plinth = MeshBuilder.CreateBox(
      `footing_${obs.id}`,
      { width: w + 0.35, height: 0.65, depth: d + 0.35 },
      scene
    );
    plinth.position.set(cx, 0.32, cz);
    plinth.material = materials.basaltDark;
    plinth.parent = root;
    plinth.receiveShadows = true;
    plinth.freezeWorldMatrix();

    addKanguraRow(root, obs.minX, obs.maxX, obs.minZ, obs.maxZ, obs.height + 0.2);
  }

  // --- Grand Maha Darwaza Gateway Centerpiece (North Z = +24.8) ---
  const gateNode = new TransformNode('mahaDarwaza', scene);
  gateNode.parent = root;

  const lintel = MeshBuilder.CreateBox('gateLintel', { width: 9.2, height: 3.0, depth: 4.8 }, scene);
  lintel.position.set(0, 7.65, 25.0);
  lintel.material = materials.basaltWall;
  lintel.parent = gateNode;
  registerCaster(lintel);
  lintel.freezeWorldMatrix();

  // Carved stone cornice molding under Maha Darwaza parapet
  const cornice = MeshBuilder.CreateBox('gateCornice', { width: 9.8, height: 0.38, depth: 5.3 }, scene);
  cornice.position.set(0, 9.15, 25.0);
  cornice.material = materials.basaltDark;
  cornice.parent = gateNode;
  cornice.freezeWorldMatrix();

  for (const side of [-1, 1]) {
    const haunch = MeshBuilder.CreateBox('gateHaunch', { width: 2.35, height: 1.05, depth: 4.15 }, scene);
    haunch.position.set(side * 3.18, 5.75, 25.0);
    haunch.rotation.z = side * 0.52;
    haunch.material = materials.basaltDark;
    haunch.parent = gateNode;
    haunch.receiveShadows = true;
    haunch.freezeWorldMatrix();

    // Flanking stone gate pilasters framing the archway
    const pilaster = MeshBuilder.CreateBox(`gatePilaster_${side}`, { width: 0.95, height: 7.4, depth: 0.45 }, scene);
    pilaster.position.set(side * 4.55, 3.7, 22.7);
    pilaster.material = materials.basaltDark;
    pilaster.parent = gateNode;
    pilaster.receiveShadows = true;
    pilaster.freezeWorldMatrix();

    const buruj = MeshBuilder.CreateCylinder(
      `gateBuruj_${side}`,
      { diameter: 7.4, height: 12.6, tessellation: 18 },
      scene
    );
    buruj.position.set(side * 9.4, 5.4, 27.6);
    buruj.material = materials.basaltWall;
    buruj.parent = gateNode;
    registerCaster(buruj);
    buruj.freezeWorldMatrix();

    const ring = MeshBuilder.CreateCylinder(
      `gateRing_${side}`,
      { diameter: 7.85, height: 0.55, tessellation: 18 },
      scene
    );
    ring.position.set(side * 9.4, 11.4, 27.6);
    ring.material = materials.basaltDark;
    ring.parent = gateNode;
    ring.freezeWorldMatrix();

    const door = MeshBuilder.CreateBox(`gateDoor_${side}`, { width: 3.1, height: 5.4, depth: 0.35 }, scene);
    door.position.set(side * 3.65, 2.7, 23.0);
    door.rotation.y = side * -1.05;
    door.material = materials.teakWood;
    door.parent = gateNode;
    registerCaster(door);

    for (let row = 0; row < 3; row++) {
      const stud = MeshBuilder.CreateSphere(`doorStud_${side}_${row}`, { diameter: 0.24, segments: 6 }, scene);
      stud.position.set(side * 0.65, -1.4 + row * 1.4, -0.2);
      stud.material = materials.brass;
      stud.parent = door;
    }
  }

  for (let i = -3; i <= 3; i++) {
    const fin = MeshBuilder.CreateBox(`gateCrown_${i}`, { width: 0.9, height: 1.0, depth: 0.9 }, scene);
    fin.position.set(i * 1.3, 9.65, 23.1);
    fin.material = materials.basaltDark;
    fin.parent = gateNode;
    fin.freezeWorldMatrix();
  }

  const medallion = MeshBuilder.CreateCylinder(
    'gateMedallion',
    { diameter: 1.65, height: 0.25, tessellation: 16 },
    scene
  );
  medallion.position.set(0, 7.35, 22.35);
  medallion.rotation.x = Math.PI * 0.5;
  medallion.material = materials.brass;
  medallion.parent = gateNode;
  medallion.freezeWorldMatrix();

  const corners = [
    [-27.5, 25.0],
    [27.5, 25.0],
    [-27.5, -25.8],
    [27.5, -25.8],
  ];
  corners.forEach(([cx, cz], idx) => {
    const tower = MeshBuilder.CreateCylinder(
      `cornerTower_${idx}`,
      { diameter: 8.6, height: 11.4, tessellation: 16 },
      scene
    );
    tower.position.set(cx, 4.4, cz);
    tower.material = materials.basaltWall;
    tower.parent = root;
    registerCaster(tower);
    tower.freezeWorldMatrix();

    const cap = MeshBuilder.CreateCylinder(
      `cornerCap_${idx}`,
      { diameter: 9.1, height: 0.5, tessellation: 16 },
      scene
    );
    cap.position.set(cx, 10.1, cz);
    cap.material = materials.basaltDark;
    cap.parent = root;
    cap.freezeWorldMatrix();
  });

  // --- South Royal Darbar Pavilion ---
  const wada = new TransformNode('darbarPavilion', scene);
  wada.parent = root;

  const pillarCoords = [
    [-7.9, -16.5],
    [-2.5, -16.5],
    [2.5, -16.5],
    [7.9, -16.5],
    [-7.9, -22.2],
    [-2.5, -22.2],
    [2.5, -22.2],
    [7.9, -22.2],
  ];
  pillarCoords.forEach(([px, pz], idx) => {
    const base = MeshBuilder.CreateBox(`pillarBase_${idx}`, { width: 1.05, height: 0.55, depth: 1.05 }, scene);
    base.position.set(px, 1.62, pz);
    base.material = materials.basaltDark;
    base.parent = wada;
    base.freezeWorldMatrix();

    const shaft = MeshBuilder.CreateCylinder(
      `pillarShaft_${idx}`,
      { diameterTop: 0.44, diameterBottom: 0.52, height: 3.7, tessellation: 10 },
      scene
    );
    shaft.position.set(px, 3.65, pz);
    shaft.material = materials.teakWood;
    shaft.parent = wada;
    registerCaster(shaft);
    shaft.freezeWorldMatrix();

    const capital = MeshBuilder.CreateBox(`pillarCap_${idx}`, { width: 0.92, height: 0.34, depth: 0.92 }, scene);
    capital.position.set(px, 5.55, pz);
    capital.material = materials.brass;
    capital.parent = wada;
    capital.freezeWorldMatrix();
  });

  const roofMain = MeshBuilder.CreateBox('wadaRoofBeam', { width: 18.6, height: 0.5, depth: 7.4 }, scene);
  roofMain.position.set(0, 5.88, -19.35);
  roofMain.material = materials.teakWood;
  roofMain.parent = wada;
  registerCaster(roofMain);

  const roofSlopeFront = MeshBuilder.CreateBox('wadaRoofFront', { width: 19.6, height: 0.35, depth: 4.5 }, scene);
  roofSlopeFront.position.set(0, 6.72, -17.3);
  roofSlopeFront.rotation.x = -0.34;
  roofSlopeFront.material = materials.roofTile;
  roofSlopeFront.parent = wada;
  registerCaster(roofSlopeFront);

  const roofSlopeBack = MeshBuilder.CreateBox('wadaRoofBack', { width: 19.6, height: 0.35, depth: 4.5 }, scene);
  roofSlopeBack.position.set(0, 6.72, -21.4);
  roofSlopeBack.rotation.x = 0.34;
  roofSlopeBack.material = materials.roofTile;
  roofSlopeBack.parent = wada;
  registerCaster(roofSlopeBack);

  for (const fx of [-6.8, 0, 6.8]) {
    const kalash = MeshBuilder.CreateSphere(`kalash_${fx}`, { diameter: 0.52, segments: 10 }, scene);
    kalash.position.set(fx, 7.65, -19.35);
    kalash.scaling.y = 1.45;
    kalash.material = materials.brass;
    kalash.parent = wada;
  }

  const backDrape = MeshBuilder.CreateBox('royalDrape', { width: 4.4, height: 3.1, depth: 0.08 }, scene);
  backDrape.position.set(0, 3.65, -23.75);
  backDrape.material = materials.bhagwaCloth;
  backDrape.parent = wada;

  // --- West Dais & Wind-Driven Bhagwa Zenda Flagpole ---
  const dais = MeshBuilder.CreateBox('flagDais', { width: 4.0, height: 1.0, depth: 4.0 }, scene);
  dais.position.set(-17.2, 0.5, -2.2);
  dais.material = materials.basaltDark;
  dais.parent = root;
  registerCaster(dais);
  dais.freezeWorldMatrix();

  const pole = MeshBuilder.CreateCylinder('flagPole', { diameterTop: 0.14, diameterBottom: 0.24, height: 12.2, tessellation: 10 }, scene);
  pole.position.set(-17.2, 6.6, -2.2);
  pole.material = materials.teakWood;
  pole.parent = root;
  registerCaster(pole);

  const finial = MeshBuilder.CreateSphere('flagFinial', { diameter: 0.42, segments: 10 }, scene);
  finial.position.set(-17.2, 12.85, -2.2);
  finial.material = materials.brass;
  finial.parent = root;

  const flagSegX = 12;
  const flagSegY = 5;
  const flagPositions: number[] = [];
  const flagIndices: number[] = [];
  const flagUvs: number[] = [];
  for (let iy = 0; iy <= flagSegY; iy++) {
    const v = iy / flagSegY;
    for (let ix = 0; ix <= flagSegX; ix++) {
      const u = ix / flagSegX;
      const taper = 1 - u * 0.25;
      const swallowCut = u > 0.72 && Math.abs(v - 0.5) < 0.22 ? (u - 0.72) * 2.2 : 0;
      const px = (u - swallowCut * 0.4) * 5.2;
      const py = (v - 0.5) * 2.8 * taper;
      flagPositions.push(px, py, 0);
      flagUvs.push(u, v);
    }
  }
  for (let iy = 0; iy < flagSegY; iy++) {
    for (let ix = 0; ix < flagSegX; ix++) {
      const a = iy * (flagSegX + 1) + ix;
      const b = a + 1;
      const c = a + (flagSegX + 1);
      const d = c + 1;
      flagIndices.push(a, c, b, b, c, d);
    }
  }
  const makeBhagwaFlag = (name: string, x: number, y: number, z: number, scale: number, rotY: number) => {
    const flagMeshLocal = new Mesh(name, scene);
    const positionsLocal = new Float32Array(flagPositions);
    flagMeshLocal.setVerticesData('position', positionsLocal, true);
    flagMeshLocal.setVerticesData('uv', flagUvs, false);
    flagMeshLocal.setIndices(flagIndices);
    flagMeshLocal.createNormals(false);
    flagMeshLocal.position.set(x, y, z);
    flagMeshLocal.scaling.setAll(scale);
    flagMeshLocal.rotation.y = rotY;
    flagMeshLocal.material = materials.bhagwaCloth;
    flagMeshLocal.parent = root;
    return flagMeshLocal;
  };

  const flagEntries: Array<{ mesh: Mesh; phase: number; speedMult: number }> = [];
  flagEntries.push({ mesh: makeBhagwaFlag('bhagwaZenda', -17.1, 10.6, -2.2, 1.0, 0.28), phase: 0, speedMult: 1.0 });

  // Twin waving Bhagwa Zenda saffron pennants crowning Maha Darwaza bastions
  for (const side of [-1, 1]) {
    const bx = side * 9.4;
    const bz = 27.6;
    const bPole = MeshBuilder.CreateCylinder(
      `gateFlagPole_${side}`,
      { diameterTop: 0.08, diameterBottom: 0.14, height: 6.2, tessellation: 8 },
      scene
    );
    bPole.position.set(bx, 14.5, bz);
    bPole.material = materials.teakWood;
    bPole.parent = root;
    bPole.freezeWorldMatrix();

    const bFinial = MeshBuilder.CreateSphere(`gateFlagFinial_${side}`, { diameter: 0.28, segments: 8 }, scene);
    bFinial.position.set(bx, 17.65, bz);
    bFinial.material = materials.brass;
    bFinial.parent = root;
    bFinial.freezeWorldMatrix();

    flagEntries.push({
      mesh: makeBhagwaFlag(`gateBhagwaZenda_${side}`, bx + 0.05, 16.45, bz, 0.72, 0.14),
      phase: side === -1 ? 1.4 : 2.9,
      speedMult: 1.12,
    });
  }

  // --- East Stone Water Cistern (Haud) ---
  const cisternOuter = MeshBuilder.CreateBox('cisternOuter', { width: 6.5, height: 0.76, depth: 6.0 }, scene);
  cisternOuter.position.set(17.75, 0.34, -7.5);
  cisternOuter.material = materials.basaltDark;
  cisternOuter.parent = root;
  cisternOuter.receiveShadows = true;
  cisternOuter.freezeWorldMatrix();

  const cisternWater = MeshBuilder.CreateGround('cisternWater', { width: 5.3, height: 4.8 }, scene);
  cisternWater.position.set(17.75, 0.76, -7.5);
  cisternWater.material = materials.water;
  cisternWater.parent = root;

  // --- Courtyard Stone Plinths & Burning Brass Braziers ---
  const flameMat = new StandardMaterial('flameMat', scene);
  flameMat.emissiveColor = new Color3(1.0, 0.62, 0.16);
  flameMat.diffuseColor = new Color3(1.0, 0.78, 0.24);
  flameMat.disableLighting = true;

  const brazierCoords = [
    { x: -12.3, z: 7.1, plinth: true },
    { x: 12.3, z: 7.1, plinth: true },
    { x: -5.2, z: 20.3, plinth: false },
    { x: 5.2, z: 20.3, plinth: false },
    { x: -4.8, z: -13.0, plinth: false },
    { x: 4.8, z: -13.0, plinth: false },
  ];
  brazierCoords.forEach((b, idx) => {
    const baseY = getTerrainHeight(b.x, b.z);
    if (b.plinth) {
      const p = MeshBuilder.CreateBox(`plinth_${idx}`, { width: 1.8, height: 1.25, depth: 1.8 }, scene);
      p.position.set(b.x, baseY + 0.62, b.z);
      p.material = materials.basaltDark;
      p.parent = root;
      registerCaster(p);
      p.freezeWorldMatrix();
    }
    const standY = b.plinth ? baseY + 1.25 : baseY;
    const bowl = MeshBuilder.CreateCylinder(
      `brazierBowl_${idx}`,
      { diameterTop: 0.96, diameterBottom: 0.48, height: 0.55, tessellation: 12 },
      scene
    );
    bowl.position.set(b.x, standY + 0.72, b.z);
    bowl.material = materials.brass;
    bowl.parent = root;

    const stem = MeshBuilder.CreateCylinder(
      `brazierStem_${idx}`,
      { diameter: 0.22, height: 0.52, tessellation: 8 },
      scene
    );
    stem.position.set(b.x, standY + 0.26, b.z);
    stem.material = materials.iron;
    stem.parent = root;

    const flame = MeshBuilder.CreateCylinder(
      `brazierFlame_${idx}`,
      { diameterTop: 0.04, diameterBottom: 0.48, height: 0.82, tessellation: 8 },
      scene
    );
    flame.position.set(b.x, standY + 1.25, b.z);
    flame.material = flameMat;
    flame.parent = root;
    flames.push({ mesh: flame, baseScale: 1.0, phase: idx * 1.4 });

    if (idx < 4) {
      const pl = new PointLight(`brazierLight_${idx}`, new Vector3(b.x, standY + 1.9, b.z), scene);
      pl.diffuse = new Color3(1.0, 0.6, 0.22);
      pl.intensity = 2.05;
      pl.range = 15.0;
      animatedLights.push({ light: pl, base: 2.05, phase: idx * 2.1 });
    }
  });

  // --- Composite Sahyadri Trees ---
  const createTree = (x: number, z: number, scale: number, seed: number) => {
    const node = new TransformNode(`tree_${seed}`, scene);
    const y = getTerrainHeight(x, z);
    node.position.set(x, y, z);
    node.scaling.setAll(scale);
    node.parent = root;

    const trunk = MeshBuilder.CreateCylinder(
      `trunk_${seed}`,
      { diameterTop: 0.32, diameterBottom: 0.62, height: 3.8, tessellation: 8 },
      scene
    );
    trunk.position.y = 1.85;
    trunk.rotation.z = ((seed % 3) - 1) * 0.08;
    trunk.material = materials.bark;
    trunk.parent = node;

    const crownOffsets = [
      [0, 4.1, 0, 2.7, 1.5],
      [1.1, 3.6, 0.7, 1.9, 1.2],
      [-1.0, 3.7, -0.5, 2.0, 1.25],
      [0.2, 4.7, -0.4, 1.7, 1.05],
    ];
    crownOffsets.forEach(([ox, oy, oz, rad, h], ci) => {
      const puff = MeshBuilder.CreateSphere(`canopy_${seed}_${ci}`, { diameter: rad * 2, segments: 8 }, scene);
      puff.position.set(ox, oy, oz);
      puff.scaling.set(1.05, h / rad, 1.0);
      puff.material = materials.foliage;
      puff.parent = node;
    });
    swayingTrees.push({ node, phase: seed * 1.1 });
  };

  const treeCoords = [
    [-21, 14, 1.15],
    [21.5, 16, 1.08],
    [-21, -15, 0.95],
    [21.5, 6, 0.9],
    [-38, 12, 1.5],
    [39, -6, 1.45],
    [-35, -24, 1.65],
    [36, 29, 1.55],
    [-12, 39, 1.35],
    [13, 41, 1.4],
  ];
  treeCoords.forEach(([tx, tz, sc], idx) => createTree(tx, tz, sc, idx));

  // --- Wind-Swaying Tapered Sahyadri Grass Tufts along Courtyard Walls & Curbs ---
  const grassPositions = [
    [-14.5, 16.5], [-16.2, 11.4], [-18.5, 4.2], [-15.8, -9.2],
    [14.2, 17.8], [16.5, 10.6], [18.1, 2.8], [13.9, -11.5],
    [-3.75, 14.5], [3.75, 14.8], [-3.75, 2.5], [3.75, 1.2],
    [-3.75, -5.8], [3.75, -4.6], [-10.5, 19.6], [10.4, 19.2],
    [-20.8, 19.2], [20.4, 18.8], [-22.4, -4.5], [22.2, -14.2],
  ];
  grassPositions.forEach(([gx, gz], idx) => {
    const tuft = new TransformNode(`grassTuft_${idx}`, scene);
    tuft.position.set(gx, getTerrainHeight(gx, gz) + 0.01, gz);
    tuft.parent = root;
    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + idx * 0.4;
      const blade = MeshBuilder.CreateCylinder(
        `grassBlade_${idx}_${b}`,
        { diameterTop: 0.01, diameterBottom: 0.075, height: 0.28 + (b % 3) * 0.08, tessellation: 4 },
        scene
      );
      blade.position.set(Math.cos(ang) * 0.08, 0.14, Math.sin(ang) * 0.08);
      blade.rotation.z = Math.cos(ang) * 0.34;
      blade.rotation.x = Math.sin(ang) * 0.34;
      blade.material = materials.grass;
      blade.isPickable = false;
      blade.parent = tuft;
    }
    grassTufts.push({ node: tuft, phase: idx * 0.72 });
  });

  // Decorative basalt boulders around perimeter plateau rim
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + 0.14;
    const dist = 36 + (i % 3) * 11;
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;
    const ry = getTerrainHeight(rx, rz);
    const rock = MeshBuilder.CreatePolyhedron(`rock_${i}`, { type: 1, size: 2.2 + (i % 4) * 0.9 }, scene);
    rock.position.set(rx, ry + 0.6, rz);
    rock.scaling.set(1.3, 0.68 + (i % 2) * 0.25, 1.1);
    rock.rotation.y = i * 0.9;
    rock.material = materials.basaltDark;
    rock.parent = root;
    rock.freezeWorldMatrix();
  }

  // --- Circling Sahyadri Eagles ---
  const birdMat = new StandardMaterial('birdMat', scene);
  birdMat.diffuseColor = new Color3(0.14, 0.12, 0.11);
  birdMat.specularColor = new Color3(0.1, 0.1, 0.1);
  for (let i = 0; i < 6; i++) {
    const bNode = new TransformNode(`bird_${i}`, scene);
    bNode.parent = root;
    const body = MeshBuilder.CreateBox(`birdBody_${i}`, { width: 0.18, height: 0.12, depth: 0.55 }, scene);
    body.material = birdMat;
    body.parent = bNode;
    const leftWing = MeshBuilder.CreateBox(`birdWingL_${i}`, { width: 0.72, height: 0.04, depth: 0.24 }, scene);
    leftWing.position.set(-0.38, 0.04, 0);
    leftWing.material = birdMat;
    leftWing.parent = bNode;
    const rightWing = MeshBuilder.CreateBox(`birdWingR_${i}`, { width: 0.72, height: 0.04, depth: 0.24 }, scene);
    rightWing.position.set(0.38, 0.04, 0);
    rightWing.material = birdMat;
    rightWing.parent = bNode;
    birds.push({
      node: bNode,
      leftWing,
      rightWing,
      radius: 18 + (i % 3) * 9,
      speed: 0.26 + (i % 2) * 0.12,
      altitude: 16 + (i % 4) * 3.5,
      phase: i * 1.15,
      centerX: i % 2 === 0 ? -4 : 5,
      centerZ: 8,
    });
  }

  const update = (timeSec: number, _dt: number, wind?: WindVector) => {
    const wx = wind?.x ?? 0.62;
    const wz = wind?.z ?? -0.3;
    const ws = wind?.strength ?? 0.58;
    const amp = 0.72 + ws * 0.65;

    // Wind-coupled Bhagwa Zenda cloth wave across main dais & Maha Darwaza twin bastions
    for (let fIdx = 0; fIdx < flagEntries.length; fIdx++) {
      const entry = flagEntries[fIdx];
      const pos = entry.mesh.getVerticesData('position');
      if (!pos) continue;
      for (let iy = 0; iy <= flagSegY; iy++) {
        for (let ix = 0; ix <= flagSegX; ix++) {
          const idx = (iy * (flagSegX + 1) + ix) * 3;
          const u = ix / flagSegX;
          const wave =
            Math.sin(u * 5.2 - timeSec * (4.0 + ws * 2.2) * entry.speedMult + entry.phase) * 0.34 * amp * u +
            Math.sin(u * 9.0 - timeSec * (6.2 + ws * 2.8) * entry.speedMult + iy * 0.4 + entry.phase) * 0.09 * amp * u;
          pos[idx + 2] = wave;
          pos[idx] = flagPositions[ix * 3] - Math.abs(wave) * 0.14;
        }
      }
      entry.mesh.updateVerticesData('position', pos);
    }

    // Drift distant clouds gently with the wind
    for (let i = 0; i < clouds.length; i++) {
      clouds[i].position.x += wx * ws * 0.008;
      if (clouds[i].position.x > 145) clouds[i].position.x = -145;
    }

    // Subtle shimmer in volumetric god rays
    for (let i = 0; i < godRays.length; i++) {
      godRays[i].rotation.z = -0.44 + Math.sin(timeSec * 0.35 + i) * 0.015;
    }

    // Flicker courtyard braziers with wind lean
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i];
      const pulse =
        0.88 +
        Math.sin(timeSec * 11.0 + f.phase) * 0.14 +
        Math.cos(timeSec * 17.3 + f.phase) * 0.08;
      f.mesh.scaling.set(0.95 + (pulse - 1) * 0.3, f.baseScale * pulse, 0.95 + (pulse - 1) * 0.3);
      f.mesh.rotation.z = -wx * ws * 0.18 + Math.sin(timeSec * 8 + f.phase) * 0.06;
      f.mesh.rotation.x = wz * ws * 0.14;
    }
    for (let i = 0; i < animatedLights.length; i++) {
      const l = animatedLights[i];
      l.light.intensity =
        l.base +
        Math.sin(timeSec * 9.5 + l.phase) * 0.3 +
        Math.cos(timeSec * 14.2 + l.phase) * 0.18;
    }

    // Wind-coupled Sahyadri tree canopy sway
    for (let i = 0; i < swayingTrees.length; i++) {
      const t = swayingTrees[i];
      t.node.rotation.z = -wx * ws * 0.016 + Math.sin(timeSec * (1.1 + ws * 0.5) + t.phase) * 0.018 * amp;
      t.node.rotation.x = wz * ws * 0.012 + Math.cos(timeSec * 0.85 + t.phase) * 0.012 * amp;
    }

    // Wind-coupled grass blade sway across courtyard walls & curbs
    for (let i = 0; i < grassTufts.length; i++) {
      const g = grassTufts[i];
      g.node.rotation.z = -wx * ws * 0.12 + Math.sin(timeSec * (2.6 + ws * 1.4) + g.phase) * 0.11 * amp;
      g.node.rotation.x = wz * ws * 0.09 + Math.cos(timeSec * 2.1 + g.phase) * 0.07 * amp;
    }

    // Subtle cistern water shimmer
    cisternWater.position.y = 0.75 + Math.sin(timeSec * 1.8) * 0.012;

    // Circling birds
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const a = timeSec * b.speed + b.phase;
      const bx = b.centerX + Math.cos(a) * b.radius;
      const bz = b.centerZ + Math.sin(a) * b.radius;
      b.node.position.set(bx, b.altitude + Math.sin(timeSec * 0.7 + b.phase) * 1.1, bz);
      b.node.rotation.y = -a + Math.PI * 0.5;
      const flap = Math.sin(timeSec * 5.2 + b.phase * 2.0) * 0.35;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }
  };

  const setShadowsEnabled = (enabled: boolean) => {
    for (const m of shadowCasters) {
      m.receiveShadows = enabled;
    }
  };

  return {
    root,
    setAtmosphere: paintSky,
    update,
    setShadowsEnabled,
    dispose: () => {
      for (const l of animatedLights) {
        l.light.dispose();
      }
      skyTex.dispose();
      skyMat.dispose();
      sunMat.dispose();
      cloudMat.dispose();
      godRayMat.dispose();
      flameMat.dispose();
      birdMat.dispose();
      mistMat.dispose();
      root.dispose();
    },
  };
}

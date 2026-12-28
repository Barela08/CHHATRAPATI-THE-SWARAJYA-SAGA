import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  type Scene,
} from '@babylonjs/core';
import type { EnemyArchetype } from '../types/game';
import type { WorldMaterials } from './textures';

export interface CharacterRig {
  root: TransformNode;
  bodyPivot: TransformNode;
  head: TransformNode;
  rightArmPivot: TransformNode;
  leftArmPivot: TransformNode;
  rightLegPivot: TransformNode;
  leftLegPivot: TransformNode;
  weaponPivot: TransformNode;
  shieldPivot: TransformNode | null;
  shadowDisc: Mesh;
  flashMaterials: StandardMaterial[];
  baseEmissives: Color3[];
  hpBarBg?: Mesh;
  hpBarFill?: Mesh;
  telegraphRing?: Mesh;
  dispose: () => void;
}

function makeMat(scene: Scene, name: string, color: Color3, spec = 0.14, specPow = 18): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color;
  m.specularColor = new Color3(spec, spec, spec);
  m.specularPower = specPow;
  return m;
}

function makeContactShadowDisc(scene: Scene, name: string, radius: number): Mesh {
  const disc = MeshBuilder.CreateDisc(name, { radius, tessellation: 16 }, scene);
  disc.rotation.x = Math.PI * 0.5;
  disc.position.y = 0.04;
  const tex = new DynamicTexture(`${name}_tex`, { width: 64, height: 64 }, scene, false);
  const ctx = tex.getContext();
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.48)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.2)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  tex.update();
  const mat = new StandardMaterial(`${name}_mat`, scene);
  mat.diffuseTexture = tex;
  mat.opacityTexture = tex;
  mat.emissiveColor = new Color3(0, 0, 0);
  mat.disableLighting = true;
  mat.alpha = 0.72;
  disc.material = mat;
  return disc;
}

function createCurvedTalwar(scene: Scene, parent: TransformNode, materials: WorldMaterials, prefix: string): TransformNode {
  const weaponPivot = new TransformNode(`${prefix}_weaponPivot`, scene);
  weaponPivot.position.set(0, -0.52, 0.12);
  weaponPivot.parent = parent;

  // Hilt wrapped in leather/brass
  const hilt = MeshBuilder.CreateCylinder(`${prefix}_hilt`, { diameter: 0.06, height: 0.24, tessellation: 8 }, scene);
  hilt.rotation.x = Math.PI * 0.5;
  hilt.material = materials.brass;
  hilt.parent = weaponPivot;

  // Classic Maratha D-guard / disc pommel
  const pommel = MeshBuilder.CreateCylinder(`${prefix}_pommel`, { diameter: 0.13, height: 0.04, tessellation: 10 }, scene);
  pommel.position.set(0, 0, -0.14);
  pommel.rotation.x = Math.PI * 0.5;
  pommel.material = materials.brass;
  pommel.parent = weaponPivot;

  // Curved steel blade built from 2 angled segments for unmistakable talwar curve
  const blade1 = MeshBuilder.CreateBox(`${prefix}_blade1`, { width: 0.032, height: 0.11, depth: 0.62 }, scene);
  blade1.position.set(0, 0.01, 0.41);
  blade1.material = materials.steelBlade;
  blade1.parent = weaponPivot;

  const blade2 = MeshBuilder.CreateBox(`${prefix}_blade2`, { width: 0.026, height: 0.09, depth: 0.46 }, scene);
  blade2.position.set(0, 0.08, 0.88);
  blade2.rotation.x = -0.26;
  blade2.material = materials.steelBlade;
  blade2.parent = weaponPivot;

  return weaponPivot;
}

function createSpear(scene: Scene, parent: TransformNode, materials: WorldMaterials, prefix: string): TransformNode {
  const weaponPivot = new TransformNode(`${prefix}_spearPivot`, scene);
  weaponPivot.position.set(0, -0.45, 0.08);
  weaponPivot.parent = parent;

  const shaft = MeshBuilder.CreateCylinder(`${prefix}_shaft`, { diameter: 0.055, height: 2.55, tessellation: 8 }, scene);
  shaft.rotation.x = Math.PI * 0.5;
  shaft.position.z = 0.55;
  shaft.material = materials.teakWood;
  shaft.parent = weaponPivot;

  const spearHead = MeshBuilder.CreateCylinder(
    `${prefix}_head`,
    { diameterTop: 0.01, diameterBottom: 0.14, height: 0.44, tessellation: 6 },
    scene
  );
  spearHead.rotation.x = Math.PI * 0.5;
  spearHead.position.z = 1.98;
  spearHead.material = materials.steelBlade;
  spearHead.parent = weaponPivot;

  return weaponPivot;
}

function createDhalShield(
  scene: Scene,
  parent: TransformNode,
  materials: WorldMaterials,
  prefix: string,
  tint: Color3,
  radius: number
): TransformNode {
  const shieldPivot = new TransformNode(`${prefix}_shieldPivot`, scene);
  shieldPivot.position.set(-0.18, -0.34, 0.16);
  shieldPivot.parent = parent;

  const discMat = makeMat(scene, `${prefix}_shieldMat`, tint, 0.25, 24);
  const face = MeshBuilder.CreateCylinder(
    `${prefix}_shieldFace`,
    { diameter: radius * 2, height: 0.08, tessellation: 14 },
    scene
  );
  face.rotation.z = Math.PI * 0.5;
  face.material = discMat;
  face.parent = shieldPivot;

  const rim = MeshBuilder.CreateTorus(
    `${prefix}_shieldRim`,
    { diameter: radius * 2 - 0.02, thickness: 0.06, tessellation: 14 },
    scene
  );
  rim.rotation.z = Math.PI * 0.5;
  rim.material = materials.brass;
  rim.parent = shieldPivot;

  // Four classic brass bosses
  for (const [by, bz] of [[0.14, 0.14], [0.14, -0.14], [-0.14, 0.14], [-0.14, -0.14]]) {
    const boss = MeshBuilder.CreateSphere(`${prefix}_boss`, { diameter: 0.085, segments: 6 }, scene);
    boss.position.set(-0.055, by, bz);
    boss.material = materials.brass;
    boss.parent = shieldPivot;
  }

  return shieldPivot;
}

/**
 * Shared composite humanoid builder with historically inspired Maratha attire.
 */
function buildHumanoid(
  scene: Scene,
  materials: WorldMaterials,
  opts: {
    name: string;
    tunicColor: Color3;
    dhotiColor: Color3;
    turbanColor: Color3;
    sashColor: Color3;
    skinColor: Color3;
    scale: number;
    weapon: 'talwar' | 'spear' | 'ceremonial';
    shieldRadius?: number;
    shieldColor?: Color3;
    isRoyal?: boolean;
    showHudBars?: boolean;
  }
): CharacterRig {
  const root = new TransformNode(opts.name, scene);
  const bodyPivot = new TransformNode(`${opts.name}_body`, scene);
  bodyPivot.parent = root;
  bodyPivot.scaling.setAll(opts.scale);

  const tunicMat = makeMat(scene, `${opts.name}_tunic`, opts.tunicColor, 0.12, 12);
  const dhotiMat = makeMat(scene, `${opts.name}_dhoti`, opts.dhotiColor, 0.08, 10);
  const turbanMat = makeMat(scene, `${opts.name}_turban`, opts.turbanColor, 0.15, 14);
  const sashMat = makeMat(scene, `${opts.name}_sash`, opts.sashColor, 0.18, 16);
  const skinMat = makeMat(scene, `${opts.name}_skin`, opts.skinColor, 0.16, 18);
  const bootMat = makeMat(scene, `${opts.name}_boot`, new Color3(0.2, 0.13, 0.09), 0.15, 14);

  const flashMaterials = [tunicMat, dhotiMat, turbanMat, sashMat, skinMat];
  const baseEmissives = flashMaterials.map((m) => m.emissiveColor.clone());

  // Legs
  const buildLeg = (side: number, tag: string) => {
    const legPivot = new TransformNode(`${opts.name}_leg_${tag}`, scene);
    legPivot.position.set(side * 0.17, 0.88, 0);
    legPivot.parent = bodyPivot;

    const thigh = MeshBuilder.CreateCylinder(
      `${opts.name}_thigh_${tag}`,
      { diameterTop: 0.24, diameterBottom: 0.18, height: 0.48, tessellation: 8 },
      scene
    );
    thigh.position.y = -0.22;
    thigh.material = dhotiMat;
    thigh.parent = legPivot;

    const shin = MeshBuilder.CreateCylinder(
      `${opts.name}_shin_${tag}`,
      { diameterTop: 0.16, diameterBottom: 0.13, height: 0.42, tessellation: 8 },
      scene
    );
    shin.position.y = -0.62;
    shin.material = bootMat;
    shin.parent = legPivot;

    const foot = MeshBuilder.CreateBox(`${opts.name}_foot_${tag}`, { width: 0.16, height: 0.1, depth: 0.28 }, scene);
    foot.position.set(0, -0.83, 0.06);
    foot.material = bootMat;
    foot.parent = legPivot;
    return legPivot;
  };
  const leftLegPivot = buildLeg(-1, 'L');
  const rightLegPivot = buildLeg(1, 'R');

  // Angarkha lower skirt flaring over hips
  const skirt = MeshBuilder.CreateCylinder(
    `${opts.name}_skirt`,
    { diameterTop: 0.56, diameterBottom: 0.72, height: 0.46, tessellation: 10 },
    scene
  );
  skirt.position.y = 0.84;
  skirt.material = tunicMat;
  skirt.parent = bodyPivot;

  // Kamarbandh waist sash
  const kamar = MeshBuilder.CreateCylinder(
    `${opts.name}_kamar`,
    { diameter: 0.58, height: 0.16, tessellation: 10 },
    scene
  );
  kamar.position.y = 1.02;
  kamar.material = sashMat;
  kamar.parent = bodyPivot;

  // Chest / Torso
  const torso = MeshBuilder.CreateBox(`${opts.name}_torso`, { width: 0.58, height: 0.56, depth: 0.34 }, scene);
  torso.position.y = 1.32;
  torso.material = tunicMat;
  torso.parent = bodyPivot;

  // Diagonal shoulder shawl / leather strap across chest
  const strap = MeshBuilder.CreateBox(`${opts.name}_strap`, { width: 0.14, height: 0.66, depth: 0.37 }, scene);
  strap.position.set(0, 1.33, 0);
  strap.rotation.z = opts.isRoyal ? 0.58 : -0.58;
  strap.material = opts.isRoyal ? sashMat : materials.teakWood;
  strap.parent = bodyPivot;

  // Royal golden chest collar ornament for Shivaji Maharaj AI
  if (opts.isRoyal) {
    const collar = MeshBuilder.CreateTorus(
      `${opts.name}_collar`,
      { diameter: 0.34, thickness: 0.055, tessellation: 12 },
      scene
    );
    collar.position.set(0, 1.56, 0.02);
    collar.rotation.x = Math.PI * 0.45;
    collar.material = materials.brass;
    collar.parent = bodyPivot;

    // Back royal flowing shawl drape
    const cape = MeshBuilder.CreateBox(`${opts.name}_cape`, { width: 0.48, height: 0.92, depth: 0.06 }, scene);
    cape.position.set(0, 1.15, -0.22);
    cape.rotation.x = 0.08;
    cape.material = sashMat;
    cape.parent = bodyPivot;
  }

  // Head & Maratha Pagdi / Turban
  const head = new TransformNode(`${opts.name}_headPivot`, scene);
  head.position.set(0, 1.66, 0);
  head.parent = bodyPivot;

  const skull = MeshBuilder.CreateSphere(`${opts.name}_skull`, { diameter: 0.34, segments: 10 }, scene);
  skull.position.y = 0.16;
  skull.scaling.set(0.95, 1.06, 0.98);
  skull.material = skinMat;
  skull.parent = head;

  // Respectful beard silhouette
  const beard = MeshBuilder.CreateSphere(`${opts.name}_beard`, { diameter: 0.24, segments: 8 }, scene);
  beard.position.set(0, 0.06, 0.11);
  beard.scaling.set(1.0, 0.85, 0.72);
  beard.material = bootMat;
  beard.parent = head;

  // Pagdi turban crown
  const pagdi = MeshBuilder.CreateTorus(
    `${opts.name}_pagdi`,
    { diameter: opts.isRoyal ? 0.4 : 0.38, thickness: opts.isRoyal ? 0.18 : 0.16, tessellation: 14 },
    scene
  );
  pagdi.position.set(0, 0.31, -0.01);
  pagdi.rotation.x = Math.PI * 0.47;
  pagdi.material = turbanMat;
  pagdi.parent = head;

  const pagdiTop = MeshBuilder.CreateSphere(
    `${opts.name}_pagdiTop`,
    { diameter: opts.isRoyal ? 0.36 : 0.33, segments: 10 },
    scene
  );
  pagdiTop.position.set(0, 0.35, -0.02);
  pagdiTop.scaling.set(1.05, 0.72, 1.12);
  pagdiTop.material = turbanMat;
  pagdiTop.parent = head;

  if (opts.isRoyal) {
    // Dignified golden crest ornament (Jiretop / Kalgi)
    const crest = MeshBuilder.CreateCylinder(
      `${opts.name}_crest`,
      { diameterTop: 0.02, diameterBottom: 0.11, height: 0.28, tessellation: 6 },
      scene
    );
    crest.position.set(0, 0.56, 0.14);
    crest.rotation.x = 0.28;
    crest.material = materials.brass;
    crest.parent = head;
  } else {
    // Mavla trailing turban cloth knot at back
    const tail = MeshBuilder.CreateBox(`${opts.name}_turbanTail`, { width: 0.14, height: 0.26, depth: 0.05 }, scene);
    tail.position.set(0, 0.2, -0.22);
    tail.rotation.x = -0.25;
    tail.material = turbanMat;
    tail.parent = head;
  }

  // Arms
  const buildArm = (side: number, tag: string) => {
    const armPivot = new TransformNode(`${opts.name}_arm_${tag}`, scene);
    armPivot.position.set(side * 0.38, 1.54, 0);
    armPivot.parent = bodyPivot;

    const shoulder = MeshBuilder.CreateSphere(`${opts.name}_shldr_${tag}`, { diameter: 0.22, segments: 8 }, scene);
    shoulder.material = tunicMat;
    shoulder.parent = armPivot;

    const sleeve = MeshBuilder.CreateCylinder(
      `${opts.name}_sleeve_${tag}`,
      { diameterTop: 0.17, diameterBottom: 0.13, height: 0.5, tessellation: 8 },
      scene
    );
    sleeve.position.y = -0.26;
    sleeve.material = tunicMat;
    sleeve.parent = armPivot;

    const hand = MeshBuilder.CreateSphere(`${opts.name}_hand_${tag}`, { diameter: 0.14, segments: 8 }, scene);
    hand.position.y = -0.54;
    hand.material = skinMat;
    hand.parent = armPivot;

    return armPivot;
  };
  const leftArmPivot = buildArm(-1, 'L');
  const rightArmPivot = buildArm(1, 'R');

  const weaponPivot =
    opts.weapon === 'spear'
      ? createSpear(scene, rightArmPivot, materials, opts.name)
      : createCurvedTalwar(scene, rightArmPivot, materials, opts.name);

  if (opts.weapon === 'ceremonial') {
    weaponPivot.position.set(-0.26, -0.45, 0.02);
    weaponPivot.rotation.set(0.35, -0.45, 0);
  }

  const shieldPivot =
    opts.shieldRadius && opts.shieldColor
      ? createDhalShield(scene, leftArmPivot, materials, opts.name, opts.shieldColor, opts.shieldRadius)
      : null;

  const shadowDisc = makeContactShadowDisc(scene, `${opts.name}_shadow`, 0.72 * opts.scale);
  shadowDisc.parent = root;

  let hpBarBg: Mesh | undefined;
  let hpBarFill: Mesh | undefined;
  let telegraphRing: Mesh | undefined;

  if (opts.showHudBars) {
    hpBarBg = MeshBuilder.CreatePlane(`${opts.name}_hpBg`, { width: 1.05, height: 0.12 }, scene);
    hpBarBg.position.set(0, 2.52 * opts.scale, 0);
    hpBarBg.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const bgMat = new StandardMaterial(`${opts.name}_hpBgMat`, scene);
    bgMat.emissiveColor = new Color3(0.08, 0.07, 0.06);
    bgMat.disableLighting = true;
    hpBarBg.material = bgMat;
    hpBarBg.parent = root;
    hpBarBg.setEnabled(false);

    hpBarFill = MeshBuilder.CreatePlane(`${opts.name}_hpFill`, { width: 0.99, height: 0.075 }, scene);
    hpBarFill.position.set(0, 0, -0.01);
    const fillMat = new StandardMaterial(`${opts.name}_hpFillMat`, scene);
    fillMat.emissiveColor = new Color3(0.86, 0.24, 0.16);
    fillMat.disableLighting = true;
    hpBarFill.material = fillMat;
    hpBarFill.parent = hpBarBg;

    // Ground windup telegraph ring shown cleanly before enemy strike
    telegraphRing = MeshBuilder.CreateTorus(
      `${opts.name}_telegraph`,
      { diameter: 1.9, thickness: 0.09, tessellation: 20 },
      scene
    );
    telegraphRing.position.y = 0.09;
    const tMat = new StandardMaterial(`${opts.name}_telegraphMat`, scene);
    tMat.emissiveColor = new Color3(1.0, 0.35, 0.12);
    tMat.disableLighting = true;
    tMat.alpha = 0.85;
    telegraphRing.material = tMat;
    telegraphRing.parent = root;
    telegraphRing.isVisible = false;
  }

  return {
    root,
    bodyPivot,
    head,
    rightArmPivot,
    leftArmPivot,
    rightLegPivot,
    leftLegPivot,
    weaponPivot,
    shieldPivot,
    shadowDisc,
    flashMaterials,
    baseEmissives,
    hpBarBg,
    hpBarFill,
    telegraphRing,
    dispose: () => {
      for (const m of flashMaterials) m.dispose();
      bootMat.dispose();
      root.dispose();
    },
  };
}

export function createMavlaPlayerRig(scene: Scene, materials: WorldMaterials): CharacterRig {
  return buildHumanoid(scene, materials, {
    name: 'mavlaPlayer',
    tunicColor: new Color3(0.58, 0.52, 0.4), // weathered warm khadi Maratha angarkha
    dhotiColor: new Color3(0.84, 0.79, 0.69), // natural ivory cotton
    turbanColor: new Color3(0.84, 0.36, 0.1), // bold saffron-terracotta Mavla pagdi
    sashColor: new Color3(0.79, 0.31, 0.09), // Bhagwa kamarbandh sash
    skinColor: new Color3(0.62, 0.42, 0.28),
    scale: 1.0,
    weapon: 'talwar',
    shieldRadius: 0.38,
    shieldColor: new Color3(0.24, 0.17, 0.12),
    isRoyal: false,
  });
}

export function createShivajiAiRig(scene: Scene, materials: WorldMaterials): CharacterRig {
  return buildHumanoid(scene, materials, {
    name: 'shivajiCommanderAi',
    tunicColor: new Color3(0.92, 0.88, 0.79), // dignified ivory silk angarkha
    dhotiColor: new Color3(0.88, 0.83, 0.73),
    turbanColor: new Color3(0.82, 0.26, 0.08), // royal crimson-saffron pagdi
    sashColor: new Color3(0.88, 0.48, 0.1), // royal gold-saffron uparne shawl
    skinColor: new Color3(0.66, 0.46, 0.31),
    scale: 1.06,
    weapon: 'ceremonial',
    isRoyal: true,
  });
}

export function createEnemyRig(
  scene: Scene,
  materials: WorldMaterials,
  archetype: EnemyArchetype,
  index: number
): CharacterRig {
  if (archetype === 'shieldbearer') {
    return buildHumanoid(scene, materials, {
      name: `enemy_shield_${index}`,
      tunicColor: new Color3(0.18, 0.21, 0.28), // heavy indigo-steel brigandine
      dhotiColor: new Color3(0.28, 0.26, 0.24),
      turbanColor: new Color3(0.26, 0.24, 0.22),
      sashColor: new Color3(0.45, 0.14, 0.14),
      skinColor: new Color3(0.58, 0.4, 0.27),
      scale: 1.09,
      weapon: 'talwar',
      shieldRadius: 0.49,
      shieldColor: new Color3(0.22, 0.25, 0.3),
      showHudBars: true,
    });
  }

  if (archetype === 'spearman') {
    return buildHumanoid(scene, materials, {
      name: `enemy_spear_${index}`,
      tunicColor: new Color3(0.41, 0.29, 0.16), // dusty ochre flanker coat
      dhotiColor: new Color3(0.32, 0.29, 0.25),
      turbanColor: new Color3(0.22, 0.28, 0.26),
      sashColor: new Color3(0.56, 0.18, 0.12),
      skinColor: new Color3(0.6, 0.41, 0.27),
      scale: 1.02,
      weapon: 'spear',
      showHudBars: true,
    });
  }

  // Swordsman chaser
  return buildHumanoid(scene, materials, {
    name: `enemy_sword_${index}`,
    tunicColor: new Color3(0.34, 0.16, 0.14), // deep crimson-charcoal garrison tunic
    dhotiColor: new Color3(0.26, 0.23, 0.21),
    turbanColor: new Color3(0.2, 0.19, 0.18),
    sashColor: new Color3(0.52, 0.2, 0.15),
    skinColor: new Color3(0.58, 0.39, 0.26),
    scale: 0.99,
    weapon: 'talwar',
    showHudBars: true,
  });
}

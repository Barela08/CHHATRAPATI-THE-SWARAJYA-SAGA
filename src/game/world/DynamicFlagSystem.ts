import {
  Color3,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  type Mesh,
  type Scene,
} from '@babylonjs/core';

/**
 * Dynamic 3D Cloth Flag (Dhwaj) & Faction Banner System
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Binds every bastion (burj), main gate (Maha Darwaza), and village square (chauk)
 * to a live `controller_faction` record so verified human Mavla captures swap
 * the waving 3D cloth standard to the saffron Bhagwa Dhwaj in real time.
 */

export type FactionId =
  | 'swarajya'
  | 'mughal'
  | 'adilshahi'
  | 'qutb_shahi'
  | 'siddis'
  | 'portuguese'
  | 'english';

export interface FactionFlagStyle {
  id: FactionId;
  label: string;
  bannerName: string;
  primaryHex: string;
  trimHex: string;
  emblem: 'swallowtail_bhagwa' | 'crescent_alam' | 'bijapur_star' | 'golconda_sun' | 'janjira_crest' | 'coastal_cross';
  /** Normalized RGB 0..1 for Babylon.js PBR / StandardMaterial */
  rgb: [number, number, number];
  trimRgb: [number, number, number];
}

const FACTION_FLAG_STYLES: Record<FactionId, FactionFlagStyle> = {
  swarajya: {
    id: 'swarajya',
    label: 'Swarajya',
    bannerName: 'Bhagwa Dhwaj',
    primaryHex: '#e67e22',
    trimHex: '#f7c85c',
    emblem: 'swallowtail_bhagwa',
    rgb: [0.9, 0.49, 0.13],
    trimRgb: [0.97, 0.78, 0.36],
  },
  mughal: {
    id: 'mughal',
    label: 'Mughal',
    bannerName: 'Imperial Alam',
    primaryHex: '#2e7d32',
    trimHex: '#d4af37',
    emblem: 'crescent_alam',
    rgb: [0.18, 0.49, 0.2],
    trimRgb: [0.83, 0.69, 0.22],
  },
  adilshahi: {
    id: 'adilshahi',
    label: 'Adilshahi',
    bannerName: 'Bijapur Standard',
    primaryHex: '#b71c1c',
    trimHex: '#e5b84b',
    emblem: 'bijapur_star',
    rgb: [0.72, 0.11, 0.11],
    trimRgb: [0.9, 0.72, 0.29],
  },
  qutb_shahi: {
    id: 'qutb_shahi',
    label: 'Qutb Shahi',
    bannerName: 'Golconda Banner',
    primaryHex: '#c79a26',
    trimHex: '#f4e095',
    emblem: 'golconda_sun',
    rgb: [0.78, 0.6, 0.15],
    trimRgb: [0.96, 0.88, 0.58],
  },
  siddis: {
    id: 'siddis',
    label: 'Siddis',
    bannerName: 'Janjira Coastal Standard',
    primaryHex: '#2b2b30',
    trimHex: '#b8392e',
    emblem: 'janjira_crest',
    rgb: [0.17, 0.17, 0.19],
    trimRgb: [0.72, 0.22, 0.18],
  },
  portuguese: {
    id: 'portuguese',
    label: 'Portuguese',
    bannerName: 'Estado Standard',
    primaryHex: '#1b4f72',
    trimHex: '#d9534f',
    emblem: 'coastal_cross',
    rgb: [0.11, 0.31, 0.45],
    trimRgb: [0.85, 0.33, 0.31],
  },
  english: {
    id: 'english',
    label: 'English',
    bannerName: 'Company Flag',
    primaryHex: '#4a5568',
    trimHex: '#cbd5e0',
    emblem: 'coastal_cross',
    rgb: [0.29, 0.33, 0.41],
    trimRgb: [0.8, 0.84, 0.88],
  },
};

export function normalizeFactionId(raw: unknown): FactionId {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  if (s === 'swarajya' || s === 'maratha') return 'swarajya';
  if (s === 'mughal') return 'mughal';
  if (s === 'adilshahi') return 'adilshahi';
  if (s === 'qutb_shahi' || s === 'qutbshahi' || s === 'golconda') return 'qutb_shahi';
  if (s === 'siddis' || s === 'siddi') return 'siddis';
  if (s === 'portuguese') return 'portuguese';
  if (s === 'english') return 'english';
  return 'swarajya';
}

export function getFactionFlagStyle(faction: string | FactionId): FactionFlagStyle {
  return FACTION_FLAG_STYLES[normalizeFactionId(faction)];
}

/**
 * Pure wind-driven cloth wave displacement used by both vertex animators and tests.
 * Pins u=0 directly to the flagpole so fabric never detaches from the mast.
 */
export function computeFlagVertexDisplacement(
  uAlongCloth: number,
  vHeight: number,
  timeSec: number,
  windStrength = 1.0
): { dz: number; dy: number } {
  const pinMask = Math.max(0, Math.min(1, uAlongCloth));
  const wave = Math.sin(pinMask * 5.2 - timeSec * 4.4 + vHeight * 1.1);
  const ripple = Math.sin(pinMask * 11.0 - timeSec * 7.8) * 0.25;
  return {
    dz: Number(((wave + ripple) * 0.24 * pinMask * windStrength).toFixed(4)),
    dy: Number((Math.cos(pinMask * 3.8 - timeSec * 3.2) * 0.05 * pinMask * windStrength).toFixed(4)),
  };
}

export interface ManagedFlagNode {
  anchorId: string;
  faction: FactionId;
  root: TransformNode;
  clothMesh: Mesh;
  material: StandardMaterial;
  hoistProgress: number; // 0 = lowered, 1 = flying at top of mast
  poleHeight: number;
}

/**
 * Manages live 3D waving flags on fort bastions, Maha Darwaza gates, and village squares.
 */
export class DynamicFlagSystem {
  private scene: Scene;
  private flags = new Map<string, ManagedFlagNode>();

  constructor(scene: Scene) {
    this.scene = scene;
  }

  public registerFlag(
    anchorId: string,
    x: number,
    y: number,
    z: number,
    initialFaction: string | FactionId,
    poleHeight = 6.2
  ): ManagedFlagNode {
    const faction = normalizeFactionId(initialFaction);
    const style = getFactionFlagStyle(faction);

    const root = new TransformNode(`flag_root_${anchorId}`, this.scene);
    root.position.set(x, y, z);

    const pole = MeshBuilder.CreateCylinder(
      `flag_pole_${anchorId}`,
      { diameterTop: 0.07, diameterBottom: 0.12, height: poleHeight, tessellation: 8 },
      this.scene
    );
    pole.position.y = poleHeight * 0.5;
    pole.parent = root;

    const clothMesh = MeshBuilder.CreateGround(
      `flag_cloth_${anchorId}`,
      { width: 2.4, height: 1.25, subdivisions: 8, updatable: true },
      this.scene
    );
    clothMesh.rotation.x = Math.PI * 0.5;
    clothMesh.position.set(1.2, poleHeight - 0.72, 0);
    clothMesh.parent = root;

    const material = new StandardMaterial(`flag_mat_${anchorId}`, this.scene);
    material.diffuseColor = new Color3(...style.rgb);
    material.emissiveColor = new Color3(style.rgb[0] * 0.22, style.rgb[1] * 0.22, style.rgb[2] * 0.22);
    material.backFaceCulling = false;
    clothMesh.material = material;

    const node: ManagedFlagNode = {
      anchorId,
      faction,
      root,
      clothMesh,
      material,
      hoistProgress: 1,
      poleHeight,
    };
    this.flags.set(anchorId, node);
    return node;
  }

  public setFaction(anchorId: string, nextFaction: string | FactionId, animateHoist = true): void {
    const node = this.flags.get(anchorId);
    if (!node) return;
    const normalized = normalizeFactionId(nextFaction);
    const style = getFactionFlagStyle(normalized);
    node.faction = normalized;
    node.material.diffuseColor = new Color3(...style.rgb);
    node.material.emissiveColor = new Color3(
      style.rgb[0] * 0.26,
      style.rgb[1] * 0.26,
      style.rgb[2] * 0.26
    );
    if (animateHoist) {
      node.hoistProgress = 0.15;
    }
  }

  public update(timeSec: number, dtSec: number, windStrength = 1.0): void {
    for (const node of this.flags.values()) {
      if (node.hoistProgress < 1) {
        node.hoistProgress = Math.min(1, node.hoistProgress + dtSec * 0.65);
      }
      const targetY = node.poleHeight * (0.35 + 0.53 * node.hoistProgress);
      node.clothMesh.position.y = targetY;

      const waveYaw = Math.sin(timeSec * 3.1 + node.poleHeight) * 0.12 * windStrength;
      node.clothMesh.rotation.y = waveYaw;
    }
  }

  public dispose(): void {
    for (const node of this.flags.values()) {
      node.clothMesh.dispose();
      node.material.dispose();
      node.root.dispose();
    }
    this.flags.clear();
  }
}

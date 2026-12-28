import {
  Color3,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  type Scene,
} from '@babylonjs/core';

interface ParticleSlot {
  mesh: Mesh;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  baseScale: number;
}

/**
 * Zero-GC pooled particle ring buffer for sword sparks, shield flashes,
 * courtyard dust puffs, and rising fire embers.
 */
export class ParticlePool {
  private slots: ParticleSlot[] = [];
  private cursor = 0;
  private sparkMat: StandardMaterial;
  private dustMat: StandardMaterial;
  private emberMat: StandardMaterial;
  private parryMat: StandardMaterial;

  constructor(scene: Scene, capacity = 64) {
    this.sparkMat = new StandardMaterial('pSparkMat', scene);
    this.sparkMat.emissiveColor = new Color3(1.0, 0.76, 0.25);
    this.sparkMat.disableLighting = true;

    this.dustMat = new StandardMaterial('pDustMat', scene);
    this.dustMat.diffuseColor = new Color3(0.76, 0.66, 0.52);
    this.dustMat.emissiveColor = new Color3(0.32, 0.26, 0.2);
    this.dustMat.alpha = 0.65;
    this.dustMat.disableLighting = true;

    this.emberMat = new StandardMaterial('pEmberMat', scene);
    this.emberMat.emissiveColor = new Color3(1.0, 0.42, 0.08);
    this.emberMat.disableLighting = true;

    this.parryMat = new StandardMaterial('pParryMat', scene);
    this.parryMat.emissiveColor = new Color3(1.0, 0.95, 0.68);
    this.parryMat.disableLighting = true;

    for (let i = 0; i < capacity; i++) {
      const m = MeshBuilder.CreateBox(`fx_${i}`, { size: 0.14 }, scene);
      m.isVisible = false;
      m.isPickable = false;
      m.material = this.sparkMat;
      this.slots.push({
        mesh: m,
        active: false,
        age: 0,
        maxAge: 0.5,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 9.8,
        baseScale: 1,
      });
    }
  }

  public emit(
    kind: 'spark' | 'dust' | 'ember' | 'parry',
    x: number,
    y: number,
    z: number,
    count: number
  ): void {
    const mat =
      kind === 'spark'
        ? this.sparkMat
        : kind === 'dust'
          ? this.dustMat
          : kind === 'parry'
            ? this.parryMat
            : this.emberMat;

    for (let i = 0; i < count; i++) {
      const slot = this.slots[this.cursor];
      this.cursor = (this.cursor + 1) % this.slots.length;
      slot.active = true;
      slot.age = 0;
      slot.mesh.material = mat;
      slot.mesh.position.set(x, y, z);
      slot.mesh.isVisible = true;

      const angle = Math.random() * Math.PI * 2;
      if (kind === 'spark' || kind === 'parry') {
        const speed = (kind === 'parry' ? 4.8 : 3.4) + Math.random() * 2.8;
        slot.vx = Math.cos(angle) * speed;
        slot.vy = 2.0 + Math.random() * 3.6;
        slot.vz = Math.sin(angle) * speed;
        slot.gravity = 14.0;
        slot.maxAge = 0.28 + Math.random() * 0.2;
        slot.baseScale = kind === 'parry' ? 1.15 : 0.72;
      } else if (kind === 'dust') {
        const speed = 1.0 + Math.random() * 1.8;
        slot.vx = Math.cos(angle) * speed;
        slot.vy = 0.6 + Math.random() * 1.2;
        slot.vz = Math.sin(angle) * speed;
        slot.gravity = -0.35;
        slot.maxAge = 0.45 + Math.random() * 0.28;
        slot.baseScale = 1.55;
      } else {
        slot.vx = (Math.random() - 0.5) * 0.65;
        slot.vy = 1.4 + Math.random() * 1.4;
        slot.vz = (Math.random() - 0.5) * 0.65;
        slot.gravity = -0.4;
        slot.maxAge = 0.9 + Math.random() * 0.6;
        slot.baseScale = 0.48;
      }
      slot.mesh.scaling.setAll(slot.baseScale);
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        s.mesh.isVisible = false;
        continue;
      }
      s.vy -= s.gravity * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.mesh.rotation.x += dt * 5;
      s.mesh.rotation.y += dt * 4;
      const life = 1 - s.age / s.maxAge;
      s.mesh.scaling.setAll(s.baseScale * life);
    }
  }

  public dispose(): void {
    for (const s of this.slots) {
      s.mesh.dispose();
    }
    this.sparkMat.dispose();
    this.dustMat.dispose();
    this.emberMat.dispose();
    this.parryMat.dispose();
  }
}

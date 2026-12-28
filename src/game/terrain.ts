import {
  MeshBuilder,
  VertexData,
  Mesh,
  type Scene,
} from '@babylonjs/core';
import { getTerrainHeight } from './rules';
import type { WorldMaterials } from './textures';

export interface TerrainRig {
  groundMesh: Mesh;
  courtyardMesh: Mesh;
  terraceMesh: Mesh;
  dispose: () => void;
}

/**
 * Generates the procedural Sahyadri mountain plateau mesh strictly synced to
 * `getTerrainHeight(x, z)`, overlaid with the slightly elevated cobbled fort
 * courtyard and raised South Darbar terrace (zero Z-fighting via +0.035m offsets).
 */
export function buildShivneriTerrain(
  scene: Scene,
  materials: WorldMaterials,
  receiveShadows: boolean
): TerrainRig {
  // Large outer Sahyadri plateau & distant mountain ridges
  const size = 240;
  const subdivisions = 68;
  const groundMesh = MeshBuilder.CreateGround(
    'sahyadriTerrain',
    { width: size, height: size, subdivisions, updatable: false },
    scene
  );

  const positions = groundMesh.getVerticesData('position');
  if (positions) {
    for (let i = 0; i < positions.length; i += 3) {
      const vx = positions[i];
      const vz = positions[i + 2];
      const insideFort = Math.abs(vx) < 27.0 && vz < 24.5 && vz > -26.5;
      positions[i + 1] = getTerrainHeight(vx, vz) - (insideFort ? 0.65 : 0.04);
    }
    groundMesh.updateVerticesData('position', positions);
    const normals: number[] = [];
    const indices = groundMesh.getIndices();
    if (indices) {
      VertexData.ComputeNormals(positions, indices, normals);
      groundMesh.updateVerticesData('normal', normals);
    }
  }
  groundMesh.material = materials.terrain;
  groundMesh.receiveShadows = receiveShadows;
  groundMesh.freezeWorldMatrix();

  // Inner cobbled fort courtyard surface matching plateau micro-relief
  const courtyardMesh = MeshBuilder.CreateGround(
    'fortCourtyard',
    { width: 52, height: 50, subdivisions: 20, updatable: false },
    scene
  );
  const cPos = courtyardMesh.getVerticesData('position');
  if (cPos) {
    for (let i = 0; i < cPos.length; i += 3) {
      const vx = cPos[i];
      const vz = cPos[i + 2];
      // Push courtyard slab slightly above terrain inside courtyard, slightly below on south ramp
      cPos[i + 1] = getTerrainHeight(vx, vz) + 0.025;
    }
    courtyardMesh.updateVerticesData('position', cPos);
    const cNormals: number[] = [];
    const cIdx = courtyardMesh.getIndices();
    if (cIdx) {
      VertexData.ComputeNormals(cPos, cIdx, cNormals);
      courtyardMesh.updateVerticesData('normal', cNormals);
    }
  }
  courtyardMesh.material = materials.cobblestone;
  courtyardMesh.receiveShadows = receiveShadows;
  courtyardMesh.freezeWorldMatrix();

  // Raised South Royal Darbar stone terrace plinth
  const terraceMesh = MeshBuilder.CreateBox(
    'darbarTerraceSlab',
    { width: 26.2, height: 1.4, depth: 9.8 },
    scene
  );
  terraceMesh.position.set(0, 0.69, -20.9);
  terraceMesh.material = materials.terraceStone;
  terraceMesh.receiveShadows = receiveShadows;
  terraceMesh.freezeWorldMatrix();

  // Subtle carved stone steps/ramp sides flanking central terrace climb
  const rampMesh = MeshBuilder.CreateBox(
    'darbarRamp',
    { width: 7.4, height: 0.4, depth: 4.1 },
    scene
  );
  rampMesh.position.set(0, 0.62, -14.65);
  rampMesh.rotation.x = -0.37;
  rampMesh.material = materials.terraceStone;
  rampMesh.receiveShadows = receiveShadows;
  rampMesh.freezeWorldMatrix();

  // Low stepped stone curbs flanking the ramp
  for (const side of [-1, 1]) {
    const curb = MeshBuilder.CreateBox(
      `rampCurb_${side}`,
      { width: 0.55, height: 0.68, depth: 3.9 },
      scene
    );
    curb.position.set(side * 3.9, 0.78, -14.65);
    curb.rotation.x = -0.36;
    curb.material = materials.basaltDark;
    curb.receiveShadows = receiveShadows;
    curb.freezeWorldMatrix();
  }

  return {
    groundMesh,
    courtyardMesh,
    terraceMesh,
    dispose: () => {
      groundMesh.dispose();
      courtyardMesh.dispose();
      terraceMesh.dispose();
      rampMesh.dispose();
    },
  };
}

import {
  HISTORICAL_FORTS_REGISTRY,
  distanceToRoadSegment,
  sampleFortTerrainHeight,
  sampleTerrainSlope,
  type FortDefinition,
} from '../terrainGen';

/**
 * Terrain3D-compatible seamless chunk-streamed clipmap LOD controller,
 * height/slope splat-weight blending, and bounded distant-chunk eviction.
 *
 * Bridges directly into deterministic `src/game/terrainGen.ts` heightfields
 * so physics, navmesh, grass instancing, and clipmap rendering stay aligned.
 */

export interface TerrainChunkKey {
  cx: number;
  cz: number;
  lodRing: 0 | 1 | 2;
  key: string;
}

export interface TerrainSplatWeights {
  basaltRock: number;
  sahyadriGrass: number;
  lateriteSoil: number;
  planarRoad: number;
  coastalSand: number;
}

export interface TerrainStreamingPlan {
  centerChunkX: number;
  centerChunkZ: number;
  chunkSizeMeters: number;
  activeChunks: TerrainChunkKey[];
  evictedKeys: string[];
}

export function selectTerrainClipmapChunks(
  playerX: number,
  playerZ: number,
  previouslyLoadedKeys: string[],
  chunkSizeMeters = 64,
  viewRadiusChunks = 2,
  maxActiveChunks = 25
): TerrainStreamingPlan {
  const centerChunkX = Math.floor(playerX / chunkSizeMeters);
  const centerChunkZ = Math.floor(playerZ / chunkSizeMeters);

  const candidates: Array<{ dist: number; chunk: TerrainChunkKey }> = [];
  for (let dz = -viewRadiusChunks; dz <= viewRadiusChunks; dz++) {
    for (let dx = -viewRadiusChunks; dx <= viewRadiusChunks; dx++) {
      const cx = centerChunkX + dx;
      const cz = centerChunkZ + dz;
      const ringDist = Math.max(Math.abs(dx), Math.abs(dz));
      const lodRing: 0 | 1 | 2 = ringDist === 0 ? 0 : ringDist === 1 ? 1 : 2;
      candidates.push({
        dist: Math.hypot(dx, dz),
        chunk: { cx, cz, lodRing, key: `${cx}_${cz}` },
      });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist);
  const activeChunks = candidates.slice(0, maxActiveChunks).map((c) => c.chunk);
  const activeSet = new Set(activeChunks.map((c) => c.key));
  const evictedKeys = previouslyLoadedKeys.filter((k) => !activeSet.has(k));

  return {
    centerChunkX,
    centerChunkZ,
    chunkSizeMeters,
    activeChunks,
    evictedKeys,
  };
}

/**
 * Compute normalized PBR terrain splat weights summing cleanly to 1.0
 * from deterministic height, slope, and flattened planar roads.
 */
export function sampleTerrainSplatWeights(
  x: number,
  z: number,
  fort: FortDefinition = HISTORICAL_FORTS_REGISTRY[0]
): TerrainSplatWeights {
  const height = sampleFortTerrainHeight(fort, x, z);
  const slope = sampleTerrainSlope(fort, x, z);

  let roadWeight = 0;
  for (const road of fort.planarRoads) {
    const dist = distanceToRoadSegment(x, z, road);
    if (dist <= road.halfWidth) {
      roadWeight = 1;
      break;
    }
    if (dist < road.halfWidth + road.blendWidth) {
      const w = 1 - (dist - road.halfWidth) / Math.max(0.01, road.blendWidth);
      roadWeight = Math.max(roadWeight, w);
    }
  }

  const coastalSand = fort.category === 'jala_durg' && height < 1.2 ? 0.75 : 0;
  const basaltRock = Math.min(1, Math.max(0, (slope - 0.14) * 3.8));
  const lateriteSoil = Math.min(1, Math.max(0, (0.32 - Math.abs(slope - 0.12)) * 1.4));
  const sahyadriGrass = Math.max(0, 1 - basaltRock - roadWeight * 0.9 - coastalSand);

  const rawSum = basaltRock + sahyadriGrass + lateriteSoil + roadWeight + coastalSand || 1;
  return {
    basaltRock: Number((basaltRock / rawSum).toFixed(3)),
    sahyadriGrass: Number((sahyadriGrass / rawSum).toFixed(3)),
    lateriteSoil: Number((lateriteSoil / rawSum).toFixed(3)),
    planarRoad: Number((roadWeight / rawSum).toFixed(3)),
    coastalSand: Number((coastalSand / rawSum).toFixed(3)),
  };
}

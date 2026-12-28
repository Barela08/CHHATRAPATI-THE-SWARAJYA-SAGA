import { HISTORICAL_FORTS_REGISTRY, type FortDefinition } from './terrainGen';

/**
 * Photogrammetry Fort Asset Streaming Pipeline & LOD Manifest Loader.
 *
 * Designed for CDN-served Draco/Meshopt compressed glTF/GLB tiles and
 * KTX2/Basis Universal textures with strict mobile memory budgets.
 * When `VITE_CDN_ASSETS_BASE_URL` is unset, it honestly selects the built-in
 * procedural fort fallback instead of fabricating failed network loads.
 */

export type LodTier = 'LOD0' | 'LOD1' | 'LOD2' | 'CULLED';

export interface PhotogrammetryTile {
  tileId: string;
  fortId: string;
  kind: 'rock_outcrop' | 'bastion_burj' | 'masonry_wall' | 'maha_darwaza' | 'cistern';
  x: number;
  z: number;
  estimatedVramMb: {
    LOD0: number;
    LOD1: number;
    LOD2: number;
  };
  compression: 'draco_ktx2' | 'meshopt_basis';
  relativeAssetPath: string;
}

export interface TileLoadDecision {
  tileId: string;
  lod: LodTier;
  url: string | null;
  source: 'cdn_stream' | 'procedural_fallback';
  estimatedVramMb: number;
}

export interface StreamPlanSummary {
  fortId: string;
  cdnConfigured: boolean;
  totalEstimatedVramMb: number;
  budgetMb: number;
  overBudgetEvictedCount: number;
  decisions: TileLoadDecision[];
}

export function selectLodTier(
  distanceMeters: number,
  quality: 'low' | 'medium' | 'high'
): LodTier {
  const scale = quality === 'low' ? 0.65 : quality === 'medium' ? 0.85 : 1.0;
  if (distanceMeters <= 28 * scale) return 'LOD0';
  if (distanceMeters <= 68 * scale) return 'LOD1';
  if (distanceMeters <= 130 * scale) return 'LOD2';
  return 'CULLED';
}

export function buildFortTileManifest(fort: FortDefinition): PhotogrammetryTile[] {
  const r = fort.plateauRadius * 0.72;
  return [
    {
      tileId: `${fort.id}_maha_darwaza`,
      fortId: fort.id,
      kind: 'maha_darwaza',
      x: 0,
      z: r,
      estimatedVramMb: { LOD0: 14.2, LOD1: 5.4, LOD2: 1.8 },
      compression: 'draco_ktx2',
      relativeAssetPath: `forts/${fort.id}/maha_darwaza.glb`,
    },
    {
      tileId: `${fort.id}_burj_nw`,
      fortId: fort.id,
      kind: 'bastion_burj',
      x: -r * 0.85,
      z: r * 0.65,
      estimatedVramMb: { LOD0: 11.8, LOD1: 4.5, LOD2: 1.4 },
      compression: 'meshopt_basis',
      relativeAssetPath: `forts/${fort.id}/burj_nw.glb`,
    },
    {
      tileId: `${fort.id}_burj_ne`,
      fortId: fort.id,
      kind: 'bastion_burj',
      x: r * 0.85,
      z: r * 0.65,
      estimatedVramMb: { LOD0: 11.8, LOD1: 4.5, LOD2: 1.4 },
      compression: 'meshopt_basis',
      relativeAssetPath: `forts/${fort.id}/burj_ne.glb`,
    },
    {
      tileId: `${fort.id}_wall_south`,
      fortId: fort.id,
      kind: 'masonry_wall',
      x: 0,
      z: -r,
      estimatedVramMb: { LOD0: 12.6, LOD1: 4.9, LOD2: 1.6 },
      compression: 'draco_ktx2',
      relativeAssetPath: `forts/${fort.id}/wall_south.glb`,
    },
    {
      tileId: `${fort.id}_outcrop_ridge`,
      fortId: fort.id,
      kind: 'rock_outcrop',
      x: r * 1.15,
      z: -r * 0.2,
      estimatedVramMb: { LOD0: 9.4, LOD1: 3.1, LOD2: 1.1 },
      compression: 'meshopt_basis',
      relativeAssetPath: `forts/${fort.id}/outcrop_ridge.glb`,
    },
  ];
}

export function planFortStreaming(
  fortId: string,
  cameraX: number,
  cameraZ: number,
  quality: 'low' | 'medium' | 'high',
  memoryBudgetMb: number,
  cdnBaseUrl?: string
): StreamPlanSummary {
  const fort = HISTORICAL_FORTS_REGISTRY.find((f) => f.id === fortId) ?? HISTORICAL_FORTS_REGISTRY[0];
  const manifest = buildFortTileManifest(fort);
  const cleanCdn = cdnBaseUrl && cdnBaseUrl.trim().length > 0 ? cdnBaseUrl.trim().replace(/\/+$/, '') : null;

  const ranked = manifest
    .map((tile) => {
      const dist = Math.hypot(tile.x - cameraX, tile.z - cameraZ);
      const lod = selectLodTier(dist, quality);
      return { tile, dist, lod };
    })
    .sort((a, b) => a.dist - b.dist);

  let usedMb = 0;
  let evicted = 0;
  const decisions: TileLoadDecision[] = [];

  for (const item of ranked) {
    let lod = item.lod;
    if (lod === 'CULLED') {
      decisions.push({
        tileId: item.tile.tileId,
        lod: 'CULLED',
        url: null,
        source: cleanCdn ? 'cdn_stream' : 'procedural_fallback',
        estimatedVramMb: 0,
      });
      continue;
    }

    let tileMb = item.tile.estimatedVramMb[lod];
    // Downgrade LOD gracefully if over budget before culling
    if (usedMb + tileMb > memoryBudgetMb && lod === 'LOD0') {
      lod = 'LOD1';
      tileMb = item.tile.estimatedVramMb.LOD1;
      evicted++;
    }
    if (usedMb + tileMb > memoryBudgetMb && lod === 'LOD1') {
      lod = 'LOD2';
      tileMb = item.tile.estimatedVramMb.LOD2;
      evicted++;
    }
    if (usedMb + tileMb > memoryBudgetMb) {
      lod = 'CULLED';
      tileMb = 0;
      evicted++;
    }

    usedMb += tileMb;
    decisions.push({
      tileId: item.tile.tileId,
      lod,
      url:
        lod === 'CULLED' || !cleanCdn
          ? null
          : `${cleanCdn}/${item.tile.relativeAssetPath.replace(/\.glb$/, `_${lod.toLowerCase()}.glb`)}`,
      source: cleanCdn ? 'cdn_stream' : 'procedural_fallback',
      estimatedVramMb: tileMb,
    });
  }

  return {
    fortId: fort.id,
    cdnConfigured: Boolean(cleanCdn),
    totalEstimatedVramMb: Number(usedMb.toFixed(2)),
    budgetMb: memoryBudgetMb,
    overBudgetEvictedCount: evicted,
    decisions,
  };
}

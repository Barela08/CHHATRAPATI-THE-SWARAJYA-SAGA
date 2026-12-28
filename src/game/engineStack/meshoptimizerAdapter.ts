import type { LodTier } from '../fortLoader';

/**
 * meshoptimizer-compatible asset quantization, LOD0–LOD2 simplification recipe,
 * and mobile GPU/VRAM budget enforcement for photogrammetry forts, wadas,
 * teak/bamboo jungle trees, and Mavla/guard character meshes.
 */

export type AssetCategory =
  | 'fort_masonry'
  | 'village_wada'
  | 'jungle_tree'
  | 'character_rig'
  | 'bailgadi_prop';

export interface MeshoptBakeRecipe {
  category: AssetCategory;
  sourceTriangles: number;
  lodTriangles: {
    LOD0: number;
    LOD1: number;
    LOD2: number;
  };
  quantizePositionBits: 12 | 14 | 16;
  quantizeNormalBits: 8 | 10;
  quantizeTexcoordBits: 12 | 14;
  vertexCacheEnabled: boolean;
  overdrawThreshold: number;
  estimatedBytesSavedPct: number;
}

const LOD_RATIOS: Record<AssetCategory, { lod1: number; lod2: number; posBits: 12 | 14 | 16 }> = {
  fort_masonry: { lod1: 0.45, lod2: 0.18, posBits: 14 },
  village_wada: { lod1: 0.42, lod2: 0.16, posBits: 14 },
  jungle_tree: { lod1: 0.35, lod2: 0.12, posBits: 12 },
  character_rig: { lod1: 0.55, lod2: 0.25, posBits: 16 },
  bailgadi_prop: { lod1: 0.48, lod2: 0.2, posBits: 12 },
};

export function createMeshoptBakeRecipe(
  category: AssetCategory,
  sourceTriangles: number
): MeshoptBakeRecipe {
  const safeTris = Math.max(120, Math.round(sourceTriangles));
  const spec = LOD_RATIOS[category];
  return {
    category,
    sourceTriangles: safeTris,
    lodTriangles: {
      LOD0: safeTris,
      LOD1: Math.max(60, Math.round(safeTris * spec.lod1)),
      LOD2: Math.max(24, Math.round(safeTris * spec.lod2)),
    },
    quantizePositionBits: spec.posBits,
    quantizeNormalBits: 8,
    quantizeTexcoordBits: 12,
    vertexCacheEnabled: true,
    overdrawThreshold: 1.05,
    estimatedBytesSavedPct: category === 'character_rig' ? 58 : 68,
  };
}

export interface AssetBudgetItem {
  id: string;
  desiredLod: LodTier;
  vramMb: { LOD0: number; LOD1: number; LOD2: number };
}

export interface BudgetedAssetDecision {
  id: string;
  assignedLod: LodTier;
  usedVramMb: number;
  downgraded: boolean;
}

/**
 * Clamp active asset LOD tiers to stay strictly within the target device VRAM budget.
 */
export function enforceMeshoptVramBudget(
  items: AssetBudgetItem[],
  budgetMb: number
): { decisions: BudgetedAssetDecision[]; totalUsedMb: number } {
  const downgradeOrder: LodTier[] = ['LOD0', 'LOD1', 'LOD2', 'CULLED'];
  const costOf = (item: AssetBudgetItem, lod: LodTier) =>
    lod === 'CULLED' ? 0 : item.vramMb[lod];

  const working = items.map((item) => ({
    item,
    lod: item.desiredLod,
    downgraded: false,
  }));

  const sumVram = () => working.reduce((acc, entry) => acc + costOf(entry.item, entry.lod), 0);

  let total = sumVram();
  let guard = 0;
  while (total > budgetMb && guard++ < items.length * 4) {
    // Downgrade the currently heaviest active asset first
    const candidate = working
      .filter((w) => w.lod !== 'CULLED')
      .sort((a, b) => costOf(b.item, b.lod) - costOf(a.item, a.lod))[0];
    if (!candidate) break;
    const nextIdx = downgradeOrder.indexOf(candidate.lod) + 1;
    if (nextIdx >= downgradeOrder.length) break;
    candidate.lod = downgradeOrder[nextIdx];
    candidate.downgraded = true;
    total = sumVram();
  }

  return {
    decisions: working.map((w) => ({
      id: w.item.id,
      assignedLod: w.lod,
      usedVramMb: Number(costOf(w.item, w.lod).toFixed(2)),
      downgraded: w.downgraded,
    })),
    totalUsedMb: Number(total.toFixed(2)),
  };
}

import {
  HISTORICAL_FORTS_REGISTRY,
  distanceToRoadSegment,
  sampleTerrainSlope,
  type FortDefinition,
} from '../terrainGen';

/**
 * Recast & Detour-compatible tiled navigation mesh baker, A* pathfinder,
 * off-mesh link registry (cliff climbs, ladders, Maha Darwaza gates),
 * and crowd formation steering for AI Chhatrapati Shivaji Maharaj,
 * Mavla squad followers, fort guards, and bailgadi traffic.
 */

export type OffMeshLinkKind = 'cliff_climb' | 'ladder' | 'maha_darwaza_gate';

export interface NavPoint2D {
  x: number;
  z: number;
}

export interface OffMeshLink {
  id: string;
  kind: OffMeshLinkKind;
  from: NavPoint2D;
  to: NavPoint2D;
  traversalCost: number;
  bidirectional: boolean;
}

export interface NavTileGrid {
  fortId: string;
  cellSize: number;
  halfExtent: number;
  cols: number;
  rows: number;
  /** 0 = unwalkable, 1 = standard terrain, 0.65 = preferred planar road */
  walkableCost: Float32Array;
  offMeshLinks: OffMeshLink[];
}

export interface CrowdAgent {
  id: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  maxSpeed: number;
  radius: number;
}

export function buildFortNavTile(
  fort: FortDefinition = HISTORICAL_FORTS_REGISTRY[0],
  halfExtent = 48,
  cellSize = 4,
  maxSlope = 0.28
): NavTileGrid {
  const cols = Math.floor((halfExtent * 2) / cellSize) + 1;
  const rows = cols;
  const walkableCost = new Float32Array(cols * rows);

  for (let rz = 0; rz < rows; rz++) {
    const z = -halfExtent + rz * cellSize;
    for (let cx = 0; cx < cols; cx++) {
      const x = -halfExtent + cx * cellSize;
      const slope = sampleTerrainSlope(fort, x, z);
      let cost = slope <= maxSlope ? 1.0 : 0.0;

      if (cost > 0) {
        for (const road of fort.planarRoads) {
          if (distanceToRoadSegment(x, z, road) <= road.halfWidth + 1.0) {
            cost = 0.65; // Prefer flattened roads for bailgadi & formations
            break;
          }
        }
      }
      walkableCost[rz * cols + cx] = cost;
    }
  }

  const offMeshLinks: OffMeshLink[] = [
    {
      id: `${fort.id}_maha_darwaza_link`,
      kind: 'maha_darwaza_gate',
      from: { x: 0, z: 4 },
      to: { x: 0, z: 16 },
      traversalCost: 1.0,
      bidirectional: true,
    },
    {
      id: `${fort.id}_cliff_hook_west`,
      kind: 'cliff_climb',
      from: { x: -24, z: 12 },
      to: { x: -16, z: 12 },
      traversalCost: 2.2,
      bidirectional: true,
    },
  ];

  return {
    fortId: fort.id,
    cellSize,
    halfExtent,
    cols,
    rows,
    walkableCost,
    offMeshLinks,
  };
}

function worldToCell(grid: NavTileGrid, x: number, z: number): { cx: number; rz: number } {
  const cx = Math.max(0, Math.min(grid.cols - 1, Math.round((x + grid.halfExtent) / grid.cellSize)));
  const rz = Math.max(0, Math.min(grid.rows - 1, Math.round((z + grid.halfExtent) / grid.cellSize)));
  return { cx, rz };
}

function cellToWorld(grid: NavTileGrid, cx: number, rz: number): NavPoint2D {
  return {
    x: Number((-grid.halfExtent + cx * grid.cellSize).toFixed(2)),
    z: Number((-grid.halfExtent + rz * grid.cellSize).toFixed(2)),
  };
}

/**
 * Deterministic A* pathfinder across baked Recast-style tile cells.
 */
export function findNavPath(
  grid: NavTileGrid,
  start: NavPoint2D,
  goal: NavPoint2D
): NavPoint2D[] {
  const s = worldToCell(grid, start.x, start.z);
  const g = worldToCell(grid, goal.x, goal.z);
  const idx = (cx: number, rz: number) => rz * grid.cols + cx;
  const startIdx = idx(s.cx, s.rz);
  const goalIdx = idx(g.cx, g.rz);

  if (startIdx === goalIdx) return [cellToWorld(grid, g.cx, g.rz)];

  const open = new Set<number>([startIdx]);
  const cameFrom = new Map<number, number>();
  const gScore = new Map<number, number>([[startIdx, 0]]);
  const fScore = new Map<number, number>([
    [startIdx, Math.hypot(g.cx - s.cx, g.rz - s.rz)],
  ]);

  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [-1, 1, 1.414],
    [1, -1, 1.414],
    [-1, -1, 1.414],
  ];

  let iterations = 0;
  while (open.size > 0 && iterations++ < 2000) {
    let current = -1;
    let lowest = Infinity;
    for (const node of open) {
      const f = fScore.get(node) ?? Infinity;
      if (f < lowest) {
        lowest = f;
        current = node;
      }
    }
    if (current === goalIdx) {
      const path: NavPoint2D[] = [];
      let cur: number | undefined = current;
      while (cur !== undefined) {
        const cx = cur % grid.cols;
        const rz = Math.floor(cur / grid.cols);
        path.push(cellToWorld(grid, cx, rz));
        cur = cameFrom.get(cur);
      }
      return path.reverse();
    }

    open.delete(current);
    const cx = current % grid.cols;
    const rz = Math.floor(current / grid.cols);

    for (const [dx, dz, stepDist] of dirs) {
      const nx = cx + dx;
      const nz = rz + dz;
      if (nx < 0 || nx >= grid.cols || nz < 0 || nz >= grid.rows) continue;
      const nIdx = idx(nx, nz);
      const cellCost = grid.walkableCost[nIdx];
      if (cellCost <= 0 && nIdx !== goalIdx) continue;

      const tentativeG = (gScore.get(current) ?? Infinity) + stepDist * Math.max(0.5, cellCost);
      if (tentativeG < (gScore.get(nIdx) ?? Infinity)) {
        cameFrom.set(nIdx, current);
        gScore.set(nIdx, tentativeG);
        fScore.set(nIdx, tentativeG + Math.hypot(g.cx - nx, g.rz - nz));
        open.add(nIdx);
      }
    }
  }

  // Fallback direct waypoint if blocked
  return [goal];
}

/**
 * Detour-style local crowd separation steering so Mavla squads and guards
 * never overlap or stack while maneuvering toward tactical targets.
 */
export function computeCrowdSteering(
  agent: CrowdAgent,
  goal: NavPoint2D,
  neighbors: CrowdAgent[]
): { vx: number; vz: number } {
  const gx = goal.x - agent.x;
  const gz = goal.z - agent.z;
  const gDist = Math.hypot(gx, gz);
  let vx = gDist > 0.15 ? (gx / gDist) * agent.maxSpeed : 0;
  let vz = gDist > 0.15 ? (gz / gDist) * agent.maxSpeed : 0;

  for (const other of neighbors) {
    if (other.id === agent.id) continue;
    const dx = agent.x - other.x;
    const dz = agent.z - other.z;
    const dist = Math.hypot(dx, dz);
    const minSep = agent.radius + other.radius + 0.5;
    if (dist > 0.001 && dist < minSep) {
      const strength = ((minSep - dist) / minSep) * agent.maxSpeed * 1.15;
      vx += (dx / dist) * strength;
      vz += (dz / dist) * strength;
    }
  }

  const speed = Math.hypot(vx, vz);
  if (speed > agent.maxSpeed) {
    vx = (vx / speed) * agent.maxSpeed;
    vz = (vz / speed) * agent.maxSpeed;
  }

  return {
    vx: Number(vx.toFixed(4)),
    vz: Number(vz.toFixed(4)),
  };
}

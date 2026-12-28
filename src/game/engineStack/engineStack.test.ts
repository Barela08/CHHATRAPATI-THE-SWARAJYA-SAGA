import assert from 'node:assert/strict';
import test from 'node:test';
import { HISTORICAL_FORTS_REGISTRY } from '../terrainGen';
import {
  UNIFIED_ENGINE_MANIFEST,
  buildFortNavTile,
  computeCrowdSteering,
  createMeshoptBakeRecipe,
  enforceMeshoptVramBudget,
  evaluateOzzPoseFrame,
  findNavPath,
  queryCliffClimbAnchor,
  resolveJoltBackend,
  sampleTerrainSplatWeights,
  selectTerrainClipmapChunks,
  solveBailgadiSuspension,
  stepCharacterVirtual,
} from './index';

test('UNIFIED_ENGINE_MANIFEST enforces single runtime and Mavla-only roles', () => {
  assert.equal(UNIFIED_ENGINE_MANIFEST.primaryRuntime, 'web_babylon_wasm');
  assert.equal(UNIFIED_ENGINE_MANIFEST.shivajiIsStrictlyAi, true);
  assert.equal(UNIFIED_ENGINE_MANIFEST.productName, 'Chhatrapati: The Swarajya Saga');
  assert.deepEqual(UNIFIED_ENGINE_MANIFEST.authoritativeRoleLock, [
    'vanguard',
    'jasoos_scout',
    'cliff_climber',
    'sea_raider',
  ]);
});

test('JoltPhysics adapter steps character virtual, bailgadi suspension, and cliff anchor', () => {
  const fort = HISTORICAL_FORTS_REGISTRY[0];
  assert.equal(resolveJoltBackend('').backend, 'deterministic_ts_fallback');
  assert.equal(resolveJoltBackend('https://cdn.example.com/jolt.wasm').backend, 'jolt_wasm');

  const stepped = stepCharacterVirtual(
    {
      position: { x: 0, y: 2.0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      grounded: false,
      slopeNormal: { x: 0, y: 1, z: 0 },
      slopeAngleRad: 0,
      climbing: false,
    },
    { moveX: 0, moveZ: 1, maxSpeed: 6, jumpRequested: false, dtSec: 0.05 },
    fort
  );
  assert.ok(stepped.position.z > 0);
  assert.ok(stepped.position.y < 2.0);

  const cart = solveBailgadiSuspension(0, 0, 0, 0.95, 0.85, fort);
  assert.equal(cart.wheels.length, 2);
  assert.ok(cart.chassisY > 0.4);

  const flatAnchor = queryCliffClimbAnchor(0, 0, fort, 0.25);
  assert.equal(flatAnchor.canGrab, false);
});

test('ozz-animation adapter blends additive swing, block mask, and slope IK compactly', () => {
  const frame = evaluateOzzPoseFrame({
    horizontalSpeed: 3.1,
    isCrouching: false,
    isBlocking: true,
    isDodging: false,
    isClimbing: false,
    swingDir: 'overhead',
    swingPhase01: 0.5,
    locomotionPhase01: 0.2,
    leftGroundY: 0.1,
    rightGroundY: -0.1,
    rootY: 0,
    slopeNormal: { x: 0.1, y: 0.99, z: 0 },
  });
  assert.equal(frame.animClip, 'attack_slash_1');
  assert.equal(frame.swingDir, 'overhead');
  assert.equal(frame.isBlocking, true);
  assert.ok(frame.layers.additiveSwingWeight > 0.9);
  assert.ok(Math.abs(frame.ikFeet.leftFootOffsetY) <= 0.45);
});

test('Recast adapter bakes nav tile, paths across fort, and separates crowd agents', () => {
  const fort = HISTORICAL_FORTS_REGISTRY[0];
  const grid = buildFortNavTile(fort, 36, 4, 0.35);
  assert.ok(grid.offMeshLinks.some((l) => l.kind === 'maha_darwaza_gate'));
  const path = findNavPath(grid, { x: -8, z: -8 }, { x: 8, z: 8 });
  assert.ok(path.length >= 2);

  const steer = computeCrowdSteering(
    { id: 'a1', x: 0, z: 0, vx: 0, vz: 0, maxSpeed: 4, radius: 0.6 },
    { x: 0, z: 10 },
    [{ id: 'a2', x: 0.4, z: 0.1, vx: 0, vz: 0, maxSpeed: 4, radius: 0.6 }]
  );
  assert.ok(steer.vx < 0); // pushes left away from neighbor at x=+0.4
});

test('meshoptimizer adapter generates LOD recipes and clamps active VRAM to budget', () => {
  const recipe = createMeshoptBakeRecipe('fort_masonry', 40000);
  assert.ok(recipe.lodTriangles.LOD1 < recipe.lodTriangles.LOD0);
  assert.ok(recipe.lodTriangles.LOD2 < recipe.lodTriangles.LOD1);
  assert.equal(recipe.vertexCacheEnabled, true);

  const budget = enforceMeshoptVramBudget(
    [
      { id: 'gate', desiredLod: 'LOD0', vramMb: { LOD0: 14, LOD1: 5, LOD2: 2 } },
      { id: 'burj', desiredLod: 'LOD0', vramMb: { LOD0: 12, LOD1: 4, LOD2: 1.5 } },
    ],
    10
  );
  assert.ok(budget.totalUsedMb <= 10);
  assert.ok(budget.decisions.some((d) => d.downgraded));
});

test('Terrain3D adapter selects clipmap rings, evicts distant chunks, and normalizes splats', () => {
  const plan = selectTerrainClipmapChunks(128, 128, ['0_0', '2_2'], 64, 1, 9);
  assert.equal(plan.centerChunkX, 2);
  assert.equal(plan.centerChunkZ, 2);
  assert.ok(plan.evictedKeys.includes('0_0'));
  assert.ok(plan.activeChunks.some((c) => c.key === '2_2' && c.lodRing === 0));

  const splats = sampleTerrainSplatWeights(0, 0, HISTORICAL_FORTS_REGISTRY[0]);
  const sum =
    splats.basaltRock +
    splats.sahyadriGrass +
    splats.lateriteSoil +
    splats.planarRoad +
    splats.coastalSand;
  assert.ok(Math.abs(sum - 1) < 0.02);
});

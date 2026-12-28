/**
 * Unified Single-Runtime Engine Stack Facade for "Chhatrapati: The Swarajya Saga"
 * (A Product of HackifyPro).
 *
 * Enforces ONE primary runtime architecture: Web / TypeScript + Babylon.js v9.40
 * with deterministic WASM-ready physics, animation/IK, navmesh, meshopt LOD, and
 * chunk-streamed terrain contracts — ZERO conflicting Unity/Godot/Unreal runtimes.
 */

export * from './joltPhysicsAdapter';
export * from './ozzAnimationAdapter';
export * from './recastNavAdapter';
export * from './meshoptimizerAdapter';
export * from './terrain3dAdapter';

export interface UnifiedEngineManifest {
  productName: string;
  vendor: string;
  primaryRuntime: 'web_babylon_wasm';
  authoritativeRoleLock: readonly ['vanguard', 'jasoos_scout', 'cliff_climber', 'sea_raider'];
  shivajiIsStrictlyAi: true;
  subsystems: {
    physics: 'jolt_physics_wasm_or_ts_fallback';
    animation: 'ozz_animation_layered_ik';
    navigation: 'recast_detour_tiled_nav';
    meshOptimization: 'meshoptimizer_lod_vram_budget';
    terrain: 'terrain3d_clipmap_splat_streaming';
  };
  offlinePipeline: readonly ['GameFactory-3A', 'scenario-labs/skills', 'meshoptimizer-cli'];
  isolatedEditorBridges: readonly ['godot-ai (disabled)', 'Unity-MCP (disabled)', 'unreal-mcp (disabled)'];
}

export const UNIFIED_ENGINE_MANIFEST: UnifiedEngineManifest = {
  productName: 'Chhatrapati: The Swarajya Saga',
  vendor: 'HackifyPro',
  primaryRuntime: 'web_babylon_wasm',
  authoritativeRoleLock: ['vanguard', 'jasoos_scout', 'cliff_climber', 'sea_raider'],
  shivajiIsStrictlyAi: true,
  subsystems: {
    physics: 'jolt_physics_wasm_or_ts_fallback',
    animation: 'ozz_animation_layered_ik',
    navigation: 'recast_detour_tiled_nav',
    meshOptimization: 'meshoptimizer_lod_vram_budget',
    terrain: 'terrain3d_clipmap_splat_streaming',
  },
  offlinePipeline: ['GameFactory-3A', 'scenario-labs/skills', 'meshoptimizer-cli'],
  isolatedEditorBridges: ['godot-ai (disabled)', 'Unity-MCP (disabled)', 'unreal-mcp (disabled)'],
};

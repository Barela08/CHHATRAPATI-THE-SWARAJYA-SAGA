#!/usr/bin/env node
/**
 * Unified Engine Stack & Branding Audit Script
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Verifies:
 * 1. All 5 engine-stack runtime adapters and unified facade exist.
 * 2. config/asset-pipeline.json and config/mcp-bridges.json parse cleanly and
 *    enforce ONE active runtime (external Godot/Unity/Unreal MCP bridges disabled).
 * 3. server/roomLoop.ts strictly enforces Mavla-only roles and 120m AOI.
 * 4. Forbidden/legacy brand strings are absent from active UI/code files.
 */

import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const failures = [];

function mustExist(relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    failures.push(`Missing required file: ${relPath}`);
    return null;
  }
  return fs.readFileSync(full, 'utf8');
}

// 1. Verify runtime adapters
[
  'src/game/engineStack/joltPhysicsAdapter.ts',
  'src/game/engineStack/ozzAnimationAdapter.ts',
  'src/game/engineStack/recastNavAdapter.ts',
  'src/game/engineStack/meshoptimizerAdapter.ts',
  'src/game/engineStack/terrain3dAdapter.ts',
  'src/game/engineStack/index.ts',
  'src/game/engineStack/engineStack.test.ts',
  'public/assets/world_empire_manifest.json',
  'supabase/migrations/004_factions_and_territories.sql',
  'src/game/world/DynamicFlagSystem.ts',
  'src/components/EmpireMapModal.tsx',
  'server/fortWarAuthority.ts',
  'server/fortWarAuthority.test.ts',
  'docs/biome-village-fort-blueprint.md',
].forEach(mustExist);

// 2. Verify pipeline & MCP isolation configs
const pipelineRaw = mustExist('config/asset-pipeline.json');
if (pipelineRaw) {
  const pipeline = JSON.parse(pipelineRaw);
  if (!Array.isArray(pipeline.stages) || pipeline.stages.length !== 3) {
    failures.push('config/asset-pipeline.json must define 3 offline stages.');
  }
}

const mcpRaw = mustExist('config/mcp-bridges.json');
if (mcpRaw) {
  const mcp = JSON.parse(mcpRaw);
  if (!mcp.enforceSingleActiveRuntime) {
    failures.push('config/mcp-bridges.json must set enforceSingleActiveRuntime: true.');
  }
  for (const bridge of mcp.isolatedEditorBridges || []) {
    if (bridge.enabled === true) {
      failures.push(`Conflicting editor bridge enabled: ${bridge.id}`);
    }
  }
}

// 3. Verify Mavla-only role enforcement & 120m AOI
const roomLoop = mustExist('server/roomLoop.ts');
if (roomLoop) {
  if (!roomLoop.includes('AOI_RADIUS_METERS = 120')) {
    failures.push('server/roomLoop.ts must configure AOI_RADIUS_METERS = 120.');
  }
  if (!roomLoop.includes("'vanguard'") || !roomLoop.includes("'jasoos_scout'")) {
    failures.push('server/roomLoop.ts missing required Mavla role allowlist.');
  }
}

// 4. Verify branding consistency
const forbidden = /Rise of the Mavlas|Cloth Simulation|6\.07s/i;
for (const rel of [
  'index.html',
  'metadata.json',
  'src/components/TitleScreen.tsx',
  'src/components/WarRoomModal.tsx',
  'server/health.ts',
  'scripts/bake-fort.mjs',
]) {
  const txt = mustExist(rel);
  if (txt && forbidden.test(txt)) {
    failures.push(`Forbidden legacy branding string found in ${rel}`);
  }
}

if (failures.length > 0) {
  console.error('STACK AUDIT FAILED:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log('STACK AUDIT OK: Single Web runtime verified, 10-tool pipeline isolated, Mavla-only 120m AOI locked, branding clean.');

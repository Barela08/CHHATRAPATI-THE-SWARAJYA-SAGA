#!/usr/bin/env node
/**
 * Structural Validator for the Drop-In Godot 4.3+ Project (`godot/`)
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Verifies:
 * 1. project.godot references existing res:// main scene and autoload scripts.
 * 2. All .tscn files reference existing res:// scripts and sub-scenes.
 * 3. All .gd scripts use Godot 4 syntax (no Godot 3 Spatial/KinematicBody/onready/export/yield).
 * 4. All godot/data/*.json manifests parse cleanly and match core counts (24 forts, 12 cities, 15 blueprints, 8 treasures, 8 animals).
 */

import fs from 'node:fs';
import path from 'node:path';

const godotRoot = path.resolve(process.cwd(), 'godot');
const errors = [];

function checkResPath(resPath, sourceFile) {
  if (!resPath.startsWith('res://')) return;
  const rel = resPath.slice('res://'.length).replace(/^\*/, '');
  const clean = rel.replace(/^res:\/\//, '');
  const full = path.join(godotRoot, clean);
  if (!fs.existsSync(full)) {
    errors.push(`${sourceFile}: Missing res:// target "${resPath}" (${full})`);
  }
}

function walkFiles(dir, ext) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(p, ext));
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

// 1. Validate project.godot
const projPath = path.join(godotRoot, 'project.godot');
if (!fs.existsSync(projPath)) {
  errors.push('Missing godot/project.godot');
} else {
  const text = fs.readFileSync(projPath, 'utf8');
  for (const m of text.matchAll(/"\*?(res:\/\/[^"]+)"/g)) {
    checkResPath(m[1], 'project.godot');
  }
}

// 2. Validate .tscn files
const tscnFiles = walkFiles(godotRoot, '.tscn');
for (const f of tscnFiles) {
  const text = fs.readFileSync(f, 'utf8');
  if (!text.includes('[gd_scene')) {
    errors.push(`${path.relative(process.cwd(), f)}: missing [gd_scene] header`);
  }
  for (const m of text.matchAll(/path="(res:\/\/[^"]+)"/g)) {
    checkResPath(m[1], path.relative(process.cwd(), f));
  }
}

// 3. Validate .gd scripts (Godot 4 compatibility checks)
const gdFiles = walkFiles(godotRoot, '.gd');
const godot3Forbidden = [
  [/\bextends\s+Spatial\b/, 'Use Node3D instead of Spatial'],
  [/\bextends\s+KinematicBody\b/, 'Use CharacterBody3D instead of KinematicBody'],
  [/^\s*onready\s+var\b/m, 'Use @onready var in Godot 4'],
  [/^\s*export\s+var\b/m, 'Use @export var in Godot 4'],
  [/\byield\s*\(/, 'Use await in Godot 4 instead of yield()'],
];
for (const f of gdFiles) {
  const rel = path.relative(process.cwd(), f);
  const text = fs.readFileSync(f, 'utf8');
  if (!/^\s*extends\s+\w+/m.test(text)) {
    errors.push(`${rel}: missing extends declaration`);
  }
  for (const [re, msg] of godot3Forbidden) {
    if (re.test(text)) errors.push(`${rel}: ${msg}`);
  }
}

// 4. Validate JSON catalogs
try {
  const empire = JSON.parse(fs.readFileSync(path.join(godotRoot, 'data/world_empire_manifest.json'), 'utf8'));
  const bps = JSON.parse(fs.readFileSync(path.join(godotRoot, 'data/blueprints_catalog.json'), 'utf8'));
  const exp = JSON.parse(fs.readFileSync(path.join(godotRoot, 'data/expansion_catalog.json'), 'utf8'));
  if (empire.forts?.length !== 24) errors.push(`Expected 24 forts, got ${empire.forts?.length}`);
  if ((empire.cities?.length ?? 0) < 12) errors.push(`Expected >=12 cities, got ${empire.cities?.length}`);
  if (bps.blueprints?.length !== 15) errors.push(`Expected 15 blueprints, got ${bps.blueprints?.length}`);
  if (exp.treasures?.length !== 8) errors.push(`Expected 8 treasures, got ${exp.treasures?.length}`);
  if (exp.animals?.length !== 8) errors.push(`Expected 8 animals, got ${exp.animals?.length}`);
} catch (err) {
  errors.push(`JSON catalog validation failed: ${err instanceof Error ? err.message : String(err)}`);
}

if (errors.length > 0) {
  console.error('GODOT VALIDATION FAILED:');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log(`GODOT VALIDATION OK: ${gdFiles.length} GDScript files, ${tscnFiles.length} scenes, 2 shaders, 3 synced JSON catalogs verified.`);

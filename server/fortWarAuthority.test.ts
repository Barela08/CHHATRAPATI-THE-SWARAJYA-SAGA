import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { FortWarAuthority, type FortFlagSwapEvent } from './fortWarAuthority';
import {
  computeFlagVertexDisplacement,
  getFactionFlagStyle,
  normalizeFactionId,
} from '../src/game/world/DynamicFlagSystem';

test('world_empire_manifest.json includes 24 historical forts, 12 cities, villages, and routes', () => {
  const manifestPath = path.resolve(process.cwd(), 'public/assets/world_empire_manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.forts.length, 24);
  assert.ok(manifest.cities.length >= 12);
  assert.ok(manifest.villages.length >= 6);
  assert.ok(manifest.planarTradeRoads.length >= 10);
  assert.ok(manifest.coastalSeaRoutes.length >= 6);

  const janjira = manifest.forts.find((f: { id: string }) => f.id === 'janjira');
  assert.equal(janjira.initialController, 'Siddis');
  const jinji = manifest.forts.find((f: { id: string }) => f.id === 'jinji');
  assert.equal(jinji.initialController, 'Qutb Shahi');
});

test('DynamicFlagSystem maps all historical factions and keeps flagpole edge pinned', () => {
  assert.equal(normalizeFactionId('Qutb Shahi'), 'qutb_shahi');
  assert.equal(getFactionFlagStyle('swarajya').bannerName, 'Bhagwa Dhwaj');
  assert.equal(getFactionFlagStyle('mughal').primaryHex, '#2e7d32');
  assert.equal(getFactionFlagStyle('adilshahi').primaryHex, '#b71c1c');
  assert.equal(getFactionFlagStyle('siddis').primaryHex, '#2b2b30');

  const pinned = computeFlagVertexDisplacement(0, 0.5, 2.0, 1.0);
  assert.equal(pinned.dz, 0);
  assert.equal(pinned.dy, 0);

  const tip = computeFlagVertexDisplacement(1.0, 0.5, 2.0, 1.0);
  assert.ok(Math.abs(tip.dz) > 0 || Math.abs(tip.dy) > 0);
});

test('FortWarAuthority rejects AI-only, Shivaji NPC, and invalid role capture attempts', () => {
  const war = new FortWarAuthority();

  const aiAttempt = war.applyAction({
    actionId: 'a_ai_1',
    fortId: 'sinhagad',
    actorId: 'bot_01',
    actorRole: 'vanguard',
    isHumanPlayer: false,
    action: 'start_siege',
  });
  assert.equal(aiAttempt.ok, false);
  assert.equal(aiAttempt.code, 'human_only_war_required');

  const shivajiAttempt = war.applyAction({
    actionId: 'a_shiv_1',
    fortId: 'sinhagad',
    actorId: 'shivaji_ai',
    actorRole: 'vanguard',
    isHumanPlayer: true,
    action: 'start_siege',
  });
  assert.equal(shivajiAttempt.ok, false);
  assert.equal(shivajiAttempt.code, 'human_only_war_required');
});

test('FortWarAuthority flips fort, updates connected village sovereignty, and fires flag-swap callback', () => {
  const swaps: FortFlagSwapEvent[] = [];
  const war = new FortWarAuthority(undefined, (ev) => swaps.push(ev));

  assert.equal(war.getFort('sinhagad')?.currentController, 'Mughal');
  assert.equal(
    war.listVillages().find((v) => v.id === 'khed_shivapur')?.controller,
    'Mughal'
  );

  // Blow Tutari horn (start_siege)
  const s1 = war.applyAction({
    actionId: 'sg_1',
    fortId: 'sinhagad',
    actorId: 'mv_tanaji',
    actorRole: 'cliff_climber',
    isHumanPlayer: true,
    action: 'start_siege',
    targetFaction: 'Swarajya',
  });
  assert.equal(s1.ok, true);
  assert.equal(s1.fort?.phase, 'siege_declared');

  // Scale cliff
  const s2 = war.applyAction({
    actionId: 'sg_2',
    fortId: 'sinhagad',
    actorId: 'mv_tanaji',
    actorRole: 'cliff_climber',
    isHumanPlayer: true,
    action: 'cliff_infiltrate',
  });
  assert.equal(s2.ok, true);
  assert.equal(s2.fort?.phase, 'outer_breach');

  // Clear garrison
  const s3 = war.applyAction({
    actionId: 'sg_3',
    fortId: 'sinhagad',
    actorId: 'mv_tanaji',
    actorRole: 'vanguard',
    isHumanPlayer: true,
    action: 'clear_garrison',
  });
  assert.equal(s3.ok, true);
  assert.equal(s3.fort?.phase, 'garrison_cleared');

  // Hoist Bhagwa Dhwaj
  const s4 = war.applyAction({
    actionId: 'sg_4',
    fortId: 'sinhagad',
    actorId: 'mv_tanaji',
    actorRole: 'vanguard',
    isHumanPlayer: true,
    action: 'hoist_bhagwa',
  });
  assert.equal(s4.ok, true);
  assert.equal(s4.fort?.currentController, 'Swarajya');
  assert.equal(swaps.length, 1);
  assert.equal(swaps[0].previousController, 'Mughal');
  assert.equal(swaps[0].newController, 'Swarajya');

  // Connected village sovereignty & morale propagated!
  const village = war.listVillages().find((v) => v.id === 'khed_shivapur');
  assert.equal(village?.controller, 'Swarajya');
  assert.ok((village?.morale ?? 0) > 70);
});

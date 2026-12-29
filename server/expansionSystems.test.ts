import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ExpansionAuthority } from './expansionAuthority';
import {
  computeStorageWeightKg,
  distributeLootFairly,
  isEligibleMilitaryLootSource,
} from '../src/game/expansionSystems';

function tempExpPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarajya-exp-'));
  return path.join(dir, 'expansion.snapshot.json');
}

test('Military loot rules reject civilian homes and fairly split spoils across co-op squad', () => {
  assert.equal(isEligibleMilitaryLootSource('civilian_home'), false);
  assert.equal(isEligibleMilitaryLootSource('village_house'), false);
  assert.equal(isEligibleMilitaryLootSource('military_spoil'), true);
  assert.equal(isEligibleMilitaryLootSource('fort_treasury'), true);

  const civilianAttempt = distributeLootFairly({
    sourceKind: 'civilian_home',
    participantIds: ['p1', 'p2'],
    totalMoney: 500,
    items: { silver_rupee: 10 },
  });
  assert.equal(civilianAttempt.ok, false);

  const fair = distributeLootFairly({
    sourceKind: 'fort_treasury',
    participantIds: ['mv_a', 'mv_b', 'mv_c'],
    totalMoney: 601,
    items: { swarajya_hon: 7, pearl_necklace: 1 },
  });
  assert.equal(fair.ok, true);
  assert.equal(fair.shares.length, 3);
  const sumMoney = fair.shares.reduce((s, sh) => s + sh.money, 0);
  const sumHon = fair.shares.reduce((s, sh) => s + (sh.items.swarajya_hon || 0), 0);
  assert.equal(sumMoney, 601);
  assert.equal(sumHon, 7);
});

test('Destructible siege gates take cannon damage, repair, and persist across restart', () => {
  const snap = tempExpPath();
  try {
    const e1 = new ExpansionAuthority({ snapshotPath: snap });
    const hit1 = e1.fireCannonAtStructure({ structureId: 'sinhagad_outer_gate', weaponKind: 'cannon' });
    assert.equal(hit1.ok, true);
    assert.equal(hit1.structure?.hp, 305);

    // Breach completely
    e1.fireCannonAtStructure({ structureId: 'sinhagad_outer_gate', weaponKind: 'cannon' });
    e1.fireCannonAtStructure({ structureId: 'sinhagad_outer_gate', weaponKind: 'cannon' });
    e1.fireCannonAtStructure({ structureId: 'sinhagad_outer_gate', weaponKind: 'cannon' });
    const breached = e1.fireCannonAtStructure({ structureId: 'sinhagad_outer_gate', weaponKind: 'cannon' });
    assert.equal(breached.structure?.isDestroyed, true);
    assert.equal(breached.structure?.hp, 0);

    // Reload from disk -> breached gate persists!
    const e2 = new ExpansionAuthority({ snapshotPath: snap });
    const reloaded = e2.getState('sinhagad').structures.find((s) => s.structureId === 'sinhagad_outer_gate');
    assert.equal(reloaded?.isDestroyed, true);

    // Repair restores HP
    const rep = e2.repairStructure({ structureId: 'sinhagad_outer_gate' });
    assert.equal(rep.ok, true);
    assert.equal(rep.structure?.isDestroyed, false);
    assert.ok((rep.structure?.hp ?? 0) > 0);
  } finally {
    fs.rmSync(path.dirname(snap), { recursive: true, force: true });
  }
});

test('Warehouses enforce weight capacity and prevent duplicate loot claims', () => {
  const exp = new ExpansionAuthority({ snapshotPath: null });
  const c1 = exp.claimMilitaryLoot({
    claimKey: 'raid_crate_1',
    fortId: 'sinhagad',
    sourceKind: 'military_spoil',
    participantIds: ['mv_p1', 'mv_p2'],
  });
  assert.equal(c1.ok, true);

  // Duplicate claim rejected
  const dup = exp.claimMilitaryLoot({
    claimKey: 'raid_crate_1',
    fortId: 'sinhagad',
    sourceKind: 'military_spoil',
    participantIds: ['mv_p1'],
  });
  assert.equal(dup.ok, false);

  // Civilian source rejected
  const civ = exp.claimMilitaryLoot({
    claimKey: 'bad_civ_1',
    fortId: 'sinhagad',
    sourceKind: 'civilian_home',
    participantIds: ['mv_p1'],
  });
  assert.equal(civ.ok, false);

  // Valid transfer from personal -> fort warehouse
  const tx = exp.transferWarehouseItem({
    fromStorageId: 'wh_personal_mv_p1',
    toStorageId: 'wh_raigad_fort',
    itemKey: 'silver_rupee',
    qty: 1,
  });
  assert.equal(tx.ok, true);
  assert.ok(computeStorageWeightKg(tx.to!.items) > 0);
});

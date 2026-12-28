import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMissionScore,
  computeSafeCameraDistance,
  evaluateEnemyAiPolicy,
  expDampFactor,
  getTerrainHeight,
  normalizeAngleDiff,
  resolveCircleObstacles,
  resolveCombatHit,
} from './rules';

test('terrain height elevates smoothly onto the South Darbar terrace', () => {
  const courtyard = getTerrainHeight(0, 0);
  const rampMid = getTerrainHeight(0, -14.6);
  const terrace = getTerrainHeight(0, -20.0);

  assert.ok(Math.abs(courtyard) < 0.05, 'center courtyard should be near y=0');
  assert.ok(rampMid > courtyard && rampMid < terrace, 'ramp should smoothly connect courtyard and terrace');
  assert.equal(terrace, 1.35);
});

test('collision solver prevents walking through Maha Darwaza bastions while leaving gateway open', () => {
  // Blocked by west bastion wall
  const blocked = resolveCircleObstacles(-6.0, 22.0, 0, 0.55);
  assert.equal(blocked.collided, true);
  assert.ok(blocked.z <= 21.5 - 0.5, 'should push player south of bastion face');

  // Open center archway between -4.2 and +4.2
  const open = resolveCircleObstacles(0, 22.2, 0, 0.55);
  assert.equal(open.collided, false);
});

test('camera pull-in shortens distance when blocked by outer curtain wall', () => {
  const safeDist = computeSafeCameraDistance(22.0, 2.5, 0, 1, 0, 0, 7.5);
  assert.ok(safeDist < 7.5, 'camera must pull in before east wall at x=25.5');
  assert.ok(safeDist >= 2.0, 'camera should preserve minimum distance');
});

test('combat resolution handles timed parry, normal block, guard break, and dodge iframe', () => {
  const parry = resolveCombatHit({
    baseDamage: 20,
    defenderBlocking: true,
    defenderBlockElapsedSec: 0.1,
    defenderDodging: false,
    defenderStamina: 60,
    angleDiffRad: 0.15,
  });
  assert.equal(parry.parried, true);
  assert.equal(parry.hpDamage, 0);

  const block = resolveCombatHit({
    baseDamage: 20,
    defenderBlocking: true,
    defenderBlockElapsedSec: 0.7,
    defenderDodging: false,
    defenderStamina: 60,
    angleDiffRad: 0.2,
  });
  assert.equal(block.blocked, true);
  assert.equal(block.parried, false);
  assert.ok(block.hpDamage < 20);

  const guardBreak = resolveCombatHit({
    baseDamage: 20,
    defenderBlocking: true,
    defenderBlockElapsedSec: 0.7,
    defenderDodging: false,
    defenderStamina: 5,
    angleDiffRad: 0.2,
  });
  assert.equal(guardBreak.guardBroken, true);

  const dodge = resolveCombatHit({
    baseDamage: 20,
    defenderBlocking: false,
    defenderBlockElapsedSec: 0,
    defenderDodging: true,
    defenderStamina: 50,
    angleDiffRad: 0,
  });
  assert.equal(dodge.evaded, true);
  assert.equal(dodge.hpDamage, 0);
});

test('enemy archetypes exhibit distinct tactical behaviors', () => {
  const swordsmanApproach = evaluateEnemyAiPolicy({
    archetype: 'swordsman',
    state: 'approach',
    distanceToPlayer: 5.0,
    hasAttackToken: false,
    stateTimerSec: 0.5,
    strafeSign: 1,
  });
  assert.equal(swordsmanApproach.nextState, 'approach');
  assert.equal(swordsmanApproach.moveForward, 1.0);

  const spearmanOrbit = evaluateEnemyAiPolicy({
    archetype: 'spearman',
    state: 'circle',
    distanceToPlayer: 5.0,
    hasAttackToken: false,
    stateTimerSec: 0.5,
    strafeSign: 1,
  });
  assert.equal(spearmanOrbit.nextState, 'circle');
  assert.ok(spearmanOrbit.moveStrafe > 0.7, 'spearman should flank/orbit aggressively');

  const strike = evaluateEnemyAiPolicy({
    archetype: 'shieldbearer',
    state: 'windup',
    distanceToPlayer: 2.0,
    hasAttackToken: true,
    stateTimerSec: 0.8,
    strafeSign: -1,
  });
  assert.equal(strike.nextState, 'attack');
  assert.equal(strike.dealStrike, true);
});

test('scoring ranks victories and handles angle/damping helpers safely', () => {
  const sRank = computeMissionScore({
    baseKillScore: 1100,
    parries: 3,
    damageTaken: 10,
    elapsedSec: 42,
    victory: true,
  });
  assert.equal(sRank.rank, 'S');
  assert.ok(sRank.totalScore > 1450);

  const defeat = computeMissionScore({
    baseKillScore: 300,
    parries: 0,
    damageTaken: 100,
    elapsedSec: 30,
    victory: false,
  });
  assert.equal(defeat.rank, 'C');

  assert.ok(Math.abs(normalizeAngleDiff(Math.PI * 3) - Math.PI) < 1e-6);
  const k = expDampFactor(10, 0.016);
  assert.ok(k > 0 && k < 1);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CROUCH_SPEED_FACTOR,
  computeCrouchStealthVisibility,
  computeStealthCrouchFactor,
  getDirectionalAttackSpec,
  resolveSwingDirectionFromDelta,
  sanitizeNetworkSwingDir,
} from './directionalCombat';
import { AOI_RADIUS_METERS, sanitizeSwingDir } from '../../server/roomLoop';

test('resolveSwingDirectionFromDelta respects deadzone and preserves fallback', () => {
  assert.equal(resolveSwingDirectionFromDelta(1, -1, 'left'), 'left');
  assert.equal(resolveSwingDirectionFromDelta(0, 0, 'overhead'), 'overhead');
  assert.equal(resolveSwingDirectionFromDelta(3, 3, 'thrust'), 'thrust');
});

test('resolveSwingDirectionFromDelta maps horizontal and vertical drags accurately', () => {
  assert.equal(resolveSwingDirectionFromDelta(-18, 2, 'right'), 'left');
  assert.equal(resolveSwingDirectionFromDelta(22, -3, 'left'), 'right');
  assert.equal(resolveSwingDirectionFromDelta(2, -20, 'right'), 'overhead');
  assert.equal(resolveSwingDirectionFromDelta(-1, 24, 'right'), 'thrust');
});

test('getDirectionalAttackSpec gives distinct overhead cleave power and thrust reach', () => {
  const left = getDirectionalAttackSpec('left');
  const right = getDirectionalAttackSpec('right');
  const overhead = getDirectionalAttackSpec('overhead');
  const thrust = getDirectionalAttackSpec('thrust');

  assert.equal(left.dir, 'left');
  assert.equal(right.dir, 'right');
  assert.ok(overhead.damageMultiplier > right.damageMultiplier);
  assert.ok(overhead.shieldBreakBonus > 0);
  assert.ok(thrust.reachMultiplier > left.reachMultiplier);
  assert.ok(thrust.lungeSpeed > overhead.lungeSpeed);
});

test('sanitizeNetworkSwingDir rejects unknown or malformed network payloads', () => {
  assert.equal(sanitizeNetworkSwingDir('left'), 'left');
  assert.equal(sanitizeNetworkSwingDir('OVERHEAD'), 'overhead');
  assert.equal(sanitizeNetworkSwingDir('none'), 'none');
  assert.equal(sanitizeNetworkSwingDir('spin_hack'), 'none');
  assert.equal(sanitizeNetworkSwingDir(null), 'none');
  assert.equal(sanitizeNetworkSwingDir(42), 'none');
});

test('computeStealthCrouchFactor slows crouched movement and clears on sprint', () => {
  assert.equal(computeStealthCrouchFactor(true, false), CROUCH_SPEED_FACTOR);
  assert.equal(computeStealthCrouchFactor(true, true), 1.0);
  assert.equal(computeStealthCrouchFactor(false, false), 1.0);
  assert.ok(computeCrouchStealthVisibility(true, false) < 0.7);
  assert.equal(computeCrouchStealthVisibility(true, true), 1.0);
});

test('server AOI radius is 120m and swingDir sanitizer matches PRD v2.0 contract', () => {
  assert.equal(AOI_RADIUS_METERS, 120);
  assert.equal(sanitizeSwingDir('thrust'), 'thrust');
  assert.equal(sanitizeSwingDir('left'), 'left');
  assert.equal(sanitizeSwingDir('invalid_dir'), 'none');
  assert.equal(sanitizeSwingDir(undefined), 'none');
});

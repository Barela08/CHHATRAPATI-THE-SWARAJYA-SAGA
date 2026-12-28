import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  IKController,
  computeSlopeFootAngles,
  solveTwoBoneLegIK,
} from './engine/IKController';
import { StealthSystem } from './systems/StealthSystem';
import { mapToNetworkMavlaRole } from '../net/SocketClient';
import { isValidMavlaRole, normalizeSlopeNormal } from '../../server/roomLoop';
import {
  resetWebhookDedupeStoreForTests,
  verifyWebhookRequest,
} from '../../server/webhooks';

test('IKController grounds dual feet cleanly and never hyperextends knees', () => {
  const flatAngles = computeSlopeFootAngles({ x: 0, y: 1, z: 0 }, 0);
  assert.equal(flatAngles.pitchRad, 0);
  assert.equal(flatAngles.rollRad, 0);

  const slopedAngles = computeSlopeFootAngles({ x: 0, y: 0.85, z: 0.5 }, 0);
  assert.ok(slopedAngles.pitchRad > 0.3);

  const far = solveTwoBoneLegIK({ x: 0, y: -2.0, z: 0 }, { x: 0, y: 1, z: 0 }, 0);
  assert.equal(far.clamped, true);
  assert.ok(far.kneeBendRad >= 0);

  const ik = new IKController();
  const pose = ik.solveDualFootPose({
    rootY: 0,
    leftGroundY: -0.22,
    rightGroundY: 0.14,
    leftNormal: { x: 0, y: 0.96, z: 0.28 },
    rightNormal: { x: 0.15, y: 0.98, z: 0 },
    yawRad: 0,
    dtSec: 0.1,
  });
  assert.ok(pose.pelvisOffsetY < 0);
  assert.ok(pose.leftLeg.kneeBendRad >= 0);
  assert.ok(pose.rightLeg.kneeBendRad >= 0);
});

test('StealthSystem applies disguise & jasoos_scout multipliers and delivers pigeon intel', () => {
  let deliveredCount = 0;
  const sys = new StealthSystem({
    initialDisguise: 'merchant',
    role: 'jasoos_scout',
    onIntelDelivered: () => {
      deliveredCount += 1;
    },
  });

  const observer = {
    id: 'gate_watch',
    x: 0,
    z: 0,
    yaw: 0,
    visionRange: 20,
    visionHalfAngleRad: 0.65,
    disguisePenetration: 1.0,
  };

  sys.step({ x: 0, z: 12, isCrouching: true, isSprinting: false }, [observer], 0.2, true);
  const report = sys.triggerPigeonIntel('sinhagad', 'hidden_tunnel');
  assert.ok(report !== null);
  // Second pigeon while airborne is blocked
  assert.equal(sys.triggerPigeonIntel('sinhagad', 'patrol_timings'), null);

  // Advance flight time past 4.5s
  for (let i = 0; i < 25; i++) {
    sys.step({ x: 0, z: 30, isCrouching: true, isSprinting: false }, [observer], 0.2, false);
  }
  assert.equal(deliveredCount, 1);
  assert.equal(sys.getSnapshot().intelCount, 1);
});

test('roomLoop strictly enforces Mavla-only roles and normalizes slope normals', () => {
  assert.equal(isValidMavlaRole('vanguard'), true);
  assert.equal(isValidMavlaRole('jasoos_scout'), true);
  assert.equal(isValidMavlaRole('cliff_climber'), true);
  assert.equal(isValidMavlaRole('sea_raider'), true);
  assert.equal(isValidMavlaRole('shivaji_maharaj'), false);
  assert.equal(isValidMavlaRole('admin'), false);

  assert.equal(mapToNetworkMavlaRole('jasoos'), 'jasoos_scout');
  assert.equal(mapToNetworkMavlaRole('climber'), 'cliff_climber');
  assert.equal(mapToNetworkMavlaRole('raider'), 'sea_raider');

  const norm = normalizeSlopeNormal({ x: 0, y: 3, z: 4 });
  assert.ok(Math.abs(Math.hypot(norm.x, norm.y, norm.z) - 1) < 0.01);
});

test('webhooks.ts verifies HMAC-SHA256, rejects stale timestamps, and blocks duplicate replays', () => {
  resetWebhookDedupeStoreForTests();
  const secret = 'test_secret_swarajya';
  const now = 1_800_000_000;
  const body = Buffer.from(JSON.stringify({ kind: 'match_completed', score: 420 }));
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${now}.`)
    .update(body)
    .digest('hex');

  const ok = verifyWebhookRequest(body, String(now), `sha256=${sig}`, 'evt_101', secret, now);
  assert.equal(ok.ok, true);

  // Replay with same eventId rejected with 409
  const replay = verifyWebhookRequest(body, String(now), `sha256=${sig}`, 'evt_101', secret, now);
  assert.equal(replay.ok, false);
  if (!replay.ok) assert.equal(replay.status, 409);

  // Stale timestamp rejected with 401
  const stale = verifyWebhookRequest(body, String(now - 900), `sha256=${sig}`, 'evt_102', secret, now);
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.status, 401);
});

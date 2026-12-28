import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { planFortStreaming, selectLodTier } from './fortLoader';
import {
  computeSlopeFootIk,
  reconcilePredictedState,
  sampleLagCompensatedPosition,
  selectMultiplayerTransport,
  stepPredictedPosition,
} from './networkSync';
import { evaluateGrassMask } from './shaders/grassContract';
import { evaluateCommanderDirective } from './shivajiAI';
import {
  dispatchPigeonIntel,
  evaluateStealthTick,
  isPointInVisionCone,
} from './stealthSystem';
import {
  HISTORICAL_FORTS_REGISTRY,
  getFortById,
  sampleFortTerrainHeight,
  sampleTerrainSlope,
} from './terrainGen';
import {
  canRedo,
  canUndo,
  createUndoStack,
  pushUndoState,
  redoState,
  undoState,
} from './undoStack';
import { validateIncomingBridgeMessage } from '../services/postMessageBridge';
import { verifyWebhookSignature } from '../../server';

test('terrainGen is deterministic and flattens planar roads across mountain passes', () => {
  const shivneri = getFortById('shivneri');
  const h1 = sampleFortTerrainHeight(shivneri, 0, 40);
  const h2 = sampleFortTerrainHeight(shivneri, 0, 40);
  assert.equal(h1, h2);
  // Center of Shivneri north planar road should equal targetElevation (-2.0)
  assert.equal(h1, -2.0);
  // Slope in central courtyard should stay near flat
  assert.ok(sampleTerrainSlope(shivneri, 0, 0) < 0.05);
  // Registry includes both Hill (giri_durg) and Sea (jala_durg) forts
  assert.ok(HISTORICAL_FORTS_REGISTRY.some((f) => f.category === 'giri_durg'));
  assert.ok(HISTORICAL_FORTS_REGISTRY.some((f) => f.category === 'jala_durg'));
});

test('stealthSystem enforces vision cones, disguise concealment, and pigeon intel', () => {
  const obs = {
    id: 'g1',
    x: 0,
    z: 0,
    yaw: 0,
    visionRange: 20,
    visionHalfAngleRad: 0.6,
    disguisePenetration: 1.0,
  };
  assert.equal(isPointInVisionCone(obs, 0, 10).inCone, true);
  assert.equal(isPointInVisionCone(obs, 0, -10).inCone, false);

  const bareTick = evaluateStealthTick(
    0,
    { x: 0, z: 8, isCrouching: false, isSprinting: false, disguise: 'none', roleStealthMultiplier: 1 },
    [obs],
    1.5,
    true
  );
  const disguisedTick = evaluateStealthTick(
    0,
    { x: 0, z: 8, isCrouching: true, isSprinting: false, disguise: 'enemy_guard', roleStealthMultiplier: 1.5 },
    [obs],
    1.5,
    true
  );
  assert.ok(disguisedTick.suspicion < bareTick.suspicion);
  const intel = dispatchPigeonIntel('sinhagad', 'hidden_tunnel', 22.4);
  assert.equal(intel.deliveredViaPigeon, true);
});

test('shivajiAI issues tactical directives strictly as non-fabricated gameplay cues', () => {
  const victory = evaluateCommanderDirective({
    fortCategory: 'giri_durg',
    formation: 'shield_wall',
    mavlaHpRatio: 0.9,
    enemiesRemaining: 0,
    wave: 2,
    stealthAlert: 'unaware',
    intelReports: [],
  });
  assert.equal(victory.orderId, 'victory_salute');
  assert.equal(victory.isHistoricalQuote, false);

  const rally = evaluateCommanderDirective({
    fortCategory: 'giri_durg',
    formation: 'shield_wall',
    mavlaHpRatio: 0.2,
    enemiesRemaining: 3,
    wave: 1,
    stealthAlert: 'compromised',
    intelReports: [],
  });
  assert.equal(rally.orderId, 'rally_mavlas');

  const intel = dispatchPigeonIntel('torna', 'hidden_tunnel', 10);
  const climb = evaluateCommanderDirective({
    fortCategory: 'giri_durg',
    formation: 'shield_wall',
    mavlaHpRatio: 0.9,
    enemiesRemaining: 4,
    wave: 1,
    stealthAlert: 'unaware',
    intelReports: [intel],
  });
  assert.equal(climb.orderId, 'scale_cliffs');
});

test('undoStack supports push, dedupe, undo, redo, and bounded history', () => {
  let s = createUndoStack({ role: 'vanguard' }, 3);
  assert.equal(canUndo(s), false);
  s = pushUndoState(s, { role: 'vanguard' }); // duplicate skipped
  assert.equal(s.past.length, 0);

  s = pushUndoState(s, { role: 'jasoos' });
  s = pushUndoState(s, { role: 'climber' });
  s = pushUndoState(s, { role: 'raider' });
  s = pushUndoState(s, { role: 'vanguard' });
  assert.equal(s.past.length, 3);
  assert.equal(canUndo(s), true);

  s = undoState(s);
  assert.equal(s.present.role, 'raider');
  assert.equal(canRedo(s), true);

  s = redoState(s);
  assert.equal(s.present.role, 'vanguard');
});

test('fortLoader chooses LODs, downgrades under VRAM budget, and falls back without CDN', () => {
  assert.equal(selectLodTier(10, 'high'), 'LOD0');
  assert.equal(selectLodTier(50, 'high'), 'LOD1');
  assert.equal(selectLodTier(200, 'low'), 'CULLED');

  const plan = planFortStreaming('shivneri', 0, 20, 'high', 20);
  assert.equal(plan.cdnConfigured, false);
  assert.ok(plan.totalEstimatedVramMb <= 20);
  assert.ok(plan.decisions.every((d) => d.source === 'procedural_fallback'));
});

test('networkSync reconciles predictions, interpolates lag comp, and clamps IK feet', () => {
  const step1 = stepPredictedPosition({ x: 0, z: 0 }, { seq: 1, moveX: 0, moveZ: 1, dtSec: 0.05, speed: 10 });
  assert.equal(step1.z, 0.5);

  const reconciled = reconcilePredictedState(
    { x: 0, z: 0.5, lastAckInputSeq: 1 },
    [
      { seq: 1, moveX: 0, moveZ: 1, dtSec: 0.05, speed: 10 },
      { seq: 2, moveX: 1, moveZ: 0, dtSec: 0.05, speed: 10 },
    ]
  );
  assert.equal(reconciled.x, 0.5);
  assert.equal(reconciled.z, 0.5);
  assert.equal(reconciled.remainingInputs.length, 1);

  const lagSample = sampleLagCompensatedPosition(
    [
      { serverTimestampMs: 1000, x: 0, y: 0, z: 0 },
      { serverTimestampMs: 1100, x: 10, y: 0, z: 0 },
    ],
    1050
  );
  assert.equal(lagSample?.x, 5);

  const ik = computeSlopeFootIk(0.9, -0.8, 0);
  assert.ok(ik.leftFootOffsetY <= 0.45);
  assert.ok(ik.pelvisOffsetY >= -0.45);

  assert.equal(selectMultiplayerTransport(false, true).selected, 'offline_local');
  assert.equal(selectMultiplayerTransport(true, true).selected, 'webrtc_datachannel');
  assert.equal(selectMultiplayerTransport(true, false).selected, 'websocket');
});

test('grassContract masks out steep slopes and planar roads', () => {
  assert.equal(evaluateGrassMask(0.05, 10, 48, true), 0);
  assert.equal(evaluateGrassMask(0.45, 10, 48, false), 0);
  assert.equal(evaluateGrassMask(0.05, 60, 48, false), 0);
  assert.ok(evaluateGrassMask(0.05, 10, 48, false) > 0.7);
});

test('postMessageBridge enforces strict origin allowlist and schema limits', () => {
  const allowed = ['https://swarajya.example.com'];
  const badOrigin = validateIncomingBridgeMessage(
    'https://evil.example.com',
    { channel: 'swarajya.bridge.v1', type: 'SWARAJYA_PING' },
    allowed
  );
  assert.equal(badOrigin.valid, false);

  const good = validateIncomingBridgeMessage(
    'https://swarajya.example.com',
    { channel: 'swarajya.bridge.v1', type: 'SWARAJYA_SET_LANG', payload: { lang: 'mr' } },
    allowed
  );
  assert.equal(good.valid, true);

  const badValue = validateIncomingBridgeMessage(
    'https://swarajya.example.com',
    { channel: 'swarajya.bridge.v1', type: 'SWARAJYA_SET_LANG', payload: { nested: {} } },
    allowed
  );
  assert.equal(badValue.valid, false);
});

test('verifyWebhookSignature validates timing-safe HMAC-SHA256 and blocks replay', () => {
  const secret = 'test_webhook_secret_key_for_unit_tests';
  const raw = Buffer.from(JSON.stringify({ event: 'mission_settled' }));
  const now = 1_800_000_000;
  const sigHex = crypto
    .createHmac('sha256', secret)
    .update(`${now}.`)
    .update(raw)
    .digest('hex');

  assert.equal(
    verifyWebhookSignature(raw, String(now), `sha256=${sigHex}`, secret, now).ok,
    true
  );
  assert.equal(
    verifyWebhookSignature(raw, String(now - 999), `sha256=${sigHex}`, secret, now).ok,
    false
  );
  assert.equal(
    verifyWebhookSignature(Buffer.from('tampered'), String(now), `sha256=${sigHex}`, secret, now).ok,
    false
  );
});

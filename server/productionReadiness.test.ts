import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { WebSocket } from 'ws';
import {
  issueSignedGuestToken,
  verifyFirebaseIdToken,
  verifySignedGuestToken,
} from './auth';
import {
  FortWarAuthority,
  computeArmyMarchSpeedKmh,
  haversineDistanceKm,
} from './fortWarAuthority';
import { SlidingWindowRateLimiter } from './rateLimit';
import { WorldPersistenceStore } from './supabaseStore';
import { createAppServer } from '../server';

function makeTempSnapshotPath(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  return path.join(dir, 'world_state.snapshot.json');
}

function makeSignedRs256Jwt(
  payload: Record<string, unknown>,
  privateKeyPem: string,
  kid: string
): string {
  const b64u = (buf: Buffer) =>
    buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const header = b64u(Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid })));
  const body = b64u(Buffer.from(JSON.stringify(payload)));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${body}`);
  signer.end();
  const sig = b64u(signer.sign(privateKeyPem));
  return `${header}.${body}.${sig}`;
}

test('Cross-restart persistence: Sinhagad capture, Khed Shivapur update, conquest history, and idempotency survive reload', () => {
  const snapPath = makeTempSnapshotPath('swarajya-persist-');
  try {
    const store1 = new WorldPersistenceStore({ forceMode: 'local_disk_fallback', snapshotPath: snapPath });
    const war1 = new FortWarAuthority(undefined, undefined, { store: store1 });

    assert.equal(war1.getFort('sinhagad')?.currentController, 'Mughal');

    assert.equal(
      war1.applyAction({
        actionId: 'p_sg_1',
        fortId: 'sinhagad',
        actorId: 'mv_tanaji_01',
        actorDisplayName: 'Tanaji Malusare',
        actorRole: 'cliff_climber',
        isHumanPlayer: true,
        action: 'start_siege',
        targetFaction: 'Swarajya',
      }).ok,
      true
    );
    assert.equal(
      war1.applyAction({
        actionId: 'p_sg_2',
        fortId: 'sinhagad',
        actorId: 'mv_tanaji_01',
        actorRole: 'cliff_climber',
        isHumanPlayer: true,
        action: 'cliff_infiltrate',
      }).ok,
      true
    );
    assert.equal(
      war1.applyAction({
        actionId: 'p_sg_3',
        fortId: 'sinhagad',
        actorId: 'mv_tanaji_01',
        actorRole: 'vanguard',
        isHumanPlayer: true,
        action: 'clear_garrison',
      }).ok,
      true
    );
    const cap = war1.applyAction({
      actionId: 'p_sg_4',
      fortId: 'sinhagad',
      actorId: 'mv_tanaji_01',
      actorDisplayName: 'Tanaji Malusare',
      actorRole: 'vanguard',
      isHumanPlayer: true,
      action: 'hoist_bhagwa',
    });
    assert.equal(cap.ok, true);
    assert.equal(cap.conquestEvent?.previousController, 'Mughal');
    assert.equal(cap.conquestEvent?.newController, 'Swarajya');

    const countsBefore = war1.getFactionCounts();

    // Simulate FULL server restart with a brand new FortWarAuthority reading from disk
    const store2 = new WorldPersistenceStore({ forceMode: 'local_disk_fallback', snapshotPath: snapPath });
    const war2 = new FortWarAuthority(undefined, undefined, { store: store2 });

    assert.equal(war2.getFort('sinhagad')?.currentController, 'Swarajya');
    assert.equal(
      war2.listVillages().find((v) => v.id === 'khed_shivapur')?.controller,
      'Swarajya'
    );
    assert.deepEqual(war2.getFactionCounts(), countsBefore);
    assert.equal(war2.getConquestHistory(10).length, 1);
    assert.equal(war2.getConquestHistory(10)[0].fortId, 'sinhagad');

    // Duplicate action ID replay across restart MUST be rejected
    const replay = war2.applyAction({
      actionId: 'p_sg_4',
      fortId: 'sinhagad',
      actorId: 'mv_attacker',
      actorRole: 'vanguard',
      isHumanPlayer: true,
      action: 'hoist_bhagwa',
    });
    assert.equal(replay.ok, false);
    assert.equal(replay.code, 'duplicate_action');
  } finally {
    fs.rmSync(path.dirname(snapPath), { recursive: true, force: true });
  }
});

test('Simultaneous siege attempts are blocked with siege_already_active', () => {
  const war = new FortWarAuthority();
  const p1 = war.applyAction({
    actionId: 'sim_1',
    fortId: 'purandar',
    actorId: 'mv_player_a',
    actorRole: 'vanguard',
    isHumanPlayer: true,
    action: 'start_siege',
    targetFaction: 'Swarajya',
  });
  assert.equal(p1.ok, true);

  const p2 = war.applyAction({
    actionId: 'sim_2',
    fortId: 'purandar',
    actorId: 'mv_player_b',
    actorRole: 'jasoos_scout',
    isHumanPlayer: true,
    action: 'start_siege',
    targetFaction: 'Swarajya',
  });
  assert.equal(p2.ok, false);
  assert.equal(p2.code, 'siege_already_active');
});

test('Army recruitment, dispatch, Haversine distance, weather speed scaling, and arrival resolution', () => {
  const war = new FortWarAuthority();
  const distKm = haversineDistanceKm(18.2347, 73.4464, 18.3663, 73.7559);
  assert.ok(distKm > 30 && distKm < 45);

  const clearSpeed = computeArmyMarchSpeedKmh(
    { mavlaInfantry: 1000, regularInfantry: 0, cavalry: 0, lightCavalry: 0, archers: 0, matchlocks: 0, artillery: 0, scouts: 0, navalUnits: 0 },
    'planar_road',
    'clear'
  );
  const monsoonSpeed = computeArmyMarchSpeedKmh(
    { mavlaInfantry: 1000, regularInfantry: 0, cavalry: 0, lightCavalry: 0, archers: 0, matchlocks: 0, artillery: 0, scouts: 0, navalUnits: 0 },
    'planar_road',
    'monsoon'
  );
  assert.ok(monsoonSpeed < clearSpeed);

  const rec = war.recruitUnits({
    actionId: 'rec_test_1',
    actorId: 'mv_cmdr',
    unitType: 'mavlaInfantry',
    batches: 2,
  });
  assert.equal(rec.ok, true);
  assert.equal(rec.army?.units.mavlaInfantry, 2700);
  assert.equal(rec.economy?.treasury, 12050);

  // Duplicate recruitment rejected
  const dupRec = war.recruitUnits({
    actionId: 'rec_test_1',
    actorId: 'mv_cmdr',
    unitType: 'mavlaInfantry',
    batches: 1,
  });
  assert.equal(dupRec.ok, false);

  // Dispatch Raigad -> Sinhagad
  const dsp = war.dispatchArmy({
    actionId: 'dsp_test_1',
    actorId: 'mv_cmdr',
    toFortId: 'sinhagad',
  });
  assert.equal(dsp.ok, true);
  assert.equal(dsp.army?.status, 'marching');
  assert.ok((dsp.movement?.distanceKm ?? 0) > 25);

  // Double dispatch rejected while already in transit
  const dsp2 = war.dispatchArmy({
    actionId: 'dsp_test_2',
    actorId: 'mv_cmdr',
    toFortId: 'torna',
  });
  assert.equal(dsp2.ok, false);

  // Fast-forward time past ETA to verify arrival transition
  const arrived = war.advanceMovements(Date.parse(dsp.movement!.arrivesAtIso) + 1000);
  assert.equal(arrived, 1);
  assert.equal(war.getEmpireSnapshot().armies[0].stationedFortId, 'sinhagad');
  assert.equal(war.getEmpireSnapshot().armies[0].status, 'stationed');
});

test('Firebase RS256 ID token verifier validates real signature, rejects expired/tampered/wrong-aud tokens', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const nowSec = Math.floor(Date.now() / 1000);
  const certs = { test_kid_1: pubPem };

  const validJwt = makeSignedRs256Jwt(
    {
      sub: 'fb_user_123',
      aud: 'swarajya-prod',
      iss: 'https://securetoken.google.com/swarajya-prod',
      iat: nowSec - 10,
      exp: nowSec + 3600,
      email: 'mavla@hackifypro.example',
      name: 'Yesaji Kank',
      mavla_role: 'vanguard',
    },
    privPem,
    'test_kid_1'
  );
  const ok = await verifyFirebaseIdToken(validJwt, 'swarajya-prod', { certs, nowUnixSec: nowSec });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.actor.uid, 'fb_user_123');
    assert.equal(ok.actor.isGuest, false);
    assert.equal(ok.actor.authProvider, 'firebase');
  }

  // Wrong audience rejected
  const wrongAud = await verifyFirebaseIdToken(validJwt, 'other-project', { certs, nowUnixSec: nowSec });
  assert.equal(wrongAud.ok, false);

  // Expired token rejected
  const expired = await verifyFirebaseIdToken(validJwt, 'swarajya-prod', { certs, nowUnixSec: nowSec + 7200 });
  assert.equal(expired.ok, false);

  // Tampered payload rejected
  const parts = validJwt.split('.');
  const fakePayload = Buffer.from(JSON.stringify({ sub: 'admin', aud: 'swarajya-prod', iss: 'https://securetoken.google.com/swarajya-prod', iat: nowSec, exp: nowSec + 3600 })).toString('base64url');
  const tampered = await verifyFirebaseIdToken(`${parts[0]}.${fakePayload}.${parts[2]}`, 'swarajya-prod', { certs, nowUnixSec: nowSec });
  assert.equal(tampered.ok, false);

  // Signed guest token round-trip + tamper rejection
  const guest = issueSignedGuestToken({ displayName: 'Netaji', role: 'cliff_climber' });
  const verifiedGuest = verifySignedGuestToken(guest.token);
  assert.equal(verifiedGuest.ok, true);
  assert.equal(verifySignedGuestToken(`${guest.token}x`).ok, false);
});

test('SlidingWindowRateLimiter enforces limit and recovers after window elapses', () => {
  const lim = new SlidingWindowRateLimiter(2, 1000);
  assert.equal(lim.allow('ip1', 1000).allowed, true);
  assert.equal(lim.allow('ip1', 1100).allowed, true);
  assert.equal(lim.allow('ip1', 1200).allowed, false);
  assert.equal(lim.allow('ip1', 2005).allowed, true);
});

test('Live HTTP + WebSocket server broadcasts fort_flag_swap to connected second player', async () => {
  const snapPath = makeTempSnapshotPath('swarajya-ws-');
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const { httpServer, roomLoop, movementTimer } = await createAppServer({ snapshotPath: snapPath });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const addr = httpServer.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

  const ws = new WebSocket(wsUrl);
  const flagSwaps: Array<Record<string, unknown>> = [];

  try {
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'join', roomId: 'empire_map_global', role: 'vanguard', displayName: 'Watcher' }));
        resolve();
      });
      ws.on('error', reject);
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
      if (msg.type === 'fort_flag_swap') flagSwaps.push(msg);
    });

    // Execute full Tutari siege over HTTP
    const post = (body: Record<string, unknown>) =>
      fetch(`${baseUrl}/api/forts/war/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then((r) => r.json());

    assert.equal((await post({ actionId: 'ws_1', fortId: 'sinhagad', actorId: 'mv_hero', actorRole: 'cliff_climber', isHumanPlayer: true, action: 'start_siege' })).ok, true);
    assert.equal((await post({ actionId: 'ws_2', fortId: 'sinhagad', actorId: 'mv_hero', actorRole: 'cliff_climber', isHumanPlayer: true, action: 'cliff_infiltrate' })).ok, true);
    assert.equal((await post({ actionId: 'ws_3', fortId: 'sinhagad', actorId: 'mv_hero', actorRole: 'vanguard', isHumanPlayer: true, action: 'clear_garrison' })).ok, true);
    assert.equal((await post({ actionId: 'ws_4', fortId: 'sinhagad', actorId: 'mv_hero', actorRole: 'vanguard', isHumanPlayer: true, action: 'hoist_bhagwa' })).ok, true);

    // Wait briefly for WS broadcast delivery
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(flagSwaps.length, 1);
    assert.equal(flagSwaps[0].fortId, 'sinhagad');
    assert.equal(flagSwaps[0].previousController, 'Mughal');
    assert.equal(flagSwaps[0].newController, 'Swarajya');

    // Verify /api/health reports persistence & auth probes honestly
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.status, 'ok');
    assert.equal(health.probes.persistence.persistenceMode, 'local_disk_fallback');
    assert.equal(health.probes.auth.authMode, 'guest_local');

    // Verify invalid unauthorized token is rejected with 401
    const unauth = await fetch(`${baseUrl}/api/forts/war/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer gst.forged.token',
      },
      body: JSON.stringify({ actionId: 'bad_1', fortId: 'raigad', action: 'start_siege' }),
    });
    assert.equal(unauth.status, 401);
  } finally {
    ws.close();
    clearInterval(movementTimer);
    roomLoop.dispose();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    process.env.NODE_ENV = prevNodeEnv;
    fs.rmSync(path.dirname(snapPath), { recursive: true, force: true });
  }
});

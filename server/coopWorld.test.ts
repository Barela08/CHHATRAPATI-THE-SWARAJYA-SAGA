import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CoopWorldAuthority } from './coopWorld';
import {
  evaluateTerritorySuspicion,
  validateBuildingPlacement,
} from '../src/game/coopSystems';

function tempCoopPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarajya-coop-'));
  return path.join(dir, 'coop_world.snapshot.json');
}

test('Peaceful co-op world disables friendly fire and persists worlds + squads across restart', () => {
  const snap = tempCoopPath();
  try {
    const c1 = new CoopWorldAuthority({ snapshotPath: snap });
    const world = c1.createWorld({ name: 'Konkan Friends', hostPlayerId: 'mv_p1', maxPlayers: 8 });
    assert.equal(world.friendlyFireEnabled, false);
    assert.equal(c1.checkPvpDamageAllowed(world.worldId), false);

    const join = c1.joinWorldByCode(world.inviteCode, 'mv_p2', 'Baji');
    assert.equal(join.ok, true);

    const party = c1.createOrJoinParty({
      worldId: world.worldId,
      name: 'Maval Pioneers',
      playerId: 'mv_p1',
      displayName: 'Tanaji',
      role: 'vanguard',
    });
    c1.createOrJoinParty({
      worldId: world.worldId,
      partyId: party.party.partyId,
      playerId: 'mv_p2',
      displayName: 'Baji',
      role: 'cliff_climber',
    });

    const c2 = new CoopWorldAuthority({ snapshotPath: snap });
    assert.equal(c2.listWorlds().some((w) => w.worldId === world.worldId), true);
    assert.equal(c2.listParties(world.worldId)[0].members.length, 2);
  } finally {
    fs.rmSync(path.dirname(snap), { recursive: true, force: true });
  }
});

test('Free building validates landmarks, enforces Owner/Co-builder ACL, and survives disconnect/restart', () => {
  const snap = tempCoopPath();
  try {
    const c1 = new CoopWorldAuthority({ snapshotPath: snap });

    // Protected landmark rejection (Darbar terrace at 0, -18)
    const blocked = validateBuildingPlacement({
      structureType: 'mavla_hut',
      x: 0,
      z: -18,
      existingBuildings: [],
    });
    assert.equal(blocked.ok, false);

    // Valid placement
    const placed = c1.placeBuilding({
      playerId: 'mv_builder',
      displayName: 'Ramji',
      structureType: 'mavla_hut',
      x: -14,
      z: 10,
      rotationYaw: 0.4,
    });
    assert.equal(placed.ok, true);
    const bId = placed.building!.buildingId;

    // Overlapping placement rejected
    const overlap = c1.placeBuilding({
      playerId: 'mv_builder',
      displayName: 'Ramji',
      structureType: 'storage_room',
      x: -14.2,
      z: 10.1,
    });
    assert.equal(overlap.ok, false);

    // Unauthorized friend cannot modify or demolish
    assert.equal(c1.workOnBuilding({ buildingId: bId, playerId: 'mv_friend', action: 'build' }).ok, false);
    assert.equal(c1.demolishBuilding(bId, 'mv_friend').ok, false);

    // Grant co_builder permission -> friend collaborates to complete house
    assert.equal(
      c1.grantBuildingPermission({
        buildingId: bId,
        ownerPlayerId: 'mv_builder',
        targetPlayerId: 'mv_friend',
        permission: 'co_builder',
      }).ok,
      true
    );
    const worked = c1.workOnBuilding({ buildingId: bId, playerId: 'mv_friend', action: 'build' });
    assert.equal(worked.ok, true);
    assert.equal(worked.building?.constructionState, 'completed');

    // Restart server -> house remains persistent with completed state & co_builder ACL
    const c2 = new CoopWorldAuthority({ snapshotPath: snap });
    const reloaded = c2.listBuildings().find((b) => b.buildingId === bId);
    assert.ok(reloaded);
    assert.equal(reloaded.constructionState, 'completed');
    assert.equal(reloaded.permissions['mv_friend'], 'co_builder');
  } finally {
    fs.rmSync(path.dirname(snap), { recursive: true, force: true });
  }
});

test('Hospital / Vaidya recovery handles teammate rescue and facility treatment without losing buildings', () => {
  const coop = new CoopWorldAuthority({ snapshotPath: null });
  const house = coop.placeBuilding({
    playerId: 'mv_hero',
    displayName: 'Yesaji',
    structureType: 'military_camp',
    x: 15,
    z: 10,
  });
  assert.equal(house.ok, true);

  // Injury enters downed rescue window
  const injured = coop.injurePlayer({
    playerId: 'mv_hero',
    displayName: 'Yesaji',
    damageOverflow: 20,
    playerX: -8,
    playerZ: -10,
  });
  assert.equal(injured.player.injury.status, 'downed_awaiting_rescue');
  assert.equal(injured.player.injury.facilityId, 'med_shivneri');

  // Teammate revives with bandage
  const revived = coop.reviveTeammate({
    targetPlayerId: 'mv_hero',
    rescuerPlayerId: 'mv_medic',
    rescuerDisplayName: 'Kondoji',
    useBandage: true,
  });
  assert.equal(revived.ok, true);
  assert.equal(revived.player?.health, 60);
  assert.equal(revived.player?.injury.status, 'active');

  // Second injury -> transport to Vaidya Shala -> recover -> building preserved!
  coop.injurePlayer({ playerId: 'mv_hero', displayName: 'Yesaji', damageOverflow: 40 });
  const tr = coop.sendToMedicalFacility({ playerId: 'mv_hero', useHerbalMedicine: true });
  assert.equal(tr.ok, true);
  assert.equal(tr.player?.injury.status, 'in_treatment');

  const healedCount = coop.advanceAllRecoveries(Date.parse(tr.player!.injury.treatmentCompletesAtIso!) + 1000);
  assert.equal(healedCount, 1);
  assert.equal(coop.getOrCreatePlayer('mv_hero').health, 100);
  assert.equal(coop.listBuildings().length, 1); // House NOT lost!
});

test('Everyday life market, consume, horse mount/feed, and enemy territory suspicion AI', () => {
  const coop = new CoopWorldAuthority({ snapshotPath: null });
  const bought = coop.buyMarketItem({ playerId: 'mv_life', itemKey: 'food' });
  assert.equal(bought.ok, true);
  assert.equal(bought.player?.inventory.food, 6);

  assert.equal(coop.consumeItem({ playerId: 'mv_life', itemKey: 'food' }).ok, true);
  assert.equal(coop.restAndHorseAction({ playerId: 'mv_life', action: 'mount' }).player?.horse.isMounted, true);
  assert.equal(coop.restAndHorseAction({ playerId: 'mv_life', action: 'feed_horse' }).ok, true);

  // Territory suspicion AI
  const friendly = evaluateTerritorySuspicion({
    territoryController: 'Swarajya',
    playerFaction: 'Swarajya',
    distanceToGuardM: 3,
    isSprinting: true,
    weaponDrawn: true,
    hasDisguise: false,
    reputationWithFaction: 100,
  });
  assert.equal(friendly.alertLevel, 'friendly');

  const hostile = evaluateTerritorySuspicion({
    territoryController: 'Mughal',
    playerFaction: 'Swarajya',
    distanceToGuardM: 5,
    isSprinting: true,
    weaponDrawn: true,
    hasDisguise: false,
    reputationWithFaction: 50,
  });
  assert.equal(hostile.alertLevel, 'hostile');

  const disguised = evaluateTerritorySuspicion({
    territoryController: 'Mughal',
    playerFaction: 'Swarajya',
    distanceToGuardM: 18,
    isSprinting: false,
    weaponDrawn: false,
    hasDisguise: true,
    reputationWithFaction: 100,
  });
  assert.notEqual(disguised.alertLevel, 'hostile');
});

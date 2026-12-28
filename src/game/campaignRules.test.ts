import test from 'node:test';
import assert from 'node:assert/strict';
import { HISTORICAL_TIMELINE } from '../data/campaign';
import { HISTORICAL_CHARACTERS } from '../data/characters_archive';
import {
  countEventsByEra,
  filterTimelineEvents,
  isChapterUnlocked,
  validateHistoricalRecordIntegrity,
} from './campaignRules';

test('complete life story timeline covers all 29 ordered events with zero integrity gaps', () => {
  assert.equal(HISTORICAL_TIMELINE.length, 29);
  const issues = validateHistoricalRecordIntegrity(HISTORICAL_TIMELINE);
  assert.deepEqual(issues, []);
  assert.equal(HISTORICAL_TIMELINE[0].id, 'birth_shivneri');
  assert.equal(HISTORICAL_TIMELINE[0].status, 'playable_prototype');
  assert.equal(HISTORICAL_TIMELINE[26].id, 'passing_raigad');
  assert.equal(HISTORICAL_TIMELINE[27].id, 'sambhaji_succession');
  assert.equal(HISTORICAL_TIMELINE[28].id, 'maratha_legacy');
});

test('all referenced event characters exist in the historical character archive', () => {
  const validIds = new Set(HISTORICAL_CHARACTERS.map((c) => c.id));
  for (const ev of HISTORICAL_TIMELINE) {
    for (const charId of ev.characters) {
      assert.ok(validIds.has(charId), `Unknown character '${charId}' in event '${ev.id}'`);
    }
  }
});

test('timeline filters correctly by era, gameplay activity, and search query', () => {
  const naval = filterTimelineEvents(HISTORICAL_TIMELINE, {
    era: 'all',
    activity: 'naval',
    query: '',
  });
  assert.ok(naval.length >= 2, 'should include naval development and coastal forts');

  const agra = filterTimelineEvents(HISTORICAL_TIMELINE, {
    era: 'crisis_and_escape',
    activity: 'all',
    query: 'agra',
  });
  assert.equal(agra.length, 2);

  const counts = countEventsByEra(HISTORICAL_TIMELINE);
  assert.equal(counts.all, 29);
  assert.equal(
    counts.early_years +
      counts.rise_of_swarajya +
      counts.crisis_and_escape +
      counts.coronation_and_zenith +
      counts.legacy_1680_plus,
    29
  );
});

test('chapter unlock progression strictly requires prior mission completion', () => {
  const empty = new Set<string>();
  assert.equal(isChapterUnlocked(1, empty, HISTORICAL_TIMELINE), true);
  assert.equal(isChapterUnlocked(2, empty, HISTORICAL_TIMELINE), false);

  const completedFirst = new Set<string>(['MISSION_001']);
  assert.equal(isChapterUnlocked(2, completedFirst, HISTORICAL_TIMELINE), true);
  assert.equal(isChapterUnlocked(3, completedFirst, HISTORICAL_TIMELINE), false);
});

test('non-prototype future chapters are honestly marked planned', () => {
  const planned = HISTORICAL_TIMELINE.filter((e) => e.order > 1);
  assert.ok(planned.every((e) => e.status === 'planned'));
});

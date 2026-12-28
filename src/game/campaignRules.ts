import type { EraId, GameplayActivity, HistoricalEventRecord } from '../data/campaign';

export interface TimelineFilterOptions {
  era: EraId | 'all';
  activity: GameplayActivity | 'all';
  query: string;
}

/**
 * Pure filtering helper for the 29-event historical life-story timeline.
 */
export function filterTimelineEvents(
  events: HistoricalEventRecord[],
  filter: TimelineFilterOptions
): HistoricalEventRecord[] {
  const q = filter.query.trim().toLowerCase();
  return events.filter((ev) => {
    if (filter.era !== 'all' && ev.era !== filter.era) return false;
    if (filter.activity !== 'all' && !ev.gameplayTypes.includes(filter.activity)) return false;
    if (!q) return true;
    const haystack = [
      ev.titleEn,
      ev.titleMr,
      ev.location,
      ev.dateLabel,
      ev.documentedFacts,
      ev.characters.join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Computes era event counts for quiet unboxed navigation/filter readouts.
 */
export function countEventsByEra(events: HistoricalEventRecord[]): Record<EraId | 'all', number> {
  const counts: Record<EraId | 'all', number> = {
    all: events.length,
    early_years: 0,
    rise_of_swarajya: 0,
    crisis_and_escape: 0,
    coronation_and_zenith: 0,
    legacy_1680_plus: 0,
  };
  for (const ev of events) {
    counts[ev.era]++;
  }
  return counts;
}

/**
 * Determines whether a timeline chapter is unlocked based on sequential completion.
 * Only Event #1 (playable Phase 1 prototype) is unlocked initially.
 */
export function isChapterUnlocked(
  order: number,
  completedMissionIds: Set<string>,
  allEvents: HistoricalEventRecord[]
): boolean {
  if (order <= 1) return true;
  const prev = allEvents.find((e) => e.order === order - 1);
  if (!prev) return false;
  return completedMissionIds.has(prev.missionId);
}

/**
 * Validates that every historical record separates documented facts,
 * uncertainty/dispute notes, fictional gameplay adaptations, and sources.
 */
export function validateHistoricalRecordIntegrity(events: HistoricalEventRecord[]): string[] {
  const issues: string[] = [];
  const seenIds = new Set<string>();
  const seenOrders = new Set<number>();

  for (const ev of events) {
    if (seenIds.has(ev.id)) issues.push(`Duplicate event id: ${ev.id}`);
    seenIds.add(ev.id);

    if (seenOrders.has(ev.order)) issues.push(`Duplicate event order: ${ev.order}`);
    seenOrders.add(ev.order);

    if (!ev.documentedFacts.trim()) issues.push(`Missing documentedFacts on ${ev.id}`);
    if (!ev.uncertaintyNotes.trim()) issues.push(`Missing uncertaintyNotes on ${ev.id}`);
    if (!ev.fictionalGameplayAdaptation.trim()) issues.push(`Missing fictionalGameplayAdaptation on ${ev.id}`);
    if (ev.sources.length === 0) issues.push(`Missing sources on ${ev.id}`);
    if (ev.gameplayTypes.length === 0) issues.push(`Missing gameplayTypes on ${ev.id}`);
  }

  return issues;
}

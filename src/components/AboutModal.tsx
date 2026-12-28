import { useMemo, useState } from 'react';
import {
  CAMPAIGN_ERAS,
  HISTORICAL_TIMELINE,
  type EraId,
  type HistoricalEventRecord,
} from '../data/campaign';
import { HISTORICAL_CHARACTERS } from '../data/characters_archive';
import { countEventsByEra, filterTimelineEvents } from '../game/campaignRules';
import type { LocalizedStrings } from '../i18n/strings';

interface AboutModalProps {
  t: LocalizedStrings;
  onClose: () => void;
}

type ModalTab = 'timeline' | 'characters' | 'controls' | 'overview';

const CHARACTER_BY_ID = new Map(HISTORICAL_CHARACTERS.map((c) => [c.id, c]));

const ACTIVITY_LABELS: Record<string, string> = {
  fort_exploration: 'Exploration',
  horse_riding: 'Riding',
  stealth: 'Stealth',
  strategy: 'Strategy',
  battlefield: 'Battlefield',
  fort_defence: 'Fort Defence',
  intelligence: 'Intel',
  messenger: 'Messenger',
  supply: 'Supply',
  naval: 'Naval',
  rescue: 'Rescue',
  training: 'Training',
  legacy_study: 'Archive',
};

export function AboutModal({ t, onClose }: AboutModalProps) {
  const [tab, setTab] = useState<ModalTab>('timeline');
  const [eraFilter, setEraFilter] = useState<EraId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string>(HISTORICAL_TIMELINE[0].id);

  const am = t.aboutModal;
  const eraCounts = useMemo(() => countEventsByEra(HISTORICAL_TIMELINE), []);

  const filteredEvents = useMemo(
    () =>
      filterTimelineEvents(HISTORICAL_TIMELINE, {
        era: eraFilter,
        activity: 'all',
        query,
      }),
    [eraFilter, query]
  );

  const selectedEvent: HistoricalEventRecord | null = useMemo(() => {
    const found = filteredEvents.find((e) => e.id === selectedEventId);
    return found ?? filteredEvents[0] ?? null;
  }, [filteredEvents, selectedEventId]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
    >
      <div className="hud-panel flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--surface-border)] px-5 py-3.5">
          <div>
            <h2 id="about-modal-title" className="font-display text-lg font-bold tracking-wider">
              {t.about}
            </h2>
            <p className="text-[11px] opacity-75">
              1630–1680+ Complete Life-Story Archive · Verified Fact / Dispute / Fiction Separation
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded px-2.5 py-1 text-sm font-semibold opacity-75 hover:opacity-100"
          >
            ✕
          </button>
        </div>

        {/* Navigation tabs */}
        <div
          className="flex flex-wrap gap-1 border-b border-[var(--surface-border)] px-5 py-2.5"
          role="tablist"
        >
          {(
            [
              { id: 'timeline', label: 'Timeline (29)' },
              { id: 'characters', label: 'Figures (13)' },
              { id: 'controls', label: am.tabs.controls },
              { id: 'overview', label: am.tabs.overview },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[#c95012] text-white'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {tab === 'timeline' && (
            <div className="space-y-4">
              {/* Filter strip */}
              <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by era">
                  <button
                    type="button"
                    onClick={() => setEraFilter('all')}
                    className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      eraFilter === 'all'
                        ? 'bg-[#c89b3c] text-[#161311]'
                        : 'border border-[var(--surface-border)] opacity-80 hover:opacity-100'
                    }`}
                  >
                    All ({eraCounts.all})
                  </button>
                  {CAMPAIGN_ERAS.map((era) => (
                    <button
                      key={era.id}
                      type="button"
                      onClick={() => setEraFilter(era.id)}
                      className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        eraFilter === era.id
                          ? 'bg-[#c89b3c] text-[#161311]'
                          : 'border border-[var(--surface-border)] opacity-80 hover:opacity-100'
                      }`}
                    >
                      {era.span} ({eraCounts[era.id]})
                    </button>
                  ))}
                </div>

                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search event, fort, or figure…"
                  aria-label="Search historical timeline"
                  className="w-full md:w-56 rounded border border-[var(--surface-border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs outline-none focus:border-[#df631b]"
                />
              </div>

              {/* Split list + detail pane */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="max-h-[46vh] space-y-1 overflow-y-auto pr-1 md:col-span-5">
                  {filteredEvents.length === 0 ? (
                    <p className="py-6 text-center text-xs opacity-70">
                      No matching timeline events found.
                    </p>
                  ) : (
                    filteredEvents.map((ev) => {
                      const active = selectedEvent?.id === ev.id;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedEventId(ev.id)}
                          className={`w-full rounded px-3 py-2 text-left transition-colors ${
                            active
                              ? 'border border-[#df631b] bg-[#c95012]/20'
                              : 'border border-transparent hover:border-[var(--surface-border)] hover:bg-black/15'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-mono-num text-[11px] font-bold text-[#ef9a47]">
                              {String(ev.order).padStart(2, '0')}. {ev.titleEn}
                            </span>
                            <span className="text-[10px] opacity-65 whitespace-nowrap">
                              {ev.status === 'playable_prototype' ? 'Playable' : 'Planned'}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] opacity-75">
                            <span className="font-deva truncate">{ev.titleMr}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num whitespace-nowrap">{ev.dateLabel.split('(')[0].trim()}</span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="md:col-span-7 md:border-l md:border-[var(--surface-border)] md:pl-4 space-y-3 text-xs leading-relaxed">
                  {selectedEvent && (
                    <>
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#e2b45d]">
                          <span className="font-mono-num font-bold">
                            Event {selectedEvent.order} of 29
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedEvent.dateLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{selectedEvent.location}</span>
                        </div>
                        <h3 className="font-display mt-1 text-lg font-bold">
                          {selectedEvent.titleEn}
                        </h3>
                        <p className="font-deva text-sm text-[#ef9a47]">
                          {selectedEvent.titleMr}
                        </p>
                      </div>

                      <div className="space-y-2.5 border-t border-[var(--surface-border)] pt-3">
                        <div>
                          <div className="font-semibold text-[#e2b45d]">
                            A. Documented Historical Context ({selectedEvent.confidence})
                          </div>
                          <p className="mt-0.5 opacity-90">{selectedEvent.documentedFacts}</p>
                        </div>
                        <div>
                          <div className="font-semibold text-[#d9a466]">
                            B. Uncertainty & Differing Accounts
                          </div>
                          <p className="mt-0.5 opacity-85">{selectedEvent.uncertaintyNotes}</p>
                        </div>
                        <div>
                          <div className="font-semibold text-[#df631b]">
                            C. Fictional Mavla Gameplay Adaptation
                          </div>
                          <p className="mt-0.5 opacity-90">
                            {selectedEvent.fictionalGameplayAdaptation}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 border-t border-[var(--surface-border)] pt-3 sm:grid-cols-2">
                        <div>
                          <div className="font-semibold opacity-75">Historical Figures</div>
                          <p className="mt-0.5 opacity-90">
                            {selectedEvent.characters
                              .map((id) => CHARACTER_BY_ID.get(id)?.nameEn ?? id)
                              .join(' · ')}
                          </p>
                        </div>
                        <div>
                          <div className="font-semibold opacity-75">Planned Mechanics</div>
                          <p className="mt-0.5 opacity-90">
                            {selectedEvent.gameplayTypes
                              .map((g) => ACTIVITY_LABELS[g] ?? g)
                              .join(' · ')}
                          </p>
                        </div>
                      </div>

                      <div className="border-t border-[var(--surface-border)] pt-2.5 text-[11px] opacity-75">
                        <span className="font-semibold">Sources: </span>
                        {selectedEvent.sources.join(' · ')}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'characters' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {HISTORICAL_CHARACTERS.map((char) => (
                <article
                  key={char.id}
                  className="rounded border border-[var(--surface-border)] bg-black/10 p-3.5 text-xs leading-relaxed"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-[#f4ede1]">
                      {char.nameEn}
                    </h3>
                    <span className="font-mono-num text-[10px] text-[#e2b45d] whitespace-nowrap">
                      {char.activePeriod}
                    </span>
                  </div>
                  <p className="font-deva text-[12px] text-[#ef9a47]">{char.nameMr}</p>
                  <p className="mt-1 font-medium opacity-80">{char.roleEn}</p>
                  <p className="mt-1.5 opacity-90">{char.summary}</p>
                  <p className="mt-1.5 text-[11px] opacity-70">
                    <span className="font-semibold">Locations: </span>
                    {char.keyLocations.join(' · ')}
                  </p>
                  <p className="mt-1 text-[11px] italic opacity-70">{char.portrayalNote}</p>
                </article>
              ))}
            </div>
          )}

          {tab === 'controls' && (
            <div className="divide-y divide-[var(--surface-border)]">
              {am.controlsList.map((row) => (
                <div
                  key={row.key}
                  className="flex items-center justify-between gap-4 py-2 text-xs sm:text-sm"
                >
                  <span className="font-mono-num rounded bg-[#2a211b] px-2 py-1 text-xs font-semibold text-[#e2b45d] whitespace-nowrap">
                    {row.key}
                  </span>
                  <span className="text-right opacity-90">{row.action}</span>
                </div>
              ))}
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-4 text-sm leading-relaxed">
              <div>
                <h3 className="font-display text-sm font-bold text-[#df631b]">
                  {am.historicalNoteTitle}
                </h3>
                <p className="mt-1 opacity-90">{am.historicalNoteBody}</p>
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-[#df631b]">
                  {am.playerIdentityTitle}
                </h3>
                <p className="mt-1 opacity-90">{am.playerIdentityBody}</p>
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-[#df631b]">
                  {am.mpStatusTitle}
                </h3>
                <p className="mt-1 opacity-90">{am.mpStatusBody}</p>
                <ul className="mt-2 space-y-1.5 text-xs sm:text-sm">
                  {am.mpPendingList.map((item) => (
                    <li key={item} className="flex items-start gap-2 opacity-90">
                      <span className="mt-1 text-[#df631b]" aria-hidden="true">•</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="border-t border-[var(--surface-border)] pt-3">
                <h3 className="font-display text-sm font-bold text-[#e2b45d]">
                  {am.hackifyCreditTitle}
                </h3>
                <p className="mt-1 opacity-90">{am.hackifyCreditBody}</p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--surface-border)] px-5 py-3">
          <span className="text-xs font-semibold text-[#e2b45d]">
            {t.brandAttribution}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[#c95012] px-5 py-2 text-xs font-bold text-white hover:bg-[#e0621b]"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}

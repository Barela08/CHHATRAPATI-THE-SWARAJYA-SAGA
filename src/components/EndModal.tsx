import type { LocalizedStrings } from '../i18n/strings';
import type { HudSnapshot } from '../types/game';

interface EndModalProps {
  hud: HudSnapshot;
  t: LocalizedStrings;
  onReplay: () => void;
  onMainMenu: () => void;
}

export function EndModal({ hud, t, onReplay, onMainMenu }: EndModalProps) {
  const victory = hud.outcome === 'victory';
  const em = t.endModal;
  const mins = Math.floor(hud.elapsedSec / 60);
  const secs = Math.floor(hud.elapsedSec % 60);
  const timeStr = `${mins}:${String(secs).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/68 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-modal-title"
    >
      <div className="hud-panel w-full max-w-md rounded-lg p-6 text-center">
        <div
          className={`font-display text-xs font-bold tracking-[0.2em] ${
            victory ? 'text-[#e2b45d]' : 'text-[#d94230]'
          }`}
        >
          {em.rank}: {hud.rank}
        </div>
        <h2 id="end-modal-title" className="font-display mt-1.5 text-2xl font-bold tracking-wider">
          {victory ? em.victoryTitle : em.defeatTitle}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed opacity-80">
          {victory ? em.victorySubtitle : em.defeatSubtitle}
        </p>

        <div className="mt-5 grid grid-cols-3 gap-2.5 border-y border-[var(--surface-border)] py-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
              {em.score}
            </div>
            <div className="font-mono-num mt-0.5 text-xl font-bold text-[#ef9a47]">
              {hud.score}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
              {em.clearTime}
            </div>
            <div className="font-mono-num mt-0.5 text-xl font-bold">{timeStr}</div>
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
              {em.parries}
            </div>
            <div className="font-mono-num mt-0.5 text-xl font-bold">{hud.parries}</div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-center gap-4 text-xs opacity-80 font-mono-num">
          <span>
            {em.hitsLanded}: {hud.hitsLanded}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {em.damageTaken}: {hud.damageTaken}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {em.best}: {hud.bestScore}
          </span>
        </div>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            data-start="true"
            onClick={onReplay}
            className="flex-1 rounded bg-[#c95012] px-5 py-3 text-sm font-bold tracking-wider text-white hover:bg-[#e0621b] transition-colors"
          >
            {victory ? t.playAgain : t.tryAgain}
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="rounded border border-[var(--surface-border)] px-5 py-3 text-sm font-semibold hover:border-[#df631b] transition-colors"
          >
            {t.mainMenu}
          </button>
        </div>

        <p className="mt-4 text-[11px] font-medium text-[#e2b45d]">
          {t.brandAttribution}
        </p>
      </div>
    </div>
  );
}

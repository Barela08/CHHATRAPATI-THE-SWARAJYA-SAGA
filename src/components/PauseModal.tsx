import type { LocalizedStrings } from '../i18n/strings';

interface PauseModalProps {
  t: LocalizedStrings;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onMainMenu: () => void;
}

export function PauseModal({
  t,
  onResume,
  onRestart,
  onOpenSettings,
  onOpenControls,
  onMainMenu,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="w-full max-w-sm rounded-lg border border-[#39E879]/35 bg-[#0A0A0A] p-6 text-center text-[#f4f7f5] shadow-2xl">
        <h2 id="pause-title" className="font-display text-2xl font-bold tracking-wider text-[#39E879]">
          {t.pauseModal.title}
        </h2>
        <p className="mt-1 text-xs text-[#98a8a0]">{t.pauseModal.subtitle}</p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full rounded bg-[#39E879] px-5 py-3 text-sm font-bold tracking-wider text-[#0A0A0A] transition-colors hover:bg-[#52f08d]"
          >
            {t.resume}
          </button>
          <button
            type="button"
            onClick={onOpenControls}
            className="w-full rounded border border-[#00C8D7]/55 bg-[#00C8D7]/10 px-5 py-2.5 text-sm font-semibold text-[#00C8D7] transition-colors hover:bg-[#00C8D7]/20"
          >
            Controls & Key Bindings
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full rounded border border-white/20 px-5 py-2.5 text-sm font-semibold transition-colors hover:border-[#39E879]"
          >
            {t.restart}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full rounded border border-white/20 px-5 py-2.5 text-sm font-semibold transition-colors hover:border-[#39E879]"
          >
            {t.settings}
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="w-full rounded border border-white/15 px-5 py-2.5 text-sm font-medium text-[#b5c2bc] transition-colors hover:text-white"
          >
            {t.mainMenu}
          </button>
        </div>

        <p className="mt-5 text-[11px] font-medium text-[#39E879]">
          {t.brandAttribution}
        </p>
      </div>
    </div>
  );
}

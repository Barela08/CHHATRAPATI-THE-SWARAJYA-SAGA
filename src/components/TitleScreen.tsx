import type { LocalizedStrings } from '../i18n/strings';
import type { LanguageCode } from '../types/game';

interface TitleScreenProps {
  t: LocalizedStrings;
  language: LanguageCode;
  onStart: () => void;
  onOpenWarRoom: () => void;
  onOpenEmpireMap?: () => void;
  onOpenCoopLife?: () => void;
  onOpenAuth?: () => void;
  authLabel?: string | null;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
  onChangeLanguage: (lang: LanguageCode) => void;
}

export function TitleScreen({
  t,
  language,
  onStart,
  onOpenWarRoom,
  onOpenEmpireMap,
  onOpenCoopLife,
  onOpenAuth,
  authLabel,
  onOpenSettings,
  onOpenAbout,
  onChangeLanguage,
}: TitleScreenProps) {
  return (
    <section
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-10"
      aria-label="Title screen"
    >
      {/* Top measured scrim gradient for crisp negative-space legibility over live 3D world */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(105deg, rgba(10,10,10,0.88) 0%, rgba(10,10,10,0.52) 44%, rgba(10,10,10,0.12) 100%)',
        }}
      />

      {/* Top row: subtle label + language switcher + chronicle icon button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="hud-shadow-text text-xs font-medium tracking-wider text-[#00C8D7]">
          Chhatrapati: The Swarajya Saga
        </span>
        <div className="pointer-events-auto flex items-center gap-2">
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded border border-[#c89b3c]/60 bg-[#1a140f]/90 px-2.5 py-1 text-xs font-semibold text-[#f0c878] transition-colors hover:border-[#f7c85c] hover:text-white whitespace-nowrap shrink-0"
            >
              {authLabel ? `⚔ ${authLabel}` : 'Sign In'}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded border border-white/20 bg-[#0A0A0A]/85 px-2.5 py-1 text-xs font-medium text-[#d6e0db] transition-colors hover:border-[#39E879]/60 hover:text-white whitespace-nowrap shrink-0"
          >
            {t.settings}
          </button>
          <div
            className="flex items-center gap-1 rounded border border-[#39E879]/35 bg-[#0A0A0A]/90 p-1"
            role="group"
            aria-label="Select language"
          >
            {(['en', 'mr', 'hi'] as LanguageCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLanguage(code)}
                className={`rounded px-2 py-0.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  language === code
                    ? 'bg-[#39E879] text-[#0A0A0A]'
                    : 'text-[#b5c2bc] hover:text-white'
                }`}
              >
                {code === 'en' ? 'EN' : code === 'mr' ? 'मराठी' : 'हिन्दी'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Left-third negative-space title lockup & <=3 menu actions */}
      <div className="my-auto max-w-xl">
        {/* Bespoke inline SVG crest emblem */}
        <svg
          viewBox="0 0 280 54"
          className="mb-3 h-11 w-auto"
          aria-hidden="true"
        >
          <path d="M4 27 L110 27" stroke="#00C8D7" strokeWidth="1.5" strokeOpacity="0.8" />
          <polygon points="140,6 155,27 140,48 125,27" fill="#39E879" stroke="#f4f7f5" strokeWidth="1.5" />
          <circle cx="140" cy="27" r="5" fill="#0A0A0A" />
          <path d="M170 27 L276 27" stroke="#00C8D7" strokeWidth="1.5" strokeOpacity="0.8" />
        </svg>

        <h1 className="font-display hud-shadow-text text-[clamp(2.4rem,5vw,4.1rem)] leading-[1.02] font-bold tracking-[0.06em] text-[#f4f7f5]">
          {t.gameTitle}
        </h1>
        <p className="font-deva hud-shadow-text mt-2 text-[clamp(1.2rem,2.4vw,1.8rem)] font-bold text-[#39E879]">
          {t.gameSubtitleDeva}
        </p>

        <div className="pointer-events-auto mt-8 flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="min-w-[180px] rounded border border-[#39E879] bg-[#39E879] px-7 py-3.5 text-sm font-bold tracking-wider text-[#0A0A0A] shadow-lg transition-colors hover:bg-[#52f08d] active:bg-[#2cd167] whitespace-nowrap shrink-0"
          >
            {t.startGame}
          </button>

          <button
            type="button"
            onClick={onOpenWarRoom}
            className="rounded border border-[#00C8D7]/60 bg-[#0A0A0A]/90 px-5 py-3 text-sm font-semibold text-[#00C8D7] transition-colors hover:border-[#00C8D7] hover:bg-[#11191b] whitespace-nowrap shrink-0"
          >
            War Room
          </button>

          {onOpenEmpireMap && (
            <button
              type="button"
              onClick={onOpenEmpireMap}
              className="rounded border border-[#e67e22]/80 bg-[#2a1a0e]/90 px-5 py-3 text-sm font-semibold text-[#f7c85c] transition-colors hover:border-[#f7c85c] hover:bg-[#3a2412] whitespace-nowrap shrink-0"
            >
              Empire Map
            </button>
          )}

          {onOpenCoopLife && (
            <button
              type="button"
              onClick={onOpenCoopLife}
              className="rounded border border-[#39E879]/65 bg-[#12241a]/90 px-5 py-3 text-sm font-semibold text-[#39E879] transition-colors hover:border-[#39E879] hover:bg-[#193324] whitespace-nowrap shrink-0"
            >
              Co-op & Build
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAbout}
            className="rounded border border-white/25 bg-[#0A0A0A]/85 px-5 py-3 text-sm font-medium text-[#d6e0db] transition-colors hover:border-[#39E879]/60 hover:text-white whitespace-nowrap shrink-0"
          >
            {t.about}
          </button>
        </div>
      </div>

      {/* Bottom safe margin: single flat borderless control hint + HackifyPro branding */}
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="hud-shadow-text hidden text-xs font-medium tracking-wide text-[#c7d3ce]/90 sm:block">
          {t.hud.controlHintDesktop}
        </p>
        <p className="hud-shadow-text text-xs font-semibold tracking-wider text-[#39E879]">
          {t.brandAttribution}
        </p>
      </div>
    </section>
  );
}

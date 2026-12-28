import type { LocalizedStrings } from '../i18n/strings';
import type { LoadingProgress } from '../types/game';

interface LoadingScreenProps {
  loading: LoadingProgress;
  t: LocalizedStrings;
}

export function LoadingScreen({ loading, t }: LoadingScreenProps) {
  return (
    <main
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#161311] px-6 text-[#f4ede1]"
      aria-live="polite"
      aria-label="Loading game"
    >
      <div className="w-full max-w-md text-center">
        {/* Royal crest mark */}
        <svg
          viewBox="0 0 80 80"
          className="mx-auto mb-5 h-16 w-16"
          aria-hidden="true"
        >
          <polygon
            points="40,6 70,22 70,56 40,74 10,56 10,22"
            fill="#221c17"
            stroke="#c89b3c"
            strokeWidth="2.5"
          />
          <path
            d="M40 16 L46 31 L62 31 L49 41 L54 56 L40 46 L26 56 L31 41 L18 31 L34 31 Z"
            fill="#df631b"
          />
          <circle cx="40" cy="39" r="5" fill="#f4ede1" />
        </svg>

        <h1 className="font-display text-3xl font-bold tracking-wider text-[#f4ede1]">
          {t.gameTitle}
        </h1>
        <p className="font-deva mt-1 text-lg text-[#e09d4d]">
          {t.gameSubtitleDeva}
        </p>

        <div className="mt-8 h-1.5 w-full overflow-hidden rounded-full bg-[#2a231d]">
          <div
            className="h-full bg-[#df631b] transition-transform duration-200 origin-left"
            style={{ transform: `scaleX(${Math.max(0.05, loading.progress / 100)})` }}
          />
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-[#baa990]">
          <span>{t.loadingStages[loading.stageKey]}</span>
          <span className="font-mono-num">{Math.round(loading.progress)}%</span>
        </div>

        <p className="mt-10 text-xs tracking-wide text-[#8f7f69]">
          {t.brandAttribution}
        </p>
      </div>
    </main>
  );
}

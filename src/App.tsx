import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EndModal } from './components/EndModal';
import { GameHUD } from './components/GameHUD';
import { LoadingScreen } from './components/LoadingScreen';
import { MobileControls } from './components/MobileControls';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import type { TacticalPlan } from './components/WarRoomModal';
import {
  loadControlBindings,
  saveControlBindings,
  type ControlBindings,
} from './game/controls';
import { SwarajyaGameEngine } from './game/engine';
import type { InputManager } from './game/input';
import {
  detectDeviceCapabilities,
  loadBestScore,
  loadSettings,
  saveSettings,
} from './game/settings';
import { STRINGS } from './i18n/strings';
import type {
  EndOutcome,
  GamePhase,
  GameSettings,
  HudSnapshot,
  LanguageCode,
  LoadingProgress,
} from './types/game';

import { loadStoredSession, type AuthSession } from './services/auth';

const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const AboutModal = lazy(() =>
  import('./components/AboutModal').then((m) => ({ default: m.AboutModal }))
);
const WarRoomModal = lazy(() => import('./components/WarRoomModal'));
const EmpireMapModal = lazy(() =>
  import('./components/EmpireMapModal').then((m) => ({ default: m.EmpireMapModal }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const CoopLifeModal = lazy(() =>
  import('./components/CoopLifeModal').then((m) => ({ default: m.CoopLifeModal }))
);

function createInitialHud(bestScore: number, muted: boolean): HudSnapshot {
  return {
    phase: 'loading',
    outcome: null,
    hp: 100,
    maxHp: 100,
    ghostHp: 100,
    stamina: 100,
    maxStamina: 100,
    isBlocking: false,
    isDodging: false,
    comboStep: 0,
    enemiesRemaining: 0,
    enemiesTotal: 0,
    wave: 1,
    score: 0,
    bestScore,
    hitsLanded: 0,
    parries: 0,
    damageTaken: 0,
    elapsedSec: 0,
    rank: 'B',
    muted,
    subtitleKey: null,
    subtitleSpeaker: null,
    interactPrompt: false,
    lowHpWarning: false,
    fpsEstimate: 60,
    playerX: 0,
    playerZ: 0,
    playerYaw: 0,
    minimapActors: [],
    mavlaRole: 'vanguard',
  };
}

const DEFAULT_PLAN: TacticalPlan = {
  roleId: 'vanguard',
  disguiseId: 'none',
  formationId: 'shield_wall',
  fortId: 'shivneri',
};

function SwarajyaGameShell() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SwarajyaGameEngine | null>(null);
  const [inputMgr, setInputMgr] = useState<InputManager | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [bindings, setBindings] = useState<ControlBindings>(() => loadControlBindings());
  const [phase, setPhase] = useState<GamePhase>('loading');
  const [loading, setLoading] = useState<LoadingProgress>({ progress: 5, stageKey: 'init' });
  const [hud, setHud] = useState<HudSnapshot>(() =>
    createInitialHud(loadBestScore(), loadSettings().muted)
  );
  const [contextLost, setContextLost] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'controls'>('general');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [warRoomOpen, setWarRoomOpen] = useState(false);
  const [empireMapOpen, setEmpireMapOpen] = useState(false);
  const [coopLifeOpen, setCoopLifeOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => loadStoredSession());
  const [tacticalPlan, setTacticalPlan] = useState<TacticalPlan>(DEFAULT_PLAN);

  const [caps, setCaps] = useState(() => detectDeviceCapabilities());

  const t = STRINGS[settings.language] || STRINGS.en;

  // Apply theme class cleanly to root HTML element
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Update body dataset state for semantic status
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Track responsive touch/mobile viewport changes
  useEffect(() => {
    const onResize = () => setCaps(detectDeviceCapabilities());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Hotkey M toggles Empire War Map; B toggles Co-op, Free Building & Vaidya Hub
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'KeyM' && !e.repeat && (phase === 'title' || phase === 'playing' || phase === 'paused')) {
        setEmpireMapOpen((prev) => !prev);
      } else if (e.code === 'KeyB' && !e.repeat && (phase === 'title' || phase === 'playing' || phase === 'paused')) {
        setCoopLifeOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase]);

  // Initialize Babylon.js SwarajyaGameEngine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new SwarajyaGameEngine(canvas, loadSettings(), {
      onLoadingProgress: (p) => setLoading(p),
      onHudUpdate: (snapshot) => setHud(snapshot),
      onPhaseChange: (nextPhase: GamePhase, _outcome: EndOutcome) => {
        setPhase(nextPhase);
        document.body.dataset.state = nextPhase;
      },
      onContextLost: () => setContextLost(true),
    });
    engine.setControlBindings(loadControlBindings());
    engineRef.current = engine;
    setInputMgr(engine.getInputManager());

    return () => {
      engine.dispose();
      engineRef.current = null;
      setInputMgr(null);
    };
  }, []);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  }, []);

  const handleBindingsChange = useCallback((next: ControlBindings) => {
    setBindings(next);
    saveControlBindings(next);
    engineRef.current?.setControlBindings(next);
  }, []);

  const handleChangeLanguage = useCallback(
    (language: LanguageCode) => {
      handleSettingsChange({ ...settings, language });
    },
    [handleSettingsChange, settings]
  );

  const handleStart = useCallback(() => {
    setSettingsOpen(false);
    setAboutOpen(false);
    setWarRoomOpen(false);
    engineRef.current?.startGame();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.setPaused(true);
  }, []);

  const handleResume = useCallback(() => {
    setSettingsOpen(false);
    engineRef.current?.setPaused(false);
  }, []);

  const handleMainMenu = useCallback(() => {
    setSettingsOpen(false);
    setAboutOpen(false);
    setWarRoomOpen(false);
    engineRef.current?.returnToTitle();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleDeployWarRoom = useCallback((plan: TacticalPlan) => {
    setTacticalPlan(plan);
    setWarRoomOpen(false);
    engineRef.current?.setMavlaRole(plan.roleId);
    engineRef.current?.startGame();
  }, []);

  const isMobileUi =
    settings.touchControls === 'always' ||
    (settings.touchControls === 'auto' && (caps.isTouch || caps.isMobileViewport));

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#161311] text-[#f4ede1]">
      <canvas
        ref={canvasRef}
        className="block h-full w-full outline-none"
        style={{ touchAction: 'none' }}
        aria-label="Chhatrapati: The Swarajya Saga 3D viewport"
      />

      {phase === 'loading' && <LoadingScreen loading={loading} t={t} />}

      {phase === 'title' && !settingsOpen && !aboutOpen && !warRoomOpen && !empireMapOpen && !authOpen && !coopLifeOpen && (
        <TitleScreen
          t={t}
          language={settings.language}
          onStart={handleStart}
          onOpenWarRoom={() => setWarRoomOpen(true)}
          onOpenEmpireMap={() => setEmpireMapOpen(true)}
          onOpenCoopLife={() => setCoopLifeOpen(true)}
          onOpenAuth={() => setAuthOpen(true)}
          authLabel={authSession?.displayName ?? null}
          onOpenSettings={() => {
            setSettingsTab('general');
            setSettingsOpen(true);
          }}
          onOpenAbout={() => setAboutOpen(true)}
          onChangeLanguage={handleChangeLanguage}
        />
      )}

      {(phase === 'playing' || phase === 'paused') && (
        <GameHUD
          hud={hud}
          bindings={bindings}
          t={t}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onRestart={handleStart}
          onOpenEmpireMap={() => setEmpireMapOpen(true)}
          isMobileUi={isMobileUi}
        />
      )}

      {phase === 'playing' && isMobileUi && (
        <MobileControls input={inputMgr} t={t} showInteract={hud.interactPrompt} />
      )}

      {phase === 'paused' && !settingsOpen && (
        <PauseModal
          t={t}
          onResume={handleResume}
          onRestart={handleStart}
          onOpenSettings={() => {
            setSettingsTab('general');
            setSettingsOpen(true);
          }}
          onOpenControls={() => {
            setSettingsTab('controls');
            setSettingsOpen(true);
          }}
          onMainMenu={handleMainMenu}
        />
      )}

      {phase === 'gameover' && (
        <EndModal hud={hud} t={t} onReplay={handleStart} onMainMenu={handleMainMenu} />
      )}

      <Suspense fallback={null}>
        {settingsOpen && (
          <SettingsModal
            settings={settings}
            bindings={bindings}
            initialTab={settingsTab}
            t={t}
            onChange={handleSettingsChange}
            onChangeBindings={handleBindingsChange}
            onRemappingChange={(active) => engineRef.current?.setRemappingSuspended(active)}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {aboutOpen && <AboutModal t={t} onClose={() => setAboutOpen(false)} />}

        {warRoomOpen && (
          <WarRoomModal
            initialPlan={tacticalPlan}
            onDeploy={handleDeployWarRoom}
            onClose={() => setWarRoomOpen(false)}
          />
        )}

        {empireMapOpen && (
          <EmpireMapModal
            open={empireMapOpen}
            playerRole={tacticalPlan.roleId}
            authSession={authSession}
            onOpenAuth={() => setAuthOpen(true)}
            onClose={() => setEmpireMapOpen(false)}
            onEnter3DBattle={() => {
              setEmpireMapOpen(false);
              handleStart();
            }}
          />
        )}

        {authOpen && (
          <AuthModal
            open={authOpen}
            session={authSession}
            onSessionChange={setAuthSession}
            onClose={() => setAuthOpen(false)}
          />
        )}

        {coopLifeOpen && (
          <CoopLifeModal
            open={coopLifeOpen}
            authSession={authSession}
            playerPos={{ x: hud.playerX, z: hud.playerZ }}
            onClose={() => setCoopLifeOpen(false)}
            onHorseMountChange={(mounted) => engineRef.current?.setHorseMounted(mounted)}
            onBuildingsSync={(blds) => engineRef.current?.syncCoopBuildings(blds)}
          />
        )}
      </Suspense>

      {contextLost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="hud-panel max-w-sm rounded-lg p-6 text-center">
            <h2 className="font-display text-xl font-bold text-[#df631b]">
              Graphics Context Lost
            </h2>
            <p className="mt-2 text-xs text-[#baa990]">
              Your browser interrupted WebGL rendering. Reload to resume the game.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded bg-[#c95012] px-5 py-2.5 text-sm font-semibold text-white"
            >
              Reload Game
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <SwarajyaGameShell />
    </ErrorBoundary>
  );
}

export default App;

import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { EndModal } from './components/EndModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GameHUD } from './components/GameHUD';
import { LoadingScreen } from './components/LoadingScreen';
import { MobileControls } from './components/MobileControls';
import { PauseModal } from './components/PauseModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import type { TacticalPlan } from './components/WarRoomModal';
import { ShivajiVoiceEngine } from './game/audio/ShivajiVoiceEngine';
import {
  loadControlBindings,
  saveControlBindings,
  type ControlBindings,
} from './game/controls';
import { SwarajyaGameEngine } from './game/engine';
import {
  detectDeviceCapabilities,
  loadBestScore,
  loadSettings,
  saveSettings,
} from './game/settings';
import { STRINGS } from './i18n/strings';
import {
  SocketClient,
  mapToNetworkMavlaRole,
  type IntelDropEvent,
  type SocketStatus,
} from './net/SocketClient';
import {
  getAllowedBridgeOrigins,
  postBridgeMessage,
  validateIncomingBridgeMessage,
} from './services/postMessageBridge';
import type {
  EndOutcome,
  GamePhase,
  GameSettings,
  HudSnapshot,
  LanguageCode,
  LoadingProgress,
} from './types/game';

const WarRoomModal = lazy(() => import('./components/WarRoomModal'));
const AboutModal = lazy(() =>
  import('./components/AboutModal').then((m) => ({ default: m.AboutModal }))
);

const DEFAULT_TACTICAL_PLAN: TacticalPlan = {
  roleId: 'vanguard',
  disguiseId: 'none',
  formationId: 'shield_wall',
  fortId: 'shivneri',
};

const INITIAL_HUD: HudSnapshot = {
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
  enemiesRemaining: 3,
  enemiesTotal: 7,
  wave: 1,
  score: 0,
  bestScore: loadBestScore(),
  hitsLanded: 0,
  parries: 0,
  damageTaken: 0,
  elapsedSec: 0,
  rank: 'C',
  muted: false,
  subtitleKey: null,
  subtitleSpeaker: null,
  interactPrompt: false,
  lowHpWarning: false,
  fpsEstimate: 60,
  playerX: 0,
  playerZ: -6.5,
  playerYaw: 0,
  minimapActors: [],
};

function GameShell() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SwarajyaGameEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [bindings, setBindings] = useState<ControlBindings>(() => loadControlBindings());
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  const [loading, setLoading] = useState<LoadingProgress>({
    progress: 5,
    stageKey: 'init',
  });
  const [phase, setPhase] = useState<GamePhase>('loading');
  const [outcome, setOutcome] = useState<EndOutcome>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'general' | 'controls'>('general');
  const [showAbout, setShowAbout] = useState(false);
  const [showWarRoom, setShowWarRoom] = useState(false);
  const [tacticalPlan, setTacticalPlan] = useState<TacticalPlan>(DEFAULT_TACTICAL_PLAN);
  const [contextLost, setContextLost] = useState(false);
  const [netStatus, setNetStatus] = useState<SocketStatus>('disconnected');
  const [netPeers, setNetPeers] = useState(1);
  const [netRttMs, setNetRttMs] = useState<number | null>(null);
  const [lastIntelToast, setLastIntelToast] = useState<string | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 900
  );
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const socketRef = useRef<SocketClient | null>(null);
  const voiceRef = useRef<ShivajiVoiceEngine | null>(null);
  const hudRef = useRef<HudSnapshot>(INITIAL_HUD);
  hudRef.current = hud;

  const t = STRINGS[settings.language];

  // Sync Tailwind dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Track responsive mobile viewport
  useEffect(() => {
    const caps = detectDeviceCapabilities();
    setIsTouchDevice(caps.isTouch);
    const onResize = () => {
      setIsMobileViewport(window.innerWidth <= 900 || window.innerHeight <= 560);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Secure cross-origin postMessage listener (origin allowlist + typed schema)
  useEffect(() => {
    const allowed = getAllowedBridgeOrigins();
    const onMessage = (event: MessageEvent) => {
      const parsed = validateIncomingBridgeMessage(event.origin, event.data, allowed);
      if (!parsed.valid) return;
      if (parsed.message.type === 'SWARAJYA_PING' && event.source === window.parent) {
        postBridgeMessage(
          window.parent,
          event.origin,
          {
            channel: 'swarajya.bridge.v1',
            type: 'SWARAJYA_PONG',
            nonce: parsed.message.nonce,
          },
          allowed
        );
      } else if (parsed.message.type === 'SWARAJYA_SET_LANG') {
        const lang = parsed.message.payload?.lang;
        if (lang === 'en' || lang === 'mr' || lang === 'hi') {
          setSettings((prev) => {
            const next = { ...prev, language: lang };
            saveSettings(next);
            return next;
          });
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Mount isolated Babylon.js game engine once (never recreated on HUD updates)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const instance = new SwarajyaGameEngine(canvas, settingsRef.current, {
      onLoadingProgress: (p) => setLoading(p),
      onHudUpdate: (snap) => setHud(snap),
      onPhaseChange: (nextPhase, nextOutcome) => {
        setPhase(nextPhase);
        setOutcome(nextOutcome);
        if (nextPhase === 'playing') {
          setShowSettings(false);
          setShowAbout(false);
        }
      },
      onContextLost: () => setContextLost(true),
    });

    instance.setControlBindings(bindingsRef.current);
    engineRef.current = instance;

    return () => {
      instance.dispose();
      engineRef.current = null;
    };
  }, []);

  // Initialize ShivajiVoiceEngine & live WebSocket SocketClient (/ws)
  useEffect(() => {
    const voice = new ShivajiVoiceEngine();
    voice.setMuted(settingsRef.current.muted);
    voice.setVolume(settingsRef.current.masterVolume);
    voiceRef.current = voice;

    const client = new SocketClient({
      onStatus: (status, rttMs) => {
        setNetStatus(status);
        setNetRttMs(rttMs);
      },
      onSnapshot: (_peers, _serverTick, roomPeerCount) => {
        setNetPeers(roomPeerCount);
      },
      onIntelDrop: (intel: IntelDropEvent) => {
        setLastIntelToast(`${intel.senderName}: ${intel.summary}`);
        voice.enqueueOrder({
          cueId: `intel_${intel.intelKind}`,
          speaker: 'shivaji',
          priority: 2,
          subtitleText: intel.summary,
          lang: settingsRef.current.language,
        });
        setTimeout(() => setLastIntelToast(null), 5000);
      },
    });
    socketRef.current = client;
    client.connect({
      roomId: 'shivneri_01',
      role: mapToNetworkMavlaRole(DEFAULT_TACTICAL_PLAN.roleId),
      disguise: DEFAULT_TACTICAL_PLAN.disguiseId,
      isGuest: true,
    });

    // 20 Hz state_frame emitter during active gameplay
    const emitter = setInterval(() => {
      const snap = hudRef.current;
      if (snap.phase !== 'playing') return;
      client.sendStateFrame({
        x: snap.playerX,
        y: 0,
        z: snap.playerZ,
        yaw: snap.playerYaw,
        animState: snap.isDodging ? 'dodge_roll' : snap.isBlocking ? 'shield_block' : 'idle',
        animPhase: (Date.now() % 1000) / 1000,
        slopeNormal: { x: 0, y: 1, z: 0 },
        disguise: 'none',
      });
    }, 50);

    return () => {
      clearInterval(emitter);
      client.disconnect();
      socketRef.current = null;
      voice.dispose();
      voiceRef.current = null;
    };
  }, []);

  const handleSettingsChange = (next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
    voiceRef.current?.setMuted(next.muted);
    voiceRef.current?.setVolume(next.masterVolume);
  };

  const handleChangeBindings = (next: ControlBindings) => {
    setBindings(next);
    saveControlBindings(next);
    engineRef.current?.setControlBindings(next);
  };

  const handleLanguageChange = (language: LanguageCode) => {
    handleSettingsChange({ ...settings, language });
  };

  const handleStart = () => {
    engineRef.current?.setMavlaRole(tacticalPlan.roleId);
    engineRef.current?.startGame();
    canvasRef.current?.focus();
  };

  const handleDeployPlan = (plan: TacticalPlan) => {
    setTacticalPlan(plan);
    setShowWarRoom(false);
    socketRef.current?.updateIdentity({
      role: mapToNetworkMavlaRole(plan.roleId),
      disguise: plan.disguiseId,
      roomId: `${plan.fortId}_01`,
    });
    engineRef.current?.setMavlaRole(plan.roleId);
    engineRef.current?.startGame();
    voiceRef.current?.enqueueOrder({
      cueId: 'deploy_order',
      speaker: 'shivaji',
      priority: 3,
      subtitleText: 'Hold formation, Mavlas — secure the fort courtyard for Swarajya!',
      lang: settingsRef.current.language,
      worldPos: { x: 0, y: 1.4, z: -19.8 },
    });
    canvasRef.current?.focus();
  };

  const handleToggleMute = () => {
    const next = { ...settings, muted: !settings.muted };
    handleSettingsChange(next);
  };

  const showTouchControls =
    phase === 'playing' &&
    !showSettings &&
    !showAbout &&
    !showWarRoom &&
    (settings.touchControls === 'always' ||
      (settings.touchControls === 'auto' && (isTouchDevice || isMobileViewport)));

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#161311]">
      {/* Isolated full-viewport Babylon.js WebGL canvas */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        tabIndex={0}
        className="block h-full w-full outline-none touch-none"
      />

      {contextLost && (
        <main className="fixed inset-0 z-50 flex items-center justify-center bg-[#161311]/95 p-6 text-center text-[#f4ede1]">
          <div className="hud-panel max-w-sm rounded-lg p-6">
            <h1 className="font-display text-xl font-bold text-[#df631b]">
              Graphics Context Interrupted
            </h1>
            <p className="mt-2 text-xs opacity-80">
              Your browser paused the 3D renderer. Reload to restore Shivneri Fort.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded bg-[#c95012] px-5 py-2 text-xs font-bold text-white"
            >
              Reload
            </button>
          </div>
        </main>
      )}

      {phase === 'loading' && <LoadingScreen loading={loading} t={t} />}

      {phase === 'title' && !showSettings && !showAbout && !showWarRoom && (
        <TitleScreen
          t={t}
          language={settings.language}
          onStart={handleStart}
          onOpenWarRoom={() => setShowWarRoom(true)}
          onOpenSettings={() => {
            setSettingsInitialTab('general');
            setShowSettings(true);
          }}
          onOpenAbout={() => setShowAbout(true)}
          onChangeLanguage={handleLanguageChange}
        />
      )}

      {phase === 'playing' && (
        <>
          <GameHUD
            hud={hud}
            bindings={bindings}
            t={t}
            onPause={() => engineRef.current?.setPaused(true)}
            onToggleMute={handleToggleMute}
            onRestart={handleStart}
            isMobileUi={showTouchControls}
          />
          <div className="pointer-events-none fixed top-4 right-[142px] z-20 hidden items-center gap-1.5 rounded-full border border-[#39E879]/35 bg-[#0A0A0A]/84 px-2.5 py-1 text-[10px] font-semibold text-[#d6e0db] sm:flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                netStatus === 'connected' ? 'bg-[#39E879]' : 'bg-[#00C8D7]'
              }`}
            />
            <span className="font-mono-num whitespace-nowrap">
              {netStatus === 'connected'
                ? `LIVE · ${netPeers} Mavla${netPeers === 1 ? '' : 's'}${netRttMs !== null ? ` · ${netRttMs}ms` : ''}`
                : netStatus.toUpperCase()}
            </span>
          </div>
          {lastIntelToast && (
            <div className="hud-panel fixed top-16 left-1/2 z-20 -translate-x-1/2 rounded border-[#00C8D7]/50 px-3 py-1.5 text-xs font-medium text-[#00C8D7]">
              Pigeon Intel · {lastIntelToast}
            </div>
          )}
          {showTouchControls && (
            <MobileControls
              input={engineRef.current?.getInputManager() ?? null}
              t={t}
              showInteract={hud.interactPrompt}
            />
          )}
        </>
      )}

      {phase === 'paused' && !showSettings && (
        <PauseModal
          t={t}
          onResume={() => engineRef.current?.setPaused(false)}
          onRestart={handleStart}
          onOpenSettings={() => {
            setSettingsInitialTab('general');
            setShowSettings(true);
          }}
          onOpenControls={() => {
            setSettingsInitialTab('controls');
            setShowSettings(true);
          }}
          onMainMenu={() => engineRef.current?.returnToTitle()}
        />
      )}

      {phase === 'gameover' && (
        <EndModal
          hud={{ ...hud, outcome }}
          t={t}
          onReplay={handleStart}
          onMainMenu={() => engineRef.current?.returnToTitle()}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          bindings={bindings}
          initialTab={settingsInitialTab}
          t={t}
          onChange={handleSettingsChange}
          onChangeBindings={handleChangeBindings}
          onRemappingChange={(active) => engineRef.current?.setRemappingSuspended(active)}
          onClose={() => {
            engineRef.current?.setRemappingSuspended(false);
            setShowSettings(false);
          }}
        />
      )}

      {showAbout && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 text-sm font-semibold text-[#39E879]">
              Loading Chronicle...
            </div>
          }
        >
          <AboutModal t={t} onClose={() => setShowAbout(false)} />
        </Suspense>
      )}

      {showWarRoom && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 text-sm font-semibold text-[#39E879]">
              Loading War Room...
            </div>
          }
        >
          <WarRoomModal
            initialPlan={tacticalPlan}
            onDeploy={handleDeployPlan}
            onClose={() => setShowWarRoom(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GameShell />
    </ErrorBoundary>
  );
}

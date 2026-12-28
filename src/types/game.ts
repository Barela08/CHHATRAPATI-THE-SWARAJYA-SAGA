export type GamePhase = 'loading' | 'title' | 'playing' | 'paused' | 'gameover';

export type EndOutcome = 'victory' | 'defeat' | null;

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type LanguageCode = 'en' | 'mr' | 'hi';

export type ThemeMode = 'dark' | 'light';

export type TouchMode = 'auto' | 'always' | 'off';

export type AtmosphereMode = 'clear' | 'monsoon_rain' | 'night_watch';

export type EnemyArchetype = 'swordsman' | 'shieldbearer' | 'spearman';

export type EnemyAiState =
  | 'idle'
  | 'patrol'
  | 'approach'
  | 'circle'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'stagger'
  | 'ko';

export type PlayerAction =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'attack_windup'
  | 'attack_active'
  | 'attack_recover'
  | 'block'
  | 'dodge'
  | 'stagger'
  | 'ko';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AabbCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  blocksCamera?: boolean;
}

export interface GameSettings {
  quality: GraphicsQuality;
  renderScale: number; // 0.65 - 1.0
  shadows: boolean;
  fogEnabled: boolean;
  atmosphere: AtmosphereMode;
  masterVolume: number; // 0 - 1
  sfxVolume: number; // 0 - 1
  ambienceVolume: number; // 0 - 1
  muted: boolean;
  mouseSensitivity: number; // 0.4 - 2.0
  invertY: boolean;
  language: LanguageCode;
  theme: ThemeMode;
  touchControls: TouchMode;
}

export interface MinimapActor {
  x: number;
  z: number;
  yaw?: number;
  kind: 'player' | 'enemy' | 'shivaji' | 'objective';
  archetype?: EnemyArchetype;
  alive: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  outcome: EndOutcome;
  hp: number;
  maxHp: number;
  ghostHp: number;
  stamina: number;
  maxStamina: number;
  isBlocking: boolean;
  isDodging: boolean;
  comboStep: number;
  enemiesRemaining: number;
  enemiesTotal: number;
  wave: number;
  score: number;
  bestScore: number;
  hitsLanded: number;
  parries: number;
  damageTaken: number;
  elapsedSec: number;
  rank: 'S' | 'A' | 'B' | 'C';
  muted: boolean;
  subtitleKey: string | null;
  subtitleSpeaker: 'shivaji' | 'mavla' | 'system' | null;
  interactPrompt: boolean;
  lowHpWarning: boolean;
  fpsEstimate: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  camYaw?: number;
  isAttacking?: boolean;
  armedSwingDir?: 'left' | 'right' | 'overhead' | 'thrust';
  activeSwingDir?: 'left' | 'right' | 'overhead' | 'thrust';
  isParrying?: boolean;
  isCrouching?: boolean;
  pointerLocked?: boolean;
  minimapActors: MinimapActor[];
  mavlaRole?: 'vanguard' | 'jasoos' | 'climber' | 'raider';
}

export interface LoadingProgress {
  progress: number; // 0 to 100
  stageKey: 'init' | 'terrain' | 'fort' | 'characters' | 'audio' | 'ready';
}

export interface SubtitleEvent {
  speaker: 'shivaji' | 'mavla' | 'system';
  key: string;
  durationSec: number;
}

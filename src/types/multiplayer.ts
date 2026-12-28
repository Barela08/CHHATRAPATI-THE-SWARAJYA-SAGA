/**
 * Authoritative multiplayer architecture interfaces prepared for Phase 2+.
 *
 * NOTE: Phase 1 is a genuine single-player local prototype. No simulated or
 * fake online players are spawned here. These contracts define the strict
 * client-server boundary for the upcoming WebSocket authoritative game server.
 */

export type MultiplayerMode =
  | 'coop_campaign'
  | 'fort_mission'
  | 'battlefield_team'
  | 'fort_defence'
  | 'army_operations'
  | 'training_grounds'
  | 'historical_event';

export type ConnectionStatus =
  | 'offline_local'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type UserRole = 'mavla' | 'subhedar' | 'admin';

export interface PlayerIdentity {
  playerId: string;
  displayName: string;
  role: UserRole;
  regiment: string;
  authToken?: string; // Server-issued JWT/session token, never trusted from client storage alone
}

export interface MatchRoom {
  roomId: string;
  mode: MultiplayerMode;
  missionId: string;
  hostPlayerId: string;
  maxPlayers: number;
  players: PlayerIdentity[];
  state: 'lobby' | 'loading' | 'active' | 'completed';
  region: string;
  createdAtIso: string;
}

export interface ClientInputFrame {
  seq: number;
  clientTimestampMs: number;
  moveX: number; // clamped [-1, 1]
  moveZ: number; // clamped [-1, 1]
  yaw: number;
  sprint: boolean;
  jump: boolean;
  attack: boolean;
  block: boolean;
  dodge: boolean;
}

export interface AuthoritativeEntityState {
  entityId: string;
  kind: 'player' | 'enemy' | 'commander_ai';
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  yaw: number;
  hp: number;
  maxHp: number;
  action: string;
  serverTick: number;
}

export interface NetworkSnapshot {
  roomId: string;
  serverTick: number;
  serverTimestampMs: number;
  ackInputSeq: number;
  entities: AuthoritativeEntityState[];
  objectivesCompleted: string[];
}

export interface ServerCombatEvent {
  eventId: string; // idempotency guard
  serverTick: number;
  attackerId: string;
  defenderId: string;
  damageApplied: number;
  blocked: boolean;
  parried: boolean;
  isKo: boolean;
}

export interface IMultiplayerTransport {
  readonly status: ConnectionStatus;
  connect(serverUrl: string, identity: PlayerIdentity): Promise<void>;
  disconnect(): Promise<void>;
  joinRoom(roomId: string): Promise<MatchRoom>;
  leaveRoom(): Promise<void>;
  sendInput(frame: ClientInputFrame): void;
  onSnapshot(handler: (snapshot: NetworkSnapshot) => void): () => void;
  onCombatEvent(handler: (event: ServerCombatEvent) => void): () => void;
}

export const PHASE1_FEATURE_FLAGS = {
  authoritativeMultiplayerServer: false,
  shivajiIndependentAi: true,
  proceduralAudio: true,
  adaptiveGraphics: true,
  mobileTouchControls: true,
} as const;

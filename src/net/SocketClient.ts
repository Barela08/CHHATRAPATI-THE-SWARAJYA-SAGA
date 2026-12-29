/**
 * Live WebSocket Client for "Chhatrapati: The Swarajya Saga".
 * Connects to server/roomLoop.ts (`/ws` on same origin or VITE_MULTIPLAYER_WS_URL).
 *
 * Handles:
 * - Instant guest quick-join (strictly Mavla-only roles)
 * - Automatic exponential-backoff reconnects
 * - Ping/pong latency heartbeats
 * - 20Hz state_frame emission & AOI peer snapshot delivery
 * - Jasoosi `intel_drop` pigeon broadcast events
 */

export type ClientMavlaRole = 'vanguard' | 'jasoos_scout' | 'cliff_climber' | 'sea_raider';

export interface PeerSnapshot {
  peerId: string;
  displayName: string;
  role: ClientMavlaRole;
  isGuest: boolean;
  roomId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  animState: string;
  animPhase: number;
  swingDir?: 'none' | 'left' | 'right' | 'overhead' | 'thrust';
  isBlocking?: boolean;
  slopeNormal: { x: number; y: number; z: number };
  disguise: string;
  lastSeq: number;
  updatedAtMs: number;
}

export interface IntelDropEvent {
  eventId: string;
  fortId: string;
  intelKind: 'patrol_timings' | 'hidden_tunnel' | 'treasury_location' | 'guard_relief';
  senderId: string;
  senderName: string;
  summary: string;
  deliveredAtIso: string;
}

export interface LocalFrameInput {
  x: number;
  y: number;
  z: number;
  yaw: number;
  animState: string;
  animPhase: number;
  swingDir?: 'none' | 'left' | 'right' | 'overhead' | 'thrust';
  isBlocking?: boolean;
  slopeNormal: { x: number; y: number; z: number };
  disguise: string;
}

export type SocketStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface FortFlagSwapMessage {
  fortId: string;
  previousController: string;
  newController: string;
  hoistedBy: string;
  shivajiOrderMr: string;
  shivajiOrderHi: string;
  broadcastAtIso?: string;
}

export interface SocketClientCallbacks {
  onStatus?: (status: SocketStatus, rttMs: number | null) => void;
  onWelcome?: (peerId: string, tickHz: number) => void;
  onSnapshot?: (peers: PeerSnapshot[], serverTick: number, roomPeerCount: number) => void;
  onIntelDrop?: (intel: IntelDropEvent) => void;
  onFortFlagSwap?: (event: FortFlagSwapMessage) => void;
  onWorldEvent?: (event: Record<string, unknown>) => void;
  onArmyDispatched?: (movement: Record<string, unknown>, army: Record<string, unknown>) => void;
  onEconomyUpdated?: (economy: Record<string, unknown>) => void;
  onBuildingChanged?: (action: string, building: Record<string, unknown>) => void;
  onPlayerLifeChanged?: (action: string, player: Record<string, unknown>) => void;
  onPartyChanged?: (party: Record<string, unknown>) => void;
  onError?: (message: string) => void;
}

export function resolveDefaultWsUrl(): string {
  const configured = (import.meta.env as Record<string, string | undefined> | undefined)
    ?.VITE_MULTIPLAYER_WS_URL;
  if (configured && configured.trim().length > 0) return configured.trim();
  if (typeof window === 'undefined') return 'ws://localhost:3080/ws';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

/** Normalize UI role IDs to strict server Mavla role contract */
export function mapToNetworkMavlaRole(role: string): ClientMavlaRole {
  if (role === 'jasoos' || role === 'jasoos_scout') return 'jasoos_scout';
  if (role === 'climber' || role === 'cliff_climber') return 'cliff_climber';
  if (role === 'raider' || role === 'sea_raider') return 'sea_raider';
  return 'vanguard';
}

export class SocketClient {
  private ws: WebSocket | null = null;
  private url: string;
  private callbacks: SocketClientCallbacks;
  private roomId = 'shivneri_01';
  private displayName = 'Mavla-Guest';
  private role: ClientMavlaRole = 'vanguard';
  private disguise = 'none';
  private isGuest = true;

  private seq = 0;
  private peerId: string | null = null;
  private status: SocketStatus = 'disconnected';
  private intentionalClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lastPingSentMs = 0;
  private lastRttMs: number | null = null;

  constructor(callbacks: SocketClientCallbacks = {}, customUrl?: string) {
    this.callbacks = callbacks;
    this.url = customUrl ?? resolveDefaultWsUrl();
  }

  public getStatus(): SocketStatus {
    return this.status;
  }

  public getPeerId(): string | null {
    return this.peerId;
  }

  public connect(options: {
    roomId?: string;
    displayName?: string;
    role: ClientMavlaRole;
    disguise?: string;
    isGuest?: boolean;
  }): void {
    this.intentionalClose = false;
    this.roomId = options.roomId ?? 'shivneri_01';
    this.displayName = options.displayName ?? `Mavla-${Math.floor(100 + Math.random() * 900)}`;
    this.role = mapToNetworkMavlaRole(options.role);
    this.disguise = options.disguise ?? 'none';
    this.isGuest = options.isGuest !== false;

    this.openSocket(false);
  }

  public updateIdentity(patch: Partial<{ role: ClientMavlaRole; disguise: string; roomId: string }>): void {
    if (patch.role) this.role = mapToNetworkMavlaRole(patch.role);
    if (patch.disguise) this.disguise = patch.disguise;
    if (patch.roomId) this.roomId = patch.roomId;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendJoin();
    }
  }

  public sendStateFrame(frame: LocalFrameInput): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.seq += 1;
    this.ws.send(
      JSON.stringify({
        type: 'state_frame',
        seq: this.seq,
        ...frame,
      })
    );
  }

  public sendIntelDrop(payload: {
    fortId: string;
    intelKind: IntelDropEvent['intelKind'];
    summary: string;
  }): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(
      JSON.stringify({
        type: 'intel_drop',
        eventId: `intel_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        ...payload,
      })
    );
    return true;
  }

  public disconnect(): void {
    this.intentionalClose = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private openSocket(isReconnect: boolean): void {
    this.clearTimers();
    this.setStatus(isReconnect ? 'reconnecting' : 'connecting');

    try {
      const socket = new WebSocket(this.url);
      this.ws = socket;

      socket.onopen = () => {
        this.reconnectAttempts = 0;
        this.setStatus('connected');
        this.sendJoin();
        this.startHeartbeat();
      };

      socket.onmessage = (event) => {
        this.handleMessage(String(event.data));
      };

      socket.onclose = () => {
        this.clearTimers();
        this.ws = null;
        if (!this.intentionalClose) {
          this.scheduleReconnect();
        } else {
          this.setStatus('disconnected');
        }
      };

      socket.onerror = () => {
        this.callbacks.onError?.('WebSocket transport error.');
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private sendJoin(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'join',
        roomId: this.roomId,
        displayName: this.displayName,
        role: this.role,
        disguise: this.disguise,
        isGuest: this.isGuest,
      })
    );
  }

  private handleMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    if (msg.type === 'welcome' && typeof msg.peerId === 'string') {
      this.peerId = msg.peerId;
      this.callbacks.onWelcome?.(msg.peerId, Number(msg.tickHz) || 20);
      return;
    }

    if (msg.type === 'pong') {
      if (this.lastPingSentMs > 0) {
        this.lastRttMs = Math.max(0, Date.now() - this.lastPingSentMs);
        this.callbacks.onStatus?.(this.status, this.lastRttMs);
      }
      return;
    }

    if (msg.type === 'snapshot' && Array.isArray(msg.peers)) {
      this.callbacks.onSnapshot?.(
        msg.peers as PeerSnapshot[],
        Number(msg.serverTick) || 0,
        Number(msg.roomPeerCount) || msg.peers.length
      );
      return;
    }

    if (msg.type === 'intel_drop' && msg.intel && typeof msg.intel === 'object') {
      this.callbacks.onIntelDrop?.(msg.intel as IntelDropEvent);
      return;
    }

    if (msg.type === 'fort_flag_swap' && typeof msg.fortId === 'string') {
      this.callbacks.onFortFlagSwap?.({
        fortId: msg.fortId,
        previousController: String(msg.previousController || ''),
        newController: String(msg.newController || ''),
        hoistedBy: String(msg.hoistedBy || ''),
        shivajiOrderMr: String(msg.shivajiOrderMr || ''),
        shivajiOrderHi: String(msg.shivajiOrderHi || ''),
        broadcastAtIso: typeof msg.broadcastAtIso === 'string' ? msg.broadcastAtIso : undefined,
      });
      return;
    }

    if (msg.type === 'world_event' && msg.event && typeof msg.event === 'object') {
      this.callbacks.onWorldEvent?.(msg.event as Record<string, unknown>);
      return;
    }

    if (msg.type === 'army_dispatched' && msg.movement && msg.army) {
      this.callbacks.onArmyDispatched?.(
        msg.movement as Record<string, unknown>,
        msg.army as Record<string, unknown>
      );
      return;
    }

    if (msg.type === 'economy_updated' && msg.economy && typeof msg.economy === 'object') {
      this.callbacks.onEconomyUpdated?.(msg.economy as Record<string, unknown>);
      return;
    }

    if (msg.type === 'building_changed' && typeof msg.action === 'string' && msg.building && typeof msg.building === 'object') {
      this.callbacks.onBuildingChanged?.(msg.action, msg.building as Record<string, unknown>);
      return;
    }

    if (msg.type === 'player_life_changed' && typeof msg.action === 'string' && msg.player && typeof msg.player === 'object') {
      this.callbacks.onPlayerLifeChanged?.(msg.action, msg.player as Record<string, unknown>);
      return;
    }

    if (msg.type === 'party_changed' && msg.party && typeof msg.party === 'object') {
      this.callbacks.onPartyChanged?.(msg.party as Record<string, unknown>);
      return;
    }

    if (msg.type === 'server_drain') {
      const waitMs = Math.max(250, Math.min(5000, Number(msg.reconnectAfterMs) || 1200));
      this.setStatus('reconnecting');
      this.clearTimers();
      this.reconnectTimer = setTimeout(() => {
        if (!this.intentionalClose) {
          const prev = this.ws;
          if (prev) {
            prev.onclose = null;
            prev.onmessage = null;
            prev.onerror = null;
            try {
              prev.close(1000, 'rolling_update_drain');
            } catch {
              // Ignore already closed socket
            }
          }
          this.openSocket(true);
        }
      }, waitMs);
      return;
    }

    if (msg.type === 'error' && typeof msg.message === 'string') {
      this.callbacks.onError?.(msg.message);
    }
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.lastPingSentMs = Date.now();
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 10_000);
  }

  private scheduleReconnect(): void {
    this.setStatus('reconnecting');
    const delayMs = Math.min(12_000, 1000 * Math.pow(1.6, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      if (!this.intentionalClose) {
        this.openSocket(true);
      }
    }, delayMs);
  }

  private clearTimers(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setStatus(next: SocketStatus): void {
    this.status = next;
    this.callbacks.onStatus?.(next, this.lastRttMs);
  }
}

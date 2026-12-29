import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { RoomHealthStats } from './health';

/**
 * Authoritative 20Hz WebSocket Room Loop for "Chhatrapati: The Swarajya Saga".
 *
 * Enforces:
 * - Strictly Mavla-only player roles: vanguard, jasoos_scout, cliff_climber, sea_raider.
 *   (Chhatrapati Shivaji Maharaj is strictly an independent AI commander NPC.)
 * - Instant guest quick-join session assignment (optional verified account token later).
 * - Area-of-Interest (AOI) spatial peer snapshot filtering at 20Hz.
 * - Heartbeat ping/pong eviction for dropped mobile connections.
 * - Idempotent Jasoosi `intel_drop` pigeon events broadcast across room peers.
 */

export const MAVLA_NETWORK_ROLES = [
  'vanguard',
  'jasoos_scout',
  'cliff_climber',
  'sea_raider',
] as const;

export type NetworkMavlaRole = (typeof MAVLA_NETWORK_ROLES)[number];

export interface SlopeNormal {
  x: number;
  y: number;
  z: number;
}

export type NetworkSwingDir = 'none' | 'left' | 'right' | 'overhead' | 'thrust';

export const VALID_SWING_DIRS: readonly NetworkSwingDir[] = [
  'none',
  'left',
  'right',
  'overhead',
  'thrust',
] as const;

export interface PeerState {
  peerId: string;
  displayName: string;
  role: NetworkMavlaRole;
  isGuest: boolean;
  roomId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  animState: string;
  animPhase: number;
  swingDir: NetworkSwingDir;
  isBlocking: boolean;
  slopeNormal: SlopeNormal;
  disguise: string;
  lastSeq: number;
  updatedAtMs: number;
}

export interface IntelDropPayload {
  eventId: string;
  fortId: string;
  intelKind: 'patrol_timings' | 'hidden_tunnel' | 'treasury_location' | 'guard_relief';
  senderId: string;
  senderName: string;
  summary: string;
  deliveredAtIso: string;
}

interface ConnectedPeer {
  socket: WebSocket;
  state: PeerState;
  alive: boolean;
}

const TICK_HZ = 20;
const TICK_MS = 1000 / TICK_HZ;
const HEARTBEAT_MS = 15_000;
export const AOI_RADIUS_METERS = 120;
const MAX_ROOM_PEERS = 32;
const MAX_PAYLOAD_BYTES = 8 * 1024;

export function sanitizeSwingDir(raw: unknown): NetworkSwingDir {
  if (typeof raw !== 'string') return 'none';
  const normalized = raw.trim().toLowerCase();
  return (VALID_SWING_DIRS as readonly string[]).includes(normalized)
    ? (normalized as NetworkSwingDir)
    : 'none';
}

export function isValidMavlaRole(role: unknown): role is NetworkMavlaRole {
  return (
    typeof role === 'string' &&
    (MAVLA_NETWORK_ROLES as readonly string[]).includes(role)
  );
}

function sanitizeNumber(value: unknown, min: number, max: number, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Number(Math.max(min, Math.min(max, value)).toFixed(3));
}

function sanitizeString(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : fallback;
}

export function normalizeSlopeNormal(raw: unknown): SlopeNormal {
  if (!raw || typeof raw !== 'object') return { x: 0, y: 1, z: 0 };
  const n = raw as Record<string, unknown>;
  const x = sanitizeNumber(n.x, -1, 1, 0);
  const y = sanitizeNumber(n.y, 0.1, 1, 1);
  const z = sanitizeNumber(n.z, -1, 1, 0);
  const len = Math.hypot(x, y, z) || 1;
  return {
    x: Number((x / len).toFixed(3)),
    y: Number((y / len).toFixed(3)),
    z: Number((z / len).toFixed(3)),
  };
}

export class SwarajyaRoomLoop {
  private wss: WebSocketServer;
  private rooms = new Map<string, Map<string, ConnectedPeer>>();
  private intelSeenIds = new Set<string>();
  private tickTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private serverTick = 0;
  private totalIntelDrops = 0;
  private draining = false;
  private frameLimiter = new Map<string, { count: number; resetAt: number }>();
  private intelLimiter = new Map<string, { count: number; resetAt: number }>();

  constructor(httpServer: HttpServer, path = '/ws') {
    this.wss = new WebSocketServer({
      server: httpServer,
      path,
      maxPayload: MAX_PAYLOAD_BYTES,
    });

    this.wss.on('connection', (socket) => this.handleConnection(socket));

    this.tickTimer = setInterval(() => this.broadcastSnapshots(), TICK_MS);
    this.heartbeatTimer = setInterval(() => this.runHeartbeat(), HEARTBEAT_MS);
  }

  public getStats(): RoomHealthStats {
    let connectedPeers = 0;
    for (const room of this.rooms.values()) {
      connectedPeers += room.size;
    }
    return {
      activeRooms: this.rooms.size,
      connectedPeers,
      tickHz: TICK_HZ,
      totalIntelDrops: this.totalIntelDrops,
      draining: this.draining,
    };
  }

  public isDraining(): boolean {
    return this.draining;
  }

  public beginDrain(reconnectAfterMs = 1200): void {
    if (this.draining) return;
    this.draining = true;
    for (const room of this.rooms.values()) {
      for (const peer of room.values()) {
        this.safeSend(peer.socket, {
          type: 'server_drain',
          reason: 'rolling_update',
          reconnectAfterMs,
          roomId: peer.state.roomId,
        });
      }
    }
  }

  public broadcastFortFlagSwap(payload: {
    fortId: string;
    previousController: string;
    newController: string;
    hoistedBy: string;
    shivajiOrderMr: string;
    shivajiOrderHi: string;
  }): void {
    this.broadcastAllRooms({
      type: 'fort_flag_swap',
      ...payload,
      broadcastAtIso: new Date().toISOString(),
    });
  }

  public broadcastWorldEvent(event: Record<string, unknown>): void {
    this.broadcastAllRooms({
      type: 'world_event',
      event,
      broadcastAtIso: new Date().toISOString(),
    });
  }

  public broadcastArmyDispatched(movement: Record<string, unknown>, army: Record<string, unknown>): void {
    this.broadcastAllRooms({
      type: 'army_dispatched',
      movement,
      army,
      broadcastAtIso: new Date().toISOString(),
    });
  }

  public broadcastEconomyUpdated(economy: Record<string, unknown>): void {
    this.broadcastAllRooms({
      type: 'economy_updated',
      economy,
      broadcastAtIso: new Date().toISOString(),
    });
  }

  public broadcastBuildingChanged(action: string, building: Record<string, unknown>): void {
    this.broadcastAllRooms({
      type: 'building_changed',
      action,
      building,
      broadcastAtIso: new Date().toISOString(),
    });
  }

  public broadcastPlayerLifeChanged(action: string, player: Record<string, unknown>): void {
    this.broadcastAllRooms({
      type: 'player_life_changed',
      action,
      player,
      broadcastAtIso: new Date().toISOString(),
    });
  }

  public broadcastPartyChanged(party: Record<string, unknown>): void {
    this.broadcastAllRooms({
      type: 'party_changed',
      party,
      broadcastAtIso: new Date().toISOString(),
    });
  }

  private broadcastAllRooms(message: Record<string, unknown>): void {
    for (const room of this.rooms.values()) {
      for (const peer of room.values()) {
        this.safeSend(peer.socket, message);
      }
    }
  }

  private allowPeerRate(
    store: Map<string, { count: number; resetAt: number }>,
    peerId: string,
    maxPerWindow: number,
    windowMs: number
  ): boolean {
    const now = Date.now();
    const cur = store.get(peerId);
    if (!cur || now >= cur.resetAt) {
      store.set(peerId, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (cur.count >= maxPerWindow) return false;
    cur.count += 1;
    return true;
  }

  private handleConnection(socket: WebSocket): void {
    const peerId = `mv_${crypto.randomBytes(4).toString('hex')}`;
    const defaultRoom = 'shivneri_01';

    const peer: ConnectedPeer = {
      socket,
      alive: true,
      state: {
        peerId,
        displayName: `Mavla-${peerId.slice(-4)}`,
        role: 'vanguard',
        isGuest: true,
        roomId: defaultRoom,
        x: 0,
        y: 0,
        z: -6.5,
        yaw: 0,
        animState: 'idle',
        animPhase: 0,
        swingDir: 'none',
        isBlocking: false,
        slopeNormal: { x: 0, y: 1, z: 0 },
        disguise: 'none',
        lastSeq: 0,
        updatedAtMs: Date.now(),
      },
    };

    socket.on('pong', () => {
      peer.alive = true;
    });

    socket.on('message', (raw) => {
      peer.alive = true;
      this.handleMessage(peer, raw.toString('utf8'));
    });

    socket.on('close', () => {
      this.removeFromRoom(peer);
    });

    socket.on('error', () => {
      this.removeFromRoom(peer);
    });

    this.safeSend(socket, {
      type: 'welcome',
      peerId,
      tickHz: TICK_HZ,
      allowedRoles: MAVLA_NETWORK_ROLES,
      note: 'Chhatrapati Shivaji Maharaj is strictly AI-controlled.',
    });
  }

  private joinRoom(peer: ConnectedPeer, roomId: string): boolean {
    const safeRoom = sanitizeString(roomId, 32, 'shivneri_01').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeRoom) return false;
    if (peer.state.roomId !== safeRoom) {
      this.removeFromRoom(peer);
    }
    let room = this.rooms.get(safeRoom);
    if (!room) {
      room = new Map();
      this.rooms.set(safeRoom, room);
    }
    if (!room.has(peer.state.peerId) && room.size >= MAX_ROOM_PEERS) {
      this.safeSend(peer.socket, { type: 'error', code: 'room_full', message: 'Fort squad room is full.' });
      return false;
    }
    peer.state.roomId = safeRoom;
    room.set(peer.state.peerId, peer);
    return true;
  }

  private removeFromRoom(peer: ConnectedPeer): void {
    this.frameLimiter.delete(peer.state.peerId);
    this.intelLimiter.delete(peer.state.peerId);
    const room = this.rooms.get(peer.state.roomId);
    if (!room) return;
    room.delete(peer.state.peerId);
    if (room.size === 0) {
      this.rooms.delete(peer.state.roomId);
    } else {
      for (const other of room.values()) {
        this.safeSend(other.socket, { type: 'peer_left', peerId: peer.state.peerId });
      }
    }
  }

  private handleMessage(peer: ConnectedPeer, rawText: string): void {
    let msg: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      msg = parsed as Record<string, unknown>;
    } catch {
      return;
    }

    const type = msg.type;
    if (type === 'ping') {
      this.safeSend(peer.socket, { type: 'pong', ts: Date.now() });
      return;
    }

    if (type === 'join') {
      if (this.draining) {
        this.safeSend(peer.socket, {
          type: 'error',
          code: 'server_draining',
          message: 'Shard is draining for a rolling update. Please reconnect.',
        });
        return;
      }
      const requestedRole = msg.role;
      if (requestedRole !== undefined && !isValidMavlaRole(requestedRole)) {
        this.safeSend(peer.socket, {
          type: 'error',
          code: 'invalid_role',
          message: 'Only Mavla roles (vanguard, jasoos_scout, cliff_climber, sea_raider) are allowed.',
        });
        return;
      }

      const role: NetworkMavlaRole = isValidMavlaRole(requestedRole) ? requestedRole : 'vanguard';
      const roomId = sanitizeString(msg.roomId, 32, 'shivneri_01');
      if (!this.joinRoom(peer, roomId)) return;

      peer.state.role = role;
      peer.state.displayName = sanitizeString(msg.displayName, 24, peer.state.displayName);
      peer.state.isGuest = msg.isGuest !== false;
      peer.state.disguise = sanitizeString(msg.disguise, 24, 'none');
      peer.state.updatedAtMs = Date.now();

      this.safeSend(peer.socket, {
        type: 'joined',
        peerId: peer.state.peerId,
        roomId: peer.state.roomId,
        role: peer.state.role,
        serverTick: this.serverTick,
      });
      return;
    }

    if (type === 'state_frame') {
      if (!this.rooms.get(peer.state.roomId)?.has(peer.state.peerId)) return;
      if (!this.allowPeerRate(this.frameLimiter, peer.state.peerId, 40, 1000)) return;
      const seq = sanitizeNumber(msg.seq, 0, 1e9, peer.state.lastSeq);
      if (seq < peer.state.lastSeq) return; // Drop stale out-of-order packets

      peer.state.lastSeq = seq;
      peer.state.x = sanitizeNumber(msg.x, -250, 250, peer.state.x);
      peer.state.y = sanitizeNumber(msg.y, -40, 120, peer.state.y);
      peer.state.z = sanitizeNumber(msg.z, -250, 250, peer.state.z);
      peer.state.yaw = sanitizeNumber(msg.yaw, -Math.PI * 4, Math.PI * 4, peer.state.yaw);
      peer.state.animState = sanitizeString(msg.animState, 24, 'idle');
      peer.state.animPhase = sanitizeNumber(msg.animPhase, 0, 1, 0);
      peer.state.swingDir = sanitizeSwingDir(msg.swingDir);
      peer.state.isBlocking = msg.isBlocking === true;
      peer.state.slopeNormal = normalizeSlopeNormal(msg.slopeNormal);
      peer.state.disguise = sanitizeString(msg.disguise, 24, peer.state.disguise);
      peer.state.updatedAtMs = Date.now();
      return;
    }

    if (type === 'intel_drop') {
      const room = this.rooms.get(peer.state.roomId);
      if (!room) return;
      if (!this.allowPeerRate(this.intelLimiter, peer.state.peerId, 6, 10_000)) {
        this.safeSend(peer.socket, {
          type: 'error',
          code: 'rate_limited',
          message: 'Intel pigeon cooldown active. Please wait a few seconds.',
        });
        return;
      }
      const eventId = sanitizeString(msg.eventId, 96, `intel_${crypto.randomBytes(6).toString('hex')}`);
      if (this.intelSeenIds.has(eventId)) return; // Idempotency guard
      this.intelSeenIds.add(eventId);
      if (this.intelSeenIds.size > 1000) {
        const first = this.intelSeenIds.values().next().value;
        if (first) this.intelSeenIds.delete(first);
      }

      const validKinds = ['patrol_timings', 'hidden_tunnel', 'treasury_location', 'guard_relief'];
      const kind = validKinds.includes(String(msg.intelKind))
        ? (String(msg.intelKind) as IntelDropPayload['intelKind'])
        : 'hidden_tunnel';

      const payload: IntelDropPayload = {
        eventId,
        fortId: sanitizeString(msg.fortId, 32, 'shivneri'),
        intelKind: kind,
        senderId: peer.state.peerId,
        senderName: peer.state.displayName,
        summary: sanitizeString(msg.summary, 220, 'Scout pigeon delivered fort intelligence.'),
        deliveredAtIso: new Date().toISOString(),
      };

      this.totalIntelDrops += 1;
      for (const member of room.values()) {
        this.safeSend(member.socket, { type: 'intel_drop', intel: payload });
      }
    }
  }

  private broadcastSnapshots(): void {
    this.serverTick += 1;
    const now = Date.now();

    for (const room of this.rooms.values()) {
      if (room.size === 0) continue;
      const allPeers = Array.from(room.values()).map((p) => p.state);

      for (const recipient of room.values()) {
        const self = recipient.state;
        const aoiPeers = allPeers.filter(
          (p) => Math.hypot(p.x - self.x, p.z - self.z) <= AOI_RADIUS_METERS
        );

        this.safeSend(recipient.socket, {
          type: 'snapshot',
          serverTick: this.serverTick,
          serverTs: now,
          ackSeq: self.lastSeq,
          roomPeerCount: allPeers.length,
          peers: aoiPeers,
        });
      }
    }
  }

  private runHeartbeat(): void {
    for (const room of this.rooms.values()) {
      for (const peer of room.values()) {
        if (!peer.alive) {
          peer.socket.terminate();
          this.removeFromRoom(peer);
          continue;
        }
        peer.alive = false;
        peer.socket.ping();
      }
    }
  }

  private safeSend(socket: WebSocket, payload: unknown): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }

  public dispose(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.wss.close();
  }
}

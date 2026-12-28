import type { Request, Response } from 'express';

export interface RoomHealthStats {
  activeRooms: number;
  connectedPeers: number;
  tickHz: number;
  totalIntelDrops: number;
  draining?: boolean;
}

function hasServerEnv(name: string): boolean {
  const val = process.env[name];
  return typeof val === 'string' && val.trim().length > 0;
}

function usesPgBouncerTransactionPort(): boolean {
  const raw = process.env.SUPABASE_POOLER_URL?.trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.port === '6543';
  } catch {
    return raw.includes(':6543');
  }
}

export function createHealthHandler(
  getRoomStats: () => RoomHealthStats,
  getExtraProbes?: () => Record<string, unknown>
) {
  const isProduction = process.env.NODE_ENV === 'production';

  return (_req: Request, res: Response): void => {
    const mem = process.memoryUsage();
    const roomStats = getRoomStats();

    const supabaseConfigured =
      hasServerEnv('VITE_SUPABASE_URL') && hasServerEnv('SUPABASE_SERVICE_ROLE_KEY');
    const pgbouncerConfigured = hasServerEnv('SUPABASE_POOLER_URL');
    const pgbouncerPort6543 = usesPgBouncerTransactionPort();
    const firebaseConfigured =
      hasServerEnv('VITE_FIREBASE_PROJECT_ID') && hasServerEnv('FIREBASE_CLIENT_EMAIL');
    const cdnConfigured = hasServerEnv('VITE_CDN_ASSETS_BASE_URL');
    const sentryConfigured = hasServerEnv('VITE_SENTRY_DSN');
    const webhookConfigured = hasServerEnv('WEBHOOK_SECRET');

    const draining = Boolean(roomStats.draining);
    const extra = getExtraProbes ? getExtraProbes() : {};

    res.status(draining ? 503 : 200).json({
      status: draining ? 'draining' : 'ok',
      product: 'Chhatrapati: The Swarajya Saga — A Product of HackifyPro',
      environment: isProduction ? 'production' : 'development',
      uptimeSec: Number(process.uptime().toFixed(1)),
      memoryMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      mode:
        supabaseConfigured && firebaseConfigured && cdnConfigured
          ? 'production_ready'
          : supabaseConfigured || firebaseConfigured || cdnConfigured
            ? 'hybrid'
            : 'local_prototype',
      probes: {
        websocket: {
          status: draining ? 'draining' : 'ok',
          path: '/ws',
          activeRooms: roomStats.activeRooms,
          connectedPeers: roomStats.connectedPeers,
          tickHz: roomStats.tickHz,
          totalIntelDrops: roomStats.totalIntelDrops,
          draining,
        },
        database: {
          supabaseConfigured,
          pgbouncerPoolerConfigured: pgbouncerConfigured,
          pgbouncerTransactionPort6543: pgbouncerPort6543,
        },
        cdn: {
          configured: cdnConfigured,
          mode: cdnConfigured ? 'edge_streaming' : 'local_procedural_fallback',
        },
        ...extra,
      },
      services: {
        supabaseConfigured,
        pgbouncerPoolerConfigured: pgbouncerConfigured,
        firebaseAuthConfigured: firebaseConfigured,
        multiplayerWsConfigured: true, // Live /ws attached to this HTTP server
        cdnStreamingConfigured: cdnConfigured,
        sentryConfigured,
        webhookVerificationConfigured: webhookConfigured,
      },
      timestampIso: new Date().toISOString(),
    });
  };
}

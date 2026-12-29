import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import {
  getAuthConfigStatus,
  issueSignedGuestToken,
  requireWarActor,
  resolveBearerActor,
  type AuthenticatedRequest,
} from './server/auth';
import {
  FortWarAuthority,
  type FortWarActionInput,
  type WorldWeatherMode,
} from './server/fortWarAuthority';
import { createHealthHandler } from './server/health';
import { createRateLimitMiddleware, SlidingWindowRateLimiter } from './server/rateLimit';
import { SwarajyaRoomLoop } from './server/roomLoop';
import { WorldPersistenceStore, type PersistentArmyUnits } from './server/supabaseStore';
import { CoopWorldAuthority } from './server/coopWorld';
import { ExpansionAuthority } from './server/expansionAuthority';
import { createWebhookVerifyHandler, verifyWebhookRequest } from './server/webhooks';

const PORT = Number(process.env.PORT || 3080);
const getIsProduction = () => process.env.NODE_ENV === 'production';

function hasServerEnv(name: string): boolean {
  const val = process.env[name];
  return typeof val === 'string' && val.trim().length > 0;
}

/** Re-exported helper kept compatible with unit tests */
export function verifyWebhookSignature(
  rawBody: Buffer,
  timestampHeader: string | undefined,
  signatureHeader: string | undefined,
  secret: string,
  nowUnixSec = Math.floor(Date.now() / 1000)
) {
  return verifyWebhookRequest(rawBody, timestampHeader, signatureHeader, undefined, secret, nowUnixSec);
}

export async function createAppServer(options?: { snapshotPath?: string; forceMemoryStore?: boolean }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const httpServer = http.createServer(app);
  const roomLoop = new SwarajyaRoomLoop(httpServer, '/ws');
  const store = new WorldPersistenceStore(
    options?.forceMemoryStore
      ? { forceMode: 'memory_only' }
      : options?.snapshotPath
        ? { forceMode: 'local_disk_fallback', snapshotPath: options.snapshotPath }
        : undefined
  );

  const fortWar = new FortWarAuthority(
    undefined,
    (ev) => {
      roomLoop.broadcastFortFlagSwap(ev);
    },
    {
      store,
      onWorldEvent: (ev) => {
        roomLoop.broadcastWorldEvent(ev as unknown as Record<string, unknown>);
      },
      onArmyDispatched: (mov, army) => {
        roomLoop.broadcastArmyDispatched(
          mov as unknown as Record<string, unknown>,
          army as unknown as Record<string, unknown>
        );
      },
      onEconomyUpdated: (eco) => {
        roomLoop.broadcastEconomyUpdated(eco as unknown as Record<string, unknown>);
      },
    }
  );

  // Hydrate authoritative forts from Supabase when configured
  await fortWar.hydrateFromRemoteIfConfigured();

  const coopWorld = new CoopWorldAuthority({
    snapshotPath: options?.forceMemoryStore
      ? null
      : options?.snapshotPath
        ? path.join(path.dirname(options.snapshotPath), 'coop_world.snapshot.json')
        : undefined,
    hooks: {
      onBuildingChanged: (action, building) => {
        roomLoop.broadcastBuildingChanged(action, building as unknown as Record<string, unknown>);
      },
      onPlayerLifeChanged: (action, player) => {
        roomLoop.broadcastPlayerLifeChanged(action, player as unknown as Record<string, unknown>);
      },
      onPartyChanged: (party) => {
        roomLoop.broadcastPartyChanged(party as unknown as Record<string, unknown>);
      },
    },
  });

  // Periodically resolve arriving armies & medical recoveries (unref'd so tests exit cleanly)
  const movementTimer = setInterval(() => {
    fortWar.advanceMovements();
    coopWorld.advanceAllRecoveries();
  }, 2000);
  movementTimer.unref();

  const warLimiter = new SlidingWindowRateLimiter(30, 10_000);
  const economyLimiter = new SlidingWindowRateLimiter(20, 10_000);
  const authLimiter = new SlidingWindowRateLimiter(15, 60_000);

  // Preserve raw body specifically for HMAC-SHA256 webhook verification
  app.post(
    '/api/webhooks/verify',
    express.raw({ type: 'application/json', limit: '256kb' }),
    createWebhookVerifyHandler()
  );

  app.use(express.json({ limit: '256kb' }));

  // Basic security headers for API & SPA
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  // Continuous Health Check Endpoint
  app.get(
    '/api/health',
    createHealthHandler(
      () => roomLoop.getStats(),
      () => ({
        persistence: fortWar.getPersistenceStatus(),
        auth: getAuthConfigStatus(),
      })
    )
  );

  // Auth status & signed guest session (Firebase enforced automatically when project ID is configured)
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json(getAuthConfigStatus());
  });

  app.post('/api/auth/guest', createRateLimitMiddleware(authLimiter, 'auth_guest'), (req: Request, res: Response) => {
    const authStatus = getAuthConfigStatus();
    if (authStatus.authMode === 'firebase_enforced' && process.env.ALLOW_GUEST_WITH_FIREBASE !== 'true') {
      res.status(403).json({
        ok: false,
        code: 'guest_disabled',
        message: 'Firebase authentication is enforced on this deployment. Please register or sign in.',
      });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const issued = issueSignedGuestToken({
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      role: body.role,
    });
    res.status(201).json({
      ok: true,
      token: issued.token,
      actor: issued.actor,
      authMode: authStatus.authMode,
    });
  });

  app.get('/api/auth/session', async (req: Request, res: Response) => {
    const authHeader = req.header('authorization');
    if (!authHeader) {
      res.status(401).json({ ok: false, message: 'No session token provided.' });
      return;
    }
    const verified = await resolveBearerActor(authHeader);
    if (!verified.ok) {
      res.status(401).json({ ok: false, code: verified.code, message: verified.message });
      return;
    }
    if (verified.actor.authProvider === 'firebase') {
      await store.upsertSupabasePlayerSession({
        firebaseUid: verified.actor.uid,
        email: verified.actor.email,
        displayName: verified.actor.displayName,
        mavlaRole: verified.actor.role,
      });
    }
    res.json({ ok: true, actor: verified.actor });
  });

  // Public read-only runtime feature flags
  app.get('/api/feature-flags', (_req: Request, res: Response) => {
    res.json({
      flags: {
        jasoosiStealthMode: true,
        tacticalUndoStack: true,
        authoritativeMultiplayer: true,
        playerDrivenFortWar: true,
        webgpuComputeGrass: false,
        cdnPhotogrammetryStreaming: hasServerEnv('VITE_CDN_ASSETS_BASE_URL'),
        actorVoicePackCdn: false,
        sentryTelemetry: hasServerEnv('VITE_SENTRY_DSN'),
        expandedFortsPreview: true,
      },
      updatedAtIso: new Date().toISOString(),
    });
  });

  // Read-only scaled 17th-century Maratha Empire geospatial manifest
  app.get('/api/world/empire', (_req: Request, res: Response) => {
    try {
      const manifestPath = path.resolve(process.cwd(), 'public/assets/world_empire_manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      res.json(manifest);
    } catch {
      res.status(500).json({ error: 'World empire manifest unavailable.' });
    }
  });

  // Live Player-Driven Fort Warfare & Village Sovereignty State (24 Forts)
  app.get('/api/forts/war', (_req: Request, res: Response) => {
    res.json({
      product: 'Chhatrapati: The Swarajya Saga — HackifyPro',
      humanOnlyWarEnforced: true,
      forts: fortWar.listForts(),
      villages: fortWar.listVillages(),
      factionCounts: fortWar.getFactionCounts(),
      conquestHistory: fortWar.getConquestHistory(25),
      persistence: fortWar.getPersistenceStatus(),
      auth: getAuthConfigStatus(),
      updatedAtIso: new Date().toISOString(),
    });
  });

  // Authoritative Fort War Action — verified actor + rate limit + durable persistence
  app.post(
    '/api/forts/war/action',
    createRateLimitMiddleware(warLimiter, 'fort_war_action'),
    requireWarActor(false),
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Partial<FortWarActionInput>;
      const actor = req.actor!;
      const result = await fortWar.applyActionPersisted({
        actionId: String(body.actionId || ''),
        fortId: String(body.fortId || ''),
        actorId: actor.uid,
        actorDisplayName: actor.displayName,
        actorRole: body.actorRole ?? actor.role,
        isHumanPlayer: actor.isHumanPlayer && body.isHumanPlayer !== false,
        action: body.action as FortWarActionInput['action'],
        targetFaction: body.targetFaction,
      });
      const status = result.ok
        ? 200
        : result.code === 'persistence_error'
          ? 503
          : result.code === 'siege_already_active'
            ? 409
            : 400;
      res.status(status).json(result);
    }
  );

  // Persistent Empire Snapshot (economy, armies, movements, naval fleet, world events)
  app.get('/api/empire/state', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      ...fortWar.getEmpireSnapshot(),
    });
  });

  // Authoritative Army Recruitment
  app.post(
    '/api/empire/army/recruit',
    createRateLimitMiddleware(economyLimiter, 'army_recruit'),
    requireWarActor(false),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = fortWar.recruitUnits({
        actionId: String(body.actionId || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
        actorId: req.actor!.uid,
        armyId: typeof body.armyId === 'string' ? body.armyId : undefined,
        unitType: body.unitType as keyof PersistentArmyUnits,
        batches: Number(body.batches || 1),
      });
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  // Authoritative Army Dispatch (distance, terrain, weather, unit speed)
  app.post(
    '/api/empire/army/dispatch',
    createRateLimitMiddleware(economyLimiter, 'army_dispatch'),
    requireWarActor(false),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = fortWar.dispatchArmy({
        actionId: String(body.actionId || `dsp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
        actorId: req.actor!.uid,
        armyId: typeof body.armyId === 'string' ? body.armyId : undefined,
        toFortId: String(body.toFortId || ''),
      });
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  app.post(
    '/api/empire/army/retreat',
    createRateLimitMiddleware(economyLimiter, 'army_retreat'),
    requireWarActor(false),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = fortWar.retreatArmy(String(body.armyId || 'army_swarajya_main'), req.actor!.uid);
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  app.post(
    '/api/empire/army/commander',
    createRateLimitMiddleware(economyLimiter, 'assign_commander'),
    requireWarActor(false),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = fortWar.assignCommander(
        String(body.fortId || ''),
        String(body.commanderName || ''),
        req.actor!.uid
      );
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  app.post(
    '/api/empire/economy/collect-taxes',
    createRateLimitMiddleware(economyLimiter, 'collect_taxes'),
    requireWarActor(false),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = fortWar.collectVillageTaxes(
        String(body.actionId || `tax_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
        req.actor!.uid
      );
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  app.post(
    '/api/empire/world/weather',
    createRateLimitMiddleware(economyLimiter, 'world_weather'),
    requireWarActor(false),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = fortWar.setWeather(String(body.weather || 'clear') as WorldWeatherMode, req.actor!.uid);
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  app.post(
    '/api/empire/naval/patrol',
    createRateLimitMiddleware(economyLimiter, 'naval_patrol'),
    requireWarActor(false),
    (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = fortWar.dispatchNavalPatrol(
        String(body.vesselId || ''),
        String(body.toFortId || ''),
        req.actor!.uid
      );
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  // =========================================================================
  // Co-op Worlds, Free Building, Hospital Recovery & Everyday Life APIs
  // =========================================================================
  app.get('/api/coop/state', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const actor = req.actor!;
    const player = coopWorld.getOrCreatePlayer(actor.uid, actor.displayName, actor.role);
    const worldId = String(req.query.worldId || player.worldId || 'swarajya_coop_main');
    res.json({
      ok: true,
      friendlyFireEnabled: coopWorld.checkPvpDamageAllowed(worldId),
      player,
      worlds: coopWorld.listWorlds(),
      parties: coopWorld.listParties(worldId),
      buildings: coopWorld.listBuildings(worldId),
      medicalFacilities: coopWorld.listMedicalFacilities(),
    });
  });

  app.post('/api/coop/world/create', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const world = coopWorld.createWorld({
      name: String(body.name || 'Swarajya Co-op World'),
      hostPlayerId: req.actor!.uid,
      maxPlayers: Number(body.maxPlayers || 16),
    });
    res.status(201).json({ ok: true, world });
  });

  app.post('/api/coop/world/join', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = coopWorld.joinWorldByCode(
      String(body.code || body.worldId || 'swarajya_coop_main'),
      req.actor!.uid,
      req.actor!.displayName
    );
    res.status(result.ok ? 200 : 404).json(result);
  });

  app.post('/api/coop/party/join', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = coopWorld.createOrJoinParty({
      worldId: typeof body.worldId === 'string' ? body.worldId : undefined,
      partyId: typeof body.partyId === 'string' ? body.partyId : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
      playerId: req.actor!.uid,
      displayName: req.actor!.displayName,
      role: req.actor!.role,
      sharedObjective: typeof body.sharedObjective === 'string' ? body.sharedObjective : undefined,
    });
    res.json(result);
  });

  app.post('/api/coop/building/place', createRateLimitMiddleware(economyLimiter, 'building_place'), requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const fortId = typeof body.fortId === 'string' ? body.fortId : 'shivneri';
    const fortCtrl = fortWar.getFort(fortId)?.currentController ?? 'Swarajya';
    const result = coopWorld.placeBuilding({
      worldId: typeof body.worldId === 'string' ? body.worldId : undefined,
      playerId: req.actor!.uid,
      displayName: req.actor!.displayName,
      structureType: String(body.structureType || ''),
      x: Number(body.x || 0),
      y: Number(body.y || 0),
      z: Number(body.z || 0),
      rotationYaw: Number(body.rotationYaw || 0),
      territoryController: fortCtrl,
    });
    res.status(result.ok ? 201 : 400).json(result);
  });

  app.post('/api/coop/building/work', createRateLimitMiddleware(economyLimiter, 'building_work'), requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = coopWorld.workOnBuilding({
      buildingId: String(body.buildingId || ''),
      playerId: req.actor!.uid,
      displayName: req.actor!.displayName,
      action: (body.action === 'repair' || body.action === 'upgrade' ? body.action : 'build'),
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/coop/building/permission', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const perm = String(body.permission || 'visitor');
    const safePerm = (['owner', 'co_builder', 'visitor', 'restricted'].includes(perm) ? perm : 'visitor') as
      | 'owner'
      | 'co_builder'
      | 'visitor'
      | 'restricted';
    const result = coopWorld.grantBuildingPermission({
      buildingId: String(body.buildingId || ''),
      ownerPlayerId: req.actor!.uid,
      targetPlayerId: String(body.targetPlayerId || ''),
      permission: safePerm,
    });
    res.status(result.ok ? 200 : 403).json(result);
  });

  app.delete('/api/coop/building/:id', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const result = coopWorld.demolishBuilding(String(req.params.id || ''), req.actor!.uid);
    res.status(result.ok ? 200 : 403).json(result);
  });

  app.post('/api/coop/medical/injure', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = coopWorld.injurePlayer({
      playerId: req.actor!.uid,
      displayName: req.actor!.displayName,
      damageOverflow: Number(body.damageOverflow || 10),
      playerX: Number(body.x || 0),
      playerZ: Number(body.z || 0),
    });
    res.json(result);
  });

  app.post('/api/coop/medical/revive', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = coopWorld.reviveTeammate({
      targetPlayerId: String(body.targetPlayerId || req.actor!.uid),
      rescuerPlayerId: req.actor!.uid,
      rescuerDisplayName: req.actor!.displayName,
      useBandage: body.useBandage === true,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/coop/medical/transport', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = coopWorld.sendToMedicalFacility({
      playerId: req.actor!.uid,
      useHerbalMedicine: body.useHerbalMedicine === true,
    });
    res.json(result);
  });

  app.post('/api/coop/life/buy', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = coopWorld.buyMarketItem({
      playerId: req.actor!.uid,
      itemKey: String(body.itemKey || ''),
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/coop/life/consume', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = coopWorld.consumeItem({
      playerId: req.actor!.uid,
      itemKey: String(body.itemKey || 'food') as 'food' | 'water' | 'bandages' | 'herbal_medicine',
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/coop/life/action', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const raw = String(body.action || 'rest');
    const action = (['rest', 'mount', 'dismount', 'feed_horse'].includes(raw) ? raw : 'rest') as
      | 'rest'
      | 'mount'
      | 'dismount'
      | 'feed_horse';
    const result = coopWorld.restAndHorseAction({
      playerId: req.actor!.uid,
      action,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/coop/territory/check', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const fortId = typeof body.fortId === 'string' ? body.fortId : 'sinhagad';
    const ctrl =
      typeof body.territoryController === 'string'
        ? body.territoryController
        : fortWar.getFort(fortId)?.currentController ?? 'Mughal';
    const alert = coopWorld.evaluateTerritoryCheck({
      territoryController: ctrl,
      distanceToGuardM: Number(body.distanceToGuardM ?? 14),
      isSprinting: body.isSprinting === true,
      weaponDrawn: body.weaponDrawn === true,
      hasDisguise: body.hasDisguise === true,
      playerId: req.actor!.uid,
    });
    res.json({ ok: true, territoryController: ctrl, ...alert });
  });

  const expansionAuth = new ExpansionAuthority({
    snapshotPath: options?.forceMemoryStore
      ? null
      : options?.snapshotPath
        ? path.join(path.dirname(options.snapshotPath), 'expansion.snapshot.json')
        : undefined,
  });

  app.get('/api/coop/expansion/state', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const fortId = String(req.query.fortId || 'sinhagad');
    res.json({
      ok: true,
      ...expansionAuth.getState(fortId, req.actor!.uid, req.actor!.displayName),
    });
  });

  app.post('/api/coop/siege/cannon', createRateLimitMiddleware(economyLimiter, 'siege_cannon'), requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const weaponKind = body.weaponKind === 'battering_ram' || body.weaponKind === 'matchlock' ? body.weaponKind : 'cannon';
    const result = expansionAuth.fireCannonAtStructure({
      structureId: String(body.structureId || ''),
      weaponKind,
    });
    if (result.ok && result.structure) {
      roomLoop.broadcastWorldEvent({
        eventKind: 'siege',
        fortId: result.structure.fortId,
        title: `${weaponKind.toUpperCase()} hit ${result.structure.label}`,
        description: result.message,
      });
    }
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/coop/siege/repair', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = expansionAuth.repairStructure({ structureId: String(body.structureId || '') });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/coop/loot/claim', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const participants = Array.isArray(body.participantIds) && body.participantIds.length > 0
      ? body.participantIds.map(String)
      : [req.actor!.uid];
    const result = expansionAuth.claimMilitaryLoot({
      claimKey: String(body.claimKey || `loot_${Date.now()}`),
      fortId: String(body.fortId || 'sinhagad'),
      sourceKind: String(body.sourceKind || 'military_spoil'),
      participantIds: participants,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/coop/warehouse/transfer', requireWarActor(false), (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = expansionAuth.transferWarehouseItem({
      fromStorageId: String(body.fromStorageId || ''),
      toStorageId: String(body.toStorageId || ''),
      itemKey: String(body.itemKey || ''),
      qty: Number(body.qty || 1),
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  if (getIsProduction()) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h', etag: true }));
    app.use((req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use(async (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  return { app, httpServer, roomLoop, fortWar, coopWorld, movementTimer };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createAppServer().then(({ httpServer, roomLoop, movementTimer }) => {
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Chhatrapati: The Swarajya Saga HTTP + WebSocket (/ws) server listening on http://localhost:${PORT}`);
    });
    let shuttingDown = false;
    const shutdown = () => {
      if (shuttingDown) return;
      shuttingDown = true;
      clearInterval(movementTimer);
      const graceMs = getIsProduction() ? Math.max(0, Number(process.env.DRAIN_GRACE_MS || 10000)) : 0;
      roomLoop.beginDrain(1200);
      setTimeout(() => {
        roomLoop.dispose();
        httpServer.close(() => process.exit(0));
      }, graceMs).unref();
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  });
}

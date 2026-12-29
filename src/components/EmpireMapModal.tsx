import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getFactionFlagStyle } from '../game/world/DynamicFlagSystem';
import type { MavlaRoleId } from '../game/terrainGen';
import { SocketClient, mapToNetworkMavlaRole, type SocketStatus } from '../net/SocketClient';
import { getAuthHeaders, type AuthSession } from '../services/auth';

/**
 * Interactive 17th-Century Maratha Empire Strategic War Map
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Fully server-backed & real-time synchronized via WebSocket (/ws):
 * - 24 historically verified forts, 12 cities, trade roads & coastal sea routes
 * - Live player-driven Tutari siege sequence -> POST /api/forts/war/action
 * - Real-time `fort_flag_swap`, `army_dispatched`, `economy_updated`, `world_event`
 * - Server-authoritative economy, 9 army unit types, Haversine march ETA, naval patrols
 * - Conquest history ledger & verified historical timeline context (1630–1680)
 * - Honest persistence mode badge (Live Supabase vs Durable Local Disk Snapshot)
 */

interface EmpireFort {
  fortId: string;
  name: string;
  nameMr: string;
  category: 'giri_durg' | 'jala_durg' | 'bhui_kot' | 'coastal_fort';
  region: string;
  lat: number;
  lon: number;
  elevationM: number;
  defenceStrength: number;
  garrison: number;
  supplies: number;
  commander: string;
  historicalYear: number;
  historicalNote: string;
  approachModes: string[];
  currentController: string;
  phase: 'peace' | 'siege_declared' | 'outer_breach' | 'garrison_cleared';
  breachMethod: 'gate' | 'cliff' | 'sabotage' | null;
  initiatedByPlayerId: string | null;
  lastShivajiOrderMr: string | null;
  lastShivajiOrderHi: string | null;
  captureCount: number;
}

interface EmpireVillage {
  id: string;
  name: string;
  nearFort: string;
  controller: string;
  morale: number;
  taxIncome: number;
  disguiseSecurity: number;
}

interface EmpireCity {
  id: string;
  name: string;
  lat: number;
  lon: number;
  controller: string;
}

interface RouteLink {
  id: string;
  from: string;
  to: string;
  passName?: string;
}

interface ArmyUnits {
  mavlaInfantry: number;
  regularInfantry: number;
  cavalry: number;
  lightCavalry: number;
  archers: number;
  matchlocks: number;
  artillery: number;
  scouts: number;
  navalUnits: number;
}

interface ArmyRecord {
  armyId: string;
  name: string;
  commanderName: string;
  stationedFortId: string;
  status: string;
  units: ArmyUnits;
  supplies: number;
  morale: number;
  fatigue: number;
}

interface ArmyMovementRecord {
  movementId: string;
  armyId: string;
  fromFortId: string;
  toFortId: string;
  routeKind: string;
  distanceKm: number;
  speedKmh: number;
  startedAtIso: string;
  arrivesAtIso: string;
  status: string;
}

interface EconomyState {
  treasury: number;
  food: number;
  grain: number;
  wood: number;
  stone: number;
  iron: number;
  militarySupplies: number;
  horses: number;
  navalSupplies: number;
  tradeGoods: number;
}

interface NavalVessel {
  vesselId: string;
  name: string;
  vesselClass: string;
  currentFortId: string;
  crewCount: number;
  hullHp: number;
  cannons: number;
  status: string;
}

interface ConquestEventRecord {
  eventId: string;
  fortId: string;
  previousController: string;
  newController: string;
  capturedByDisplayName: string;
  breachMethod: string | null;
  commanderAfter: string;
  capturedAtIso: string;
}

interface PersistenceInfo {
  persistenceMode: 'supabase' | 'local_disk_fallback' | 'memory_only';
  supabaseConfigured: boolean;
  lastSavedAtIso: string | null;
}

interface EmpireMapModalProps {
  open: boolean;
  playerRole: MavlaRoleId;
  authSession?: AuthSession | null;
  onOpenAuth?: () => void;
  onClose: () => void;
  onEnter3DBattle?: (fortId: string) => void;
}

const VIEW_W = 1000;
const VIEW_H = 640;

const HISTORICAL_CONTEXT: Record<1646 | 1659 | 1674 | 1677, { title: string; summary: string }> = {
  1646: {
    title: '1646 · Torna & Early Swarajya',
    summary: 'Historical context: Young Shivaji takes control of Torna (Prachandagad), initiating the consolidation of Maval hill forts.',
  },
  1659: {
    title: '1659 · Jawali & Pratapgad',
    summary: 'Historical context: Decisive campaign against Afzal Khan near Pratapgad expands Swarajya across the Sahyadri ridges.',
  },
  1674: {
    title: '1674 · Raigad Coronation',
    summary: 'Historical context: Rajyabhisheka at Raigad formally crowns Chhatrapati Shivaji Maharaj as sovereign ruler.',
  },
  1677: {
    title: '1677 · Dakshin Digvijay',
    summary: 'Historical context: Southern expedition brings Jinji (Gingee) and Vellore into the strategic Maratha sphere.',
  },
};

const RECRUIT_SPEC: Array<{ key: keyof ArmyUnits; label: string; batch: number; costGold: number }> = [
  { key: 'mavlaInfantry', label: 'Mavla', batch: 250, costGold: 200 },
  { key: 'regularInfantry', label: 'Infantry', batch: 200, costGold: 180 },
  { key: 'cavalry', label: 'Cavalry', batch: 150, costGold: 350 },
  { key: 'lightCavalry', label: 'Light Cav', batch: 120, costGold: 300 },
  { key: 'archers', label: 'Archers', batch: 150, costGold: 220 },
  { key: 'matchlocks', label: 'Matchlock', batch: 100, costGold: 280 },
  { key: 'artillery', label: 'Artillery', batch: 20, costGold: 500 },
  { key: 'scouts', label: 'Scouts', batch: 80, costGold: 190 },
  { key: 'navalUnits', label: 'Gurabs', batch: 2, costGold: 600 },
];

function projectIndia(lat: number, lon: number, zoomRegion: 'india' | 'sahyadri'): { x: number; y: number } {
  if (zoomRegion === 'sahyadri') {
    const x = 180 + ((lon - 72.5) / 2.2) * 640;
    const y = 70 + ((20.9 - lat) / 5.2) * 500;
    return { x, y };
  }
  const x = 160 + ((lon - 68.0) / 24.5) * 680;
  const y = 45 + ((31.5 - lat) / 23.5) * 545;
  return { x, y };
}

export function EmpireMapModal({
  open,
  playerRole,
  authSession = null,
  onOpenAuth,
  onClose,
  onEnter3DBattle,
}: EmpireMapModalProps) {
  const [forts, setForts] = useState<EmpireFort[]>([]);
  const [villages, setVillages] = useState<EmpireVillage[]>([]);
  const [cities, setCities] = useState<EmpireCity[]>([]);
  const [roads, setRoads] = useState<RouteLink[]>([]);
  const [seaRoutes, setSeaRoutes] = useState<RouteLink[]>([]);
  const [selectedFortId, setSelectedFortId] = useState<string>('raigad');
  const [regionView, setRegionView] = useState<'india' | 'sahyadri'>('sahyadri');
  const [campaignYear, setCampaignYear] = useState<1646 | 1659 | 1674 | 1677>(1674);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const [economy, setEconomy] = useState<EconomyState | null>(null);
  const [armies, setArmies] = useState<ArmyRecord[]>([]);
  const [movements, setMovements] = useState<ArmyMovementRecord[]>([]);
  const [vessels, setVessels] = useState<NavalVessel[]>([]);
  const [history, setHistory] = useState<ConquestEventRecord[]>([]);
  const [weather, setWeather] = useState<string>('clear');
  const [persistence, setPersistence] = useState<PersistenceInfo | null>(null);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');
  const [drawerTab, setDrawerTab] = useState<'army' | 'naval' | 'history' | 'economy'>('army');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [commanderDraft, setCommanderDraft] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('Select any fort to inspect garrison, march your army, or initiate a player-driven siege.');
  const [shivajiOrder, setShivajiOrder] = useState<{ mr: string; hi: string }>({
    mr: 'स्वराज्याचा विस्तार करा! कोणत्याही शत्रूच्या गडावर फक्त तुम्ही मावळेच तुतारी फुंकून हल्ला करू शकता.',
    hi: 'स्वराज्य का विस्तार करो! किसी भी शत्रु किले पर केवल आप मावले ही तुतारी फूंककर हल्ला कर सकते हैं।',
  });

  const loadEmpireState = useCallback(async () => {
    try {
      const [manifestRes, warRes, stateRes] = await Promise.all([
        fetch('/api/world/empire'),
        fetch('/api/forts/war'),
        fetch('/api/empire/state'),
      ]);
      if (manifestRes.ok) {
        const m = await manifestRes.json();
        setCities(m.cities ?? []);
        setRoads(m.planarTradeRoads ?? []);
        setSeaRoutes(m.coastalSeaRoutes ?? []);
      }
      if (warRes.ok) {
        const w = await warRes.json();
        setForts(w.forts ?? []);
        setVillages(w.villages ?? []);
        if (w.persistence) setPersistence(w.persistence);
      }
      if (stateRes.ok) {
        const s = await stateRes.json();
        if (s.economy) setEconomy(s.economy);
        setArmies(s.armies ?? []);
        setMovements(s.movements ?? []);
        setVessels(s.vessels ?? []);
        setHistory(s.conquestHistory ?? []);
        if (s.weather) setWeather(s.weather);
        if (s.persistence) setPersistence(s.persistence);
      }
    } catch {
      setStatusMsg('Unable to reach server empire API.');
    }
  }, []);

  // Load initial server state + open live WebSocket for real-time fort_flag_swap updates
  useEffect(() => {
    if (!open) return;
    loadEmpireState();

    const socket = new SocketClient({
      onStatus: (st) => setSocketStatus(st),
      onFortFlagSwap: (ev) => {
        setStatusMsg(`LIVE: ${ev.fortId.toUpperCase()} flipped ${ev.previousController} → ${ev.newController} by ${ev.hoistedBy}`);
        if (ev.shivajiOrderMr && ev.shivajiOrderHi) {
          setShivajiOrder({ mr: ev.shivajiOrderMr, hi: ev.shivajiOrderHi });
        }
        loadEmpireState();
      },
      onEconomyUpdated: (eco) => {
        setEconomy(eco as unknown as EconomyState);
      },
      onArmyDispatched: () => {
        loadEmpireState();
      },
    });
    socket.connect({
      roomId: 'empire_map_global',
      displayName: authSession?.displayName || 'Mavla-Map',
      role: mapToNetworkMavlaRole(playerRole),
      isGuest: !authSession || authSession.isGuest,
    });

    const timer = setInterval(() => setNowTick(Date.now()), 500);
    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, [open, loadEmpireState, playerRole, authSession]);

  // Escape closes the map cleanly
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const selectedFort = useMemo(
    () => forts.find((f) => f.fortId === selectedFortId) ?? forts[0] ?? null,
    [forts, selectedFortId]
  );

  const fortCounts = useMemo(() => {
    const counts: Record<string, number> = { Swarajya: 0, Mughal: 0, Adilshahi: 0, 'Qutb Shahi': 0, Siddis: 0 };
    for (const f of forts) {
      counts[f.currentController] = (counts[f.currentController] ?? 0) + 1;
    }
    return counts;
  }, [forts]);

  const connectedVillages = useMemo(
    () => villages.filter((v) => selectedFort && v.nearFort === selectedFort.fortId),
    [villages, selectedFort]
  );

  const mainArmy = armies[0] ?? null;
  const totalSoldiers = mainArmy
    ? mainArmy.units.mavlaInfantry +
      mainArmy.units.regularInfantry +
      mainArmy.units.cavalry +
      mainArmy.units.lightCavalry +
      mainArmy.units.archers +
      mainArmy.units.matchlocks +
      mainArmy.units.artillery +
      mainArmy.units.scouts
    : 0;

  const activeMovement = useMemo(
    () => movements.find((m) => m.status === 'in_transit') ?? null,
    [movements]
  );

  const requestHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      ...getAuthHeaders(authSession),
    }),
    [authSession]
  );

  const triggerWarAction = useCallback(
    async (
      action:
        | 'start_siege'
        | 'breach_gate'
        | 'cliff_infiltrate'
        | 'jasoosi_sabotage'
        | 'clear_garrison'
        | 'hoist_bhagwa'
    ) => {
      if (!selectedFort || busy) return;
      setBusy(true);
      try {
        const res = await fetch('/api/forts/war/action', {
          method: 'POST',
          headers: requestHeaders(),
          body: JSON.stringify({
            actionId: `ui_${selectedFort.fortId}_${action}_${Date.now()}`,
            fortId: selectedFort.fortId,
            actorId: authSession?.uid || 'mv_player_cmdr',
            actorRole: mapToNetworkMavlaRole(playerRole),
            isHumanPlayer: true,
            action,
            targetFaction: selectedFort.currentController === 'Swarajya' ? 'Mughal' : 'Swarajya',
          }),
        });
        const data = await res.json();
        if (!data.ok) {
          setStatusMsg(data.message || 'Action rejected.');
        } else {
          setStatusMsg(data.message);
          if (data.shivajiOrder) {
            setShivajiOrder({ mr: data.shivajiOrder.mr, hi: data.shivajiOrder.hi });
          }
          await loadEmpireState();
        }
      } catch {
        setStatusMsg('Network error sending fort warfare command.');
      } finally {
        setBusy(false);
      }
    },
    [selectedFort, busy, playerRole, authSession, requestHeaders, loadEmpireState]
  );

  const handleDispatchArmy = useCallback(async () => {
    if (!selectedFort || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/empire/army/dispatch', {
        method: 'POST',
        headers: requestHeaders(),
        body: JSON.stringify({
          actionId: `dsp_${selectedFort.fortId}_${Date.now()}`,
          toFortId: selectedFort.fortId,
        }),
      });
      const data = await res.json();
      setStatusMsg(data.message || 'Dispatch response received.');
      await loadEmpireState();
    } catch {
      setStatusMsg('Network error dispatching army.');
    } finally {
      setBusy(false);
    }
  }, [selectedFort, busy, requestHeaders, loadEmpireState]);

  const handleRecruit = useCallback(
    async (unitType: keyof ArmyUnits) => {
      if (busy) return;
      setBusy(true);
      try {
        const res = await fetch('/api/empire/army/recruit', {
          method: 'POST',
          headers: requestHeaders(),
          body: JSON.stringify({
            actionId: `rec_${unitType}_${Date.now()}`,
            unitType,
            batches: 1,
          }),
        });
        const data = await res.json();
        setStatusMsg(data.message || 'Recruitment complete.');
        await loadEmpireState();
      } catch {
        setStatusMsg('Network error recruiting units.');
      } finally {
        setBusy(false);
      }
    },
    [busy, requestHeaders, loadEmpireState]
  );

  const handleRetreat = useCallback(async () => {
    if (!mainArmy || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/empire/army/retreat', {
        method: 'POST',
        headers: requestHeaders(),
        body: JSON.stringify({ armyId: mainArmy.armyId }),
      });
      const data = await res.json();
      setStatusMsg(data.message || 'Army recalled.');
      await loadEmpireState();
    } finally {
      setBusy(false);
    }
  }, [mainArmy, busy, requestHeaders, loadEmpireState]);

  const handleCollectTaxes = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/empire/economy/collect-taxes', {
        method: 'POST',
        headers: requestHeaders(),
        body: JSON.stringify({ actionId: `tax_${Date.now()}` }),
      });
      const data = await res.json();
      setStatusMsg(data.message || 'Taxes collected.');
      await loadEmpireState();
    } finally {
      setBusy(false);
    }
  }, [busy, requestHeaders, loadEmpireState]);

  const handleAssignCommander = useCallback(async () => {
    if (!selectedFort || !commanderDraft.trim() || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/empire/army/commander', {
        method: 'POST',
        headers: requestHeaders(),
        body: JSON.stringify({ fortId: selectedFort.fortId, commanderName: commanderDraft.trim() }),
      });
      const data = await res.json();
      setStatusMsg(data.message || 'Commander updated.');
      setCommanderDraft('');
      await loadEmpireState();
    } finally {
      setBusy(false);
    }
  }, [selectedFort, commanderDraft, busy, requestHeaders, loadEmpireState]);

  const handleWeatherChange = useCallback(
    async (nextWeather: string) => {
      try {
        const res = await fetch('/api/empire/world/weather', {
          method: 'POST',
          headers: requestHeaders(),
          body: JSON.stringify({ weather: nextWeather }),
        });
        const data = await res.json();
        if (data.ok) {
          setWeather(data.weather);
          setStatusMsg(`Weather changed to ${data.weather} (affects army travel speed).`);
        }
      } catch {
        setStatusMsg('Failed to update weather.');
      }
    },
    [requestHeaders]
  );

  const handleNavalPatrol = useCallback(
    async (vesselId: string, toFortId: string) => {
      setBusy(true);
      try {
        const res = await fetch('/api/empire/naval/patrol', {
          method: 'POST',
          headers: requestHeaders(),
          body: JSON.stringify({ vesselId, toFortId }),
        });
        const data = await res.json();
        setStatusMsg(data.message || 'Naval patrol updated.');
        await loadEmpireState();
      } finally {
        setBusy(false);
      }
    },
    [requestHeaders, loadEmpireState]
  );

  if (!open) return null;

  const fortPosMap = new Map<string, { x: number; y: number }>();
  for (const f of forts) {
    fortPosMap.set(f.fortId, projectIndia(f.lat, f.lon, regionView));
  }

  const marchProgress = activeMovement
    ? Math.max(
        0,
        Math.min(
          1,
          (nowTick - Date.parse(activeMovement.startedAtIso)) /
            Math.max(1000, Date.parse(activeMovement.arrivesAtIso) - Date.parse(activeMovement.startedAtIso))
        )
      )
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#14100d] text-[#f4ede1]"
      role="dialog"
      aria-modal="true"
      aria-label="Chhatrapati: The Swarajya Saga Empire War Map"
    >
      {/* Top Antique Gold Resource & Calendar Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c89b3c]/60 bg-[#1a140f] px-3 py-2 shadow-lg sm:px-4">
        <div className="flex items-center gap-2">
          <span className="font-display text-xs font-bold tracking-wider text-[#f0c878] sm:text-base">
            CHHATRAPATI: THE SWARAJYA SAGA
          </span>
          <span className="hidden rounded border border-[#c89b3c]/40 bg-[#2a2016] px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[#e2b45d] sm:inline">
            HackifyPro
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
              persistence?.persistenceMode === 'supabase'
                ? 'bg-[#123320] text-[#39E879]'
                : 'bg-[#362814] text-[#f7c85c]'
            }`}
            title="Active server persistence backend"
          >
            {persistence?.persistenceMode === 'supabase' ? 'Supabase Live' : 'Local Disk Snapshot'}
          </span>
          <span
            className={`hidden rounded px-1.5 py-0.5 text-[9px] font-bold uppercase sm:inline ${
              socketStatus === 'connected' ? 'bg-[#123320] text-[#39E879]' : 'bg-[#361c1c] text-[#ef9a9a]'
            }`}
          >
            WS {socketStatus}
          </span>
        </div>

        {/* Live Server Economy Strip */}
        <div className="font-mono-num flex flex-wrap items-center gap-2.5 text-[11px] font-semibold text-[#f4ede1]">
          <span title="Treasury">🪙 {(economy?.treasury ?? 0).toLocaleString()}</span>
          <span title="Timber">🪵 {(economy?.wood ?? 0).toLocaleString()}</span>
          <span title="Iron">⛏ {(economy?.iron ?? 0).toLocaleString()}</span>
          <span title="Grain">🌾 {(economy?.grain ?? 0).toLocaleString()}</span>
          <span title="Active Mavla Army">⚔ {totalSoldiers.toLocaleString()}</span>
        </div>

        {/* Region View + Campaign Year + Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded border border-[#c89b3c]/50 bg-[#231b14] px-2 py-1 text-[10px] font-semibold text-[#f0c878]"
            >
              {authSession ? authSession.displayName : 'Identity'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setRegionView('sahyadri');
              setPan({ x: 0, y: 0 });
              setZoom(1);
            }}
            className={`rounded px-2 py-1 text-[11px] font-semibold ${
              regionView === 'sahyadri'
                ? 'bg-[#e67e22] text-[#14100d]'
                : 'border border-[#c89b3c]/40 bg-[#231b14] text-[#f4ede1]'
            }`}
          >
            Sahyadri
          </button>
          <button
            type="button"
            onClick={() => {
              setRegionView('india');
              setPan({ x: 0, y: 0 });
              setZoom(1);
            }}
            className={`rounded px-2 py-1 text-[11px] font-semibold ${
              regionView === 'india'
                ? 'bg-[#e67e22] text-[#14100d]'
                : 'border border-[#c89b3c]/40 bg-[#231b14] text-[#f4ede1]'
            }`}
          >
            All-India
          </button>
          <select
            aria-label="Campaign Year"
            value={campaignYear}
            onChange={(e) => setCampaignYear(Number(e.target.value) as 1646 | 1659 | 1674 | 1677)}
            className="rounded border border-[#c89b3c]/50 bg-[#231b14] px-2 py-1 text-[11px] font-semibold text-[#f0c878]"
          >
            <option value={1646}>1646 · Torna</option>
            <option value={1659}>1659 · Pratapgad</option>
            <option value={1674}>1674 · Coronation</option>
            <option value={1677}>1677 · Dakshin</option>
          </select>
          <select
            aria-label="Weather"
            value={weather}
            onChange={(e) => handleWeatherChange(e.target.value)}
            className="rounded border border-[#c89b3c]/50 bg-[#231b14] px-2 py-1 text-[11px] font-semibold text-[#d9eef2]"
          >
            <option value="clear">Clear</option>
            <option value="dusk">Dusk</option>
            <option value="mist">Mist</option>
            <option value="monsoon">Monsoon</option>
            <option value="storm">Storm</option>
          </select>
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className="rounded border border-[#c89b3c]/60 bg-[#2b2016] px-2.5 py-1 text-[11px] font-semibold text-[#f0c878]"
          >
            {drawerOpen ? 'Hide Panels' : 'Empire Panels'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#c89b3c]/60 bg-[#3a2618] px-3 py-1 text-xs font-bold text-[#f4ede1] hover:bg-[#52341e]"
          >
            Close
          </button>
        </div>
      </header>

      {/* Faction Sovereignty Progress Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c89b3c]/30 bg-[#1f1812] px-4 py-1 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 font-semibold">
          {Object.entries(fortCounts).map(([faction, count]) => {
            const style = getFactionFlagStyle(faction);
            return (
              <span key={faction} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm border border-white/40"
                  style={{ backgroundColor: style.primaryHex }}
                />
                <span>
                  {faction}: <strong>{count}</strong>
                </span>
              </span>
            );
          })}
        </div>
        <span className="text-[11px] text-[#f0c878]/90">{statusMsg}</span>
      </div>

      {/* Historical Context Banner for selected Campaign Year */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c89b3c]/20 bg-[#18120c] px-4 py-1 text-[10px] text-[#cbba9b]">
        <span>
          <strong className="text-[#e2b45d]">{HISTORICAL_CONTEXT[campaignYear].title}:</strong>{' '}
          {HISTORICAL_CONTEXT[campaignYear].summary}
        </span>
        {activeMovement && (
          <span className="font-semibold text-[#ffbe5c]">
            March in progress: {activeMovement.fromFortId.toUpperCase()} → {activeMovement.toFortId.toUpperCase()} ({Math.round(marchProgress * 100)}%, {activeMovement.distanceKm} km @ {activeMovement.speedKmh} km/h)
          </span>
        )}
      </div>

      {/* Main Interactive Parchment Map Canvas */}
      <div className="relative flex-1 overflow-hidden bg-[#2b3c46]">
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-full w-full cursor-grab select-none active:cursor-grabbing"
          onWheel={(e) => {
            e.preventDefault();
            setZoom((z) => Math.max(0.8, Math.min(2.6, z + (e.deltaY < 0 ? 0.14 : -0.14))));
          }}
          onPointerDown={(e) => {
            dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current) return;
            setPan({
              x: dragRef.current.px + (e.clientX - dragRef.current.x),
              y: dragRef.current.py + (e.clientY - dragRef.current.y),
            });
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerLeave={() => {
            dragRef.current = null;
          }}
        >
          <defs>
            <radialGradient id="seaGrad" cx="45%" cy="55%" r="70%">
              <stop offset="0%" stopColor="#6ea0ad" />
              <stop offset="100%" stopColor="#3b5e6c" />
            </radialGradient>
            <linearGradient id="landGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e8d5ad" />
              <stop offset="55%" stopColor="#d9c08f" />
              <stop offset="100%" stopColor="#c9a871" />
            </linearGradient>
          </defs>

          <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="url(#seaGrad)" />

          <g transform={`translate(${VIEW_W / 2 + pan.x}, ${VIEW_H / 2 + pan.y}) scale(${zoom}) translate(${-VIEW_W / 2}, ${-VIEW_H / 2})`}>
            {regionView === 'india' ? (
              <path
                d="M170 70 L320 55 L480 85 L620 120 L760 155 L825 225 L790 295 L700 320 L650 375 L560 445 L495 540 L455 585 L425 530 L380 435 L330 345 L290 260 L215 245 L180 185 Z"
                fill="url(#landGrad)"
                stroke="#6b5134"
                strokeWidth="2.5"
              />
            ) : (
              <path
                d="M360 10 L995 10 L995 630 L385 630 L365 550 L325 460 L285 370 L255 270 L265 180 L300 95 Z"
                fill="url(#landGrad)"
                stroke="#6b5134"
                strokeWidth="3"
              />
            )}

            {/* Territory Influence Halos */}
            {forts.map((f) => {
              const p = fortPosMap.get(f.fortId);
              if (!p) return null;
              const style = getFactionFlagStyle(f.currentController);
              return (
                <circle
                  key={`terr_${f.fortId}`}
                  cx={p.x}
                  cy={p.y}
                  r={regionView === 'sahyadri' ? 54 : 30}
                  fill={style.primaryHex}
                  fillOpacity={f.currentController === 'Swarajya' ? 0.24 : 0.16}
                  stroke={style.primaryHex}
                  strokeOpacity={0.35}
                  strokeDasharray="4 4"
                />
              );
            })}

            {/* Trade Roads */}
            {roads.map((r) => {
              const a = fortPosMap.get(r.from);
              const b = fortPosMap.get(r.to);
              if (!a || !b) return null;
              return (
                <line
                  key={r.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#7b5832"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                  opacity="0.72"
                />
              );
            })}

            {/* Sea Routes */}
            {seaRoutes.map((s) => {
              const a = fortPosMap.get(s.from);
              const b = fortPosMap.get(s.to);
              if (!a || !b) return null;
              return (
                <line
                  key={s.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#163b4d"
                  strokeWidth="1.8"
                  strokeDasharray="3 5"
                  opacity="0.7"
                />
              );
            })}

            {/* Real-Time Animated Army March Marker */}
            {activeMovement && (() => {
              const a = fortPosMap.get(activeMovement.fromFortId);
              const b = fortPosMap.get(activeMovement.toFortId);
              if (!a || !b) return null;
              const mx = a.x + (b.x - a.x) * marchProgress;
              const my = a.y + (b.y - a.y) * marchProgress;
              return (
                <g>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ff9f1a" strokeWidth="4" strokeDasharray="10 6" />
                  <circle cx={mx} cy={my} r="8" fill="#e67e22" stroke="#fff" strokeWidth="2" />
                  <text x={mx} y={my - 12} textAnchor="middle" fontSize="9" fontWeight="700" fill="#14100d">
                    {Math.round(marchProgress * 100)}%
                  </text>
                </g>
              );
            })()}

            {/* Major Cities */}
            {regionView === 'india' &&
              cities.map((c) => {
                const p = projectIndia(c.lat, c.lon, 'india');
                const st = getFactionFlagStyle(c.controller);
                return (
                  <g key={c.id} transform={`translate(${p.x}, ${p.y})`}>
                    <circle r="3.5" fill={st.primaryHex} stroke="#2a1d11" strokeWidth="1" />
                    <text y="-7" textAnchor="middle" fontSize="9" fontWeight="700" fill="#2b1e11">
                      {c.name}
                    </text>
                  </g>
                );
              })}

            {/* Interactive Forts with Dynamic Owner Flags */}
            {forts.map((f) => {
              const p = fortPosMap.get(f.fortId);
              if (!p) return null;
              const style = getFactionFlagStyle(f.currentController);
              const isSelected = f.fortId === selectedFortId;
              return (
                <g
                  key={f.fortId}
                  transform={`translate(${p.x}, ${p.y})`}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFortId(f.fortId);
                  }}
                >
                  {isSelected && <circle r="18" fill="none" stroke="#ffd166" strokeWidth="2.8" />}
                  <rect
                    x="-7"
                    y="-7"
                    width="14"
                    height="14"
                    rx={f.category === 'jala_durg' ? '7' : '2'}
                    fill={f.category === 'jala_durg' ? '#3f5f70' : '#6e5235'}
                    stroke="#f4ede1"
                    strokeWidth="1.4"
                  />
                  <line x1="0" y1="-7" x2="0" y2="-23" stroke="#22170e" strokeWidth="1.6" />
                  <polygon
                    points={
                      f.currentController === 'Swarajya'
                        ? '0,-23 16,-19 10,-15 16,-11 0,-11'
                        : '0,-23 14,-20 14,-11 0,-11'
                    }
                    fill={style.primaryHex}
                    stroke={style.trimHex}
                    strokeWidth="0.9"
                  />
                  {f.phase !== 'peace' && <circle cx="9" cy="-21" r="4.5" fill="#e53935" stroke="#fff" strokeWidth="1" />}
                  <text y="19" textAnchor="middle" fontSize={regionView === 'sahyadri' ? '10.5' : '8.5'} fontWeight="700" fill="#1f140a">
                    {f.name}
                  </text>
                </g>
              );
            })}

            <text x="115" y="420" fontSize="18" fontStyle="italic" fill="#d9eef2" opacity="0.72">
              Arabian Sea
            </text>
            {regionView === 'india' && (
              <text x="690" y="430" fontSize="18" fontStyle="italic" fill="#d9eef2" opacity="0.72">
                Bay of Bengal
              </text>
            )}
          </g>
        </svg>

        {/* Top-Right Shivaji Maharaj (AI) Order Card (hidden when Empire Panels drawer is open) */}
        {!drawerOpen && (
          <div className="pointer-events-none absolute top-3 right-3 hidden w-[300px] rounded border border-[#c89b3c]/75 bg-[#19130d]/92 p-3 shadow-xl sm:block">
            <div className="font-display text-[11px] font-bold tracking-wider text-[#f0c878]">
              Chhatrapati Shivaji Maharaj (AI)
            </div>
            <p className="font-deva mt-1 text-xs leading-snug text-[#f4ede1]">{shivajiOrder.mr}</p>
            <p className="font-deva mt-1 text-[11px] leading-snug text-[#d6c3a1]">{shivajiOrder.hi}</p>
          </div>
        )}

        {/* Side Empire Management Drawer (Army, Naval, History, Economy) */}
        {drawerOpen && (
          <div className="absolute top-3 right-3 bottom-14 z-20 flex w-[min(360px,94vw)] flex-col overflow-hidden rounded border border-[#c89b3c]/80 bg-[#18120d]/96 shadow-2xl">
            <div className="grid grid-cols-4 border-b border-[#c89b3c]/30 bg-[#231b14] text-[10px] font-bold">
              {(['army', 'naval', 'economy', 'history'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDrawerTab(t)}
                  className={`py-2 uppercase ${drawerTab === t ? 'bg-[#e67e22] text-[#14100d]' : 'text-[#cbba9b]'}`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 text-xs">
              {drawerTab === 'army' && mainArmy && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-display font-bold text-[#f0c878]">{mainArmy.name}</div>
                      <div className="text-[10px] text-[#cbba9b]">
                        Status: {mainArmy.status} · Stationed: {mainArmy.stationedFortId.toUpperCase()} · Morale {mainArmy.morale}%
                      </div>
                    </div>
                    {mainArmy.status === 'marching' || mainArmy.status === 'sailing' ? (
                      <button
                        type="button"
                        onClick={handleRetreat}
                        className="rounded bg-[#b71c1c] px-2 py-1 text-[10px] font-bold text-white"
                      >
                        Retreat
                      </button>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {RECRUIT_SPEC.map((spec) => (
                      <button
                        key={spec.key}
                        type="button"
                        disabled={busy}
                        onClick={() => handleRecruit(spec.key)}
                        className="rounded border border-[#c89b3c]/40 bg-[#261d15] p-2 text-left hover:border-[#f0c878] disabled:opacity-50"
                      >
                        <div className="font-bold text-[#f4ede1]">
                          {spec.label}: {mainArmy.units[spec.key]}
                        </div>
                        <div className="text-[10px] text-[#e2b45d]">
                          +{spec.batch} · 🪙 {spec.costGold}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {drawerTab === 'naval' && (
                <div className="space-y-2">
                  <div className="text-[10px] text-[#cbba9b]">Konkan Armada Vessels (Jala Durg patrols)</div>
                  {vessels.map((v) => (
                    <div key={v.vesselId} className="rounded border border-[#c89b3c]/35 bg-[#261d15] p-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#f0c878]">{v.name}</span>
                        <span className="text-[10px] uppercase text-[#00C8D7]">{v.status}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#d6c5aa]">
                        Class: {v.vesselClass} · Crew {v.crewCount} · Cannons {v.cannons} · At {v.currentFortId.toUpperCase()}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {['sindhudurg', 'vijaydurg', 'khanderi', 'janjira'].map((port) => (
                          <button
                            key={port}
                            type="button"
                            disabled={busy}
                            onClick={() => handleNavalPatrol(v.vesselId, port)}
                            className="rounded border border-[#00C8D7]/40 bg-[#132229] px-1.5 py-0.5 text-[9px] text-[#d9eef2]"
                          >
                            Patrol {port}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {drawerTab === 'economy' && economy && (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCollectTaxes}
                    className="w-full rounded bg-[#e67e22] py-2 text-xs font-bold text-[#14100d] disabled:opacity-50"
                  >
                    Collect Swarajya Village Taxes
                  </button>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className="rounded bg-[#261d15] p-2">Treasury: <strong>{economy.treasury}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Food: <strong>{economy.food}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Grain: <strong>{economy.grain}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Wood: <strong>{economy.wood}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Stone: <strong>{economy.stone}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Iron: <strong>{economy.iron}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Mil. Supplies: <strong>{economy.militarySupplies}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Horses: <strong>{economy.horses}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Naval Supplies: <strong>{economy.navalSupplies}</strong></div>
                    <div className="rounded bg-[#261d15] p-2">Trade Goods: <strong>{economy.tradeGoods}</strong></div>
                  </div>
                </div>
              )}

              {drawerTab === 'history' && (
                <div className="space-y-2">
                  {history.length === 0 ? (
                    <div className="text-[11px] text-[#cbba9b]">No conquests recorded yet in this world state.</div>
                  ) : (
                    history.map((h) => (
                      <div key={h.eventId} className="rounded border border-[#c89b3c]/30 bg-[#261d15] p-2 text-[10px]">
                        <div className="font-bold text-[#f0c878]">
                          {h.fortId.toUpperCase()}: {h.previousController} → {h.newController}
                        </div>
                        <div className="text-[#d6c5aa]">
                          By {h.capturedByDisplayName} · Method: {h.breachMethod || 'direct'} · Killedar: {h.commanderAfter}
                        </div>
                        <div className="text-[#98a8a0]">{new Date(h.capturedAtIso).toLocaleString()}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Zoom Controls */}
        <div className="absolute top-3 left-3 flex flex-col gap-1">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((z) => Math.min(2.6, z + 0.25))}
            className="h-8 w-8 rounded border border-[#c89b3c]/60 bg-[#1a140f]/90 font-bold text-[#f0c878]"
          >
            +
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.8, z - 0.25))}
            className="h-8 w-8 rounded border border-[#c89b3c]/60 bg-[#1a140f]/90 font-bold text-[#f0c878]"
          >
            −
          </button>
        </div>

        {/* Bottom-Left Selected Fort Inspector Panel */}
        {selectedFort && (
          <div className="absolute bottom-3 left-3 w-[min(340px,94vw)] rounded border border-[#c89b3c]/80 bg-[#18120d]/95 p-3 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[#f0c878]">
                  {selectedFort.name}{' '}
                  <span className="font-deva text-xs font-medium text-[#e2b45d]">
                    ({selectedFort.nameMr})
                  </span>
                </h3>
                <div className="text-[10px] uppercase tracking-wider text-[#cbba9b]">
                  {selectedFort.category.replace('_', ' ')} · {selectedFort.region} · {selectedFort.elevationM}m
                </div>
              </div>
              <span
                className="rounded px-2 py-0.5 text-[10px] font-bold text-white"
                style={{ backgroundColor: getFactionFlagStyle(selectedFort.currentController).primaryHex }}
              >
                {selectedFort.currentController}
              </span>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10px] text-[#e8dcc8]">
              <div className="rounded bg-[#261d15] px-2 py-1">Garrison: <strong>{selectedFort.garrison}</strong></div>
              <div className="rounded bg-[#261d15] px-2 py-1">Defence: <strong>{selectedFort.defenceStrength}</strong></div>
              <div className="rounded bg-[#261d15] px-2 py-1">Supplies: <strong>{selectedFort.supplies}%</strong></div>
            </div>

            <div className="mt-1.5 flex items-center gap-1.5 text-[10px]">
              <span className="text-[#cbba9b] truncate">Killedar: {selectedFort.commander}</span>
              <input
                type="text"
                placeholder="Rename"
                value={commanderDraft}
                onChange={(e) => setCommanderDraft(e.target.value)}
                className="w-20 rounded border border-[#c89b3c]/35 bg-[#120e0a] px-1.5 py-0.5 text-[10px] text-white"
              />
              <button
                type="button"
                disabled={!commanderDraft.trim() || busy}
                onClick={handleAssignCommander}
                className="rounded bg-[#3a2a1c] px-1.5 py-0.5 text-[9px] font-bold text-[#f0c878] disabled:opacity-40"
              >
                Set
              </button>
            </div>

            <p className="mt-1.5 text-[11px] leading-snug text-[#d6c5aa]">{selectedFort.historicalNote}</p>
            {connectedVillages.length > 0 && (
              <div className="mt-1 text-[10px] text-[#39E879]">
                Linked Gaav: {connectedVillages.map((v) => `${v.name} (${v.controller}, ${v.morale}%)`).join(', ')}
              </div>
            )}

            <div className="mt-2 flex flex-wrap gap-1.5">
              {selectedFort.phase === 'peace' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => triggerWarAction('start_siege')}
                    className="rounded bg-[#c95012] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#e0621b] disabled:opacity-50"
                  >
                    📯 Blow Tutari / Attack
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDispatchArmy}
                    className="rounded border border-[#c89b3c]/70 bg-[#2a2016] px-2.5 py-1.5 text-[11px] font-semibold text-[#f0c878] hover:bg-[#3a2c1e] disabled:opacity-50"
                  >
                    Send Army
                  </button>
                </>
              )}
              {selectedFort.phase === 'siege_declared' && (
                <>
                  <button type="button" disabled={busy} onClick={() => triggerWarAction('breach_gate')} className="rounded bg-[#b84a14] px-2.5 py-1.5 text-[11px] font-bold text-white">
                    Breach Gate
                  </button>
                  <button type="button" disabled={busy} onClick={() => triggerWarAction('cliff_infiltrate')} className="rounded bg-[#8a5a18] px-2.5 py-1.5 text-[11px] font-bold text-white">
                    Climb Cliff
                  </button>
                  <button type="button" disabled={busy} onClick={() => triggerWarAction('jasoosi_sabotage')} className="rounded bg-[#1a6a70] px-2.5 py-1.5 text-[11px] font-bold text-white">
                    Jasoosi Sabotage
                  </button>
                </>
              )}
              {selectedFort.phase === 'outer_breach' && (
                <button type="button" disabled={busy} onClick={() => triggerWarAction('clear_garrison')} className="rounded bg-[#a82b1e] px-3 py-1.5 text-[11px] font-bold text-white">
                  Clear Garrison
                </button>
              )}
              {selectedFort.phase === 'garrison_cleared' && (
                <button type="button" disabled={busy} onClick={() => triggerWarAction('hoist_bhagwa')} className="rounded bg-[#e67e22] px-3 py-1.5 text-[11px] font-bold text-[#14100d] shadow-md hover:bg-[#f39c12]">
                  🚩 Hoist Bhagwa Dhwaj
                </button>
              )}
              {onEnter3DBattle && (
                <button type="button" onClick={() => onEnter3DBattle(selectedFort.fortId)} className="rounded border border-[#39E879]/60 bg-[#132219] px-2.5 py-1.5 text-[11px] font-semibold text-[#39E879]">
                  Enter 3D Battle
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bottom-Center Server-Backed Quick Army Recruitment Bar */}
        <div className="hidden lg:flex absolute bottom-3 left-[366px] right-3 items-center justify-between gap-2 rounded border border-[#c89b3c]/70 bg-[#18120d]/92 px-3 py-2 shadow-xl">
          <div className="text-[11px] font-bold text-[#f0c878]">
            Your Army · {totalSoldiers.toLocaleString()}
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            {RECRUIT_SPEC.filter((r) => ['mavlaInfantry', 'cavalry', 'archers', 'artillery', 'navalUnits'].includes(r.key)).map((spec) => (
              <button
                key={spec.key}
                type="button"
                disabled={busy}
                onClick={() => handleRecruit(spec.key)}
                className="rounded border border-[#c89b3c]/40 bg-[#271e16] px-2 py-1 hover:border-[#f0c878] disabled:opacity-50"
              >
                {spec.label} {mainArmy?.units[spec.key] ?? 0} (+{spec.batch})
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default EmpireMapModal;

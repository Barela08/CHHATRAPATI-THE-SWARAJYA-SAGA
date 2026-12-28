import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getFactionFlagStyle } from '../game/world/DynamicFlagSystem';
import type { MavlaRoleId } from '../game/terrainGen';
import { mapToNetworkMavlaRole } from '../net/SocketClient';

/**
 * Interactive 17th-Century Maratha Empire Strategic War Map
 * Product: Chhatrapati: The Swarajya Saga — A Product of HackifyPro
 *
 * Inspired by the parchment-and-gold campaign maps with:
 * - Scaled real-world Indian subcontinent & Sahyadri/Konkan geography
 * - Real zoom & pan, 24 historically verified forts, 12 cities, trade roads & sea routes
 * - Live player-driven siege actions wired to POST /api/forts/war/action
 * - Real army recruitment & dispatch march animation between forts
 * - Reactive Chhatrapati Shivaji Maharaj (AI) Marathi/Hindi order card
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
  lastShivajiOrderMr: string | null;
  lastShivajiOrderHi: string | null;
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

interface ArmyComposition {
  infantry: number;
  cavalry: number;
  archers: number;
  artillery: number;
  ships: number;
}

interface ActiveMarch {
  fromFortId: string;
  toFortId: string;
  startedAt: number;
}

interface EmpireMapModalProps {
  open: boolean;
  playerRole: MavlaRoleId;
  onClose: () => void;
  onEnter3DBattle?: (fortId: string) => void;
}

// Project geographic lat/lon to interactive SVG coordinates (0..1000 x 0..640)
const VIEW_W = 1000;
const VIEW_H = 640;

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

export function EmpireMapModal({ open, playerRole, onClose, onEnter3DBattle }: EmpireMapModalProps) {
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

  const [treasury, setTreasury] = useState<number>(12450);
  const [timber, setTimber] = useState<number>(8200);
  const [iron, setIron] = useState<number>(6750);
  const [grain, setGrain] = useState<number>(4300);
  const [army, setArmy] = useState<ArmyComposition>({
    infantry: 3000,
    cavalry: 1800,
    archers: 1200,
    artillery: 240,
    ships: 28,
  });
  const [activeMarch, setActiveMarch] = useState<ActiveMarch | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('Select any fort to inspect garrison, march your army, or initiate a player-driven siege.');
  const [shivajiOrder, setShivajiOrder] = useState<{ mr: string; hi: string }>({
    mr: 'स्वराज्याचा विस्तार करा! कोणत्याही शत्रूच्या गडावर फक्त तुम्ही मावळेच तुतारी फुंकून हल्ला करू शकता.',
    hi: 'स्वराज्य का विस्तार करो! किसी भी शत्रु किले पर केवल आप मावले ही तुतारी फूंककर हल्ला कर सकते हैं।',
  });

  const loadEmpireState = useCallback(async () => {
    try {
      const [manifestRes, warRes] = await Promise.all([
        fetch('/api/world/empire'),
        fetch('/api/forts/war'),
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
      }
    } catch {
      setStatusMsg('Unable to reach server empire API.');
    }
  }, []);

  useEffect(() => {
    if (open) {
      loadEmpireState();
    }
  }, [open, loadEmpireState]);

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

  const totalSoldiers = army.infantry + army.cavalry + army.archers + army.artillery;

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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actionId: `ui_${selectedFort.fortId}_${action}_${Date.now()}`,
            fortId: selectedFort.fortId,
            actorId: 'mv_player_cmdr',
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
          if (action === 'hoist_bhagwa') {
            setTreasury((prev) => prev + 1200);
            setGrain((prev) => prev + 450);
          }
          await loadEmpireState();
        }
      } catch {
        setStatusMsg('Network error sending fort warfare command.');
      } finally {
        setBusy(false);
      }
    },
    [selectedFort, busy, playerRole, loadEmpireState]
  );

  const handleDispatchArmy = useCallback(() => {
    if (!selectedFort) return;
    const originId = selectedFort.fortId === 'raigad' ? 'rajgad' : 'raigad';
    setActiveMarch({ fromFortId: originId, toFortId: selectedFort.fortId, startedAt: Date.now() });
    setGrain((prev) => Math.max(0, prev - 180));
    setStatusMsg(`Dispatched ${totalSoldiers.toLocaleString()} Mavla troops from ${originId.toUpperCase()} toward ${selectedFort.name}.`);
  }, [selectedFort, totalSoldiers]);

  const handleRecruit = useCallback((kind: keyof ArmyComposition, costGold: number, addCount: number) => {
    if (treasury < costGold) {
      setStatusMsg('Insufficient treasury to recruit more units.');
      return;
    }
    setTreasury((prev) => prev - costGold);
    setArmy((prev) => ({ ...prev, [kind]: prev[kind] + addCount }));
    setStatusMsg(`Recruited +${addCount} ${kind}.`);
  }, [treasury]);

  if (!open) return null;

  const fortPosMap = new Map<string, { x: number; y: number }>();
  for (const f of forts) {
    fortPosMap.set(f.fortId, projectIndia(f.lat, f.lon, regionView));
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#14100d] text-[#f4ede1]"
      role="dialog"
      aria-modal="true"
      aria-label="Chhatrapati: The Swarajya Saga Empire War Map"
    >
      {/* Top Antique Gold Resource & Calendar Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c89b3c]/60 bg-[#1a140f] px-4 py-2 shadow-lg">
        <div className="flex items-center gap-3">
          <span className="font-display text-sm font-bold tracking-wider text-[#f0c878] sm:text-base">
            CHHATRAPATI: THE SWARAJYA SAGA
          </span>
          <span className="hidden rounded border border-[#c89b3c]/40 bg-[#2a2016] px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[#e2b45d] sm:inline">
            A Product of HackifyPro
          </span>
        </div>

        {/* Live Economy Strip */}
        <div className="font-mono-num flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#f4ede1]">
          <span title="Treasury">🪙 {treasury.toLocaleString()}</span>
          <span title="Timber">🪵 {timber.toLocaleString()}</span>
          <span title="Iron">⛏ {iron.toLocaleString()}</span>
          <span title="Grain">🌾 {grain.toLocaleString()}</span>
          <span title="Active Mavla Army">⚔ {totalSoldiers.toLocaleString()}</span>
        </div>

        {/* Region View + Campaign Year + Close */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setRegionView('sahyadri');
              setPan({ x: 0, y: 0 });
              setZoom(1);
            }}
            className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
              regionView === 'sahyadri'
                ? 'bg-[#e67e22] text-[#14100d]'
                : 'border border-[#c89b3c]/40 bg-[#231b14] text-[#f4ede1]'
            }`}
          >
            Sahyadri & Konkan
          </button>
          <button
            type="button"
            onClick={() => {
              setRegionView('india');
              setPan({ x: 0, y: 0 });
              setZoom(1);
            }}
            className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
              regionView === 'india'
                ? 'bg-[#e67e22] text-[#14100d]'
                : 'border border-[#c89b3c]/40 bg-[#231b14] text-[#f4ede1]'
            }`}
          >
            All-India Map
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

          {/* Sea backdrop */}
          <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill="url(#seaGrad)" />

          <g transform={`translate(${VIEW_W / 2 + pan.x}, ${VIEW_H / 2 + pan.y}) scale(${zoom}) translate(${-VIEW_W / 2}, ${-VIEW_H / 2})`}>
            {/* Scaled Historical Coastline / Landmass Silhouette */}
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

            {/* Dynamic Territory Influence Halos */}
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

            {/* Trade Roads & Mountain Passes (Ghats) */}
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

            {/* Coastal Gurab Sea Routes */}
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

            {/* Dispatched Army March Arrow */}
            {activeMarch && (() => {
              const a = fortPosMap.get(activeMarch.fromFortId);
              const b = fortPosMap.get(activeMarch.toFortId);
              if (!a || !b) return null;
              return (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="#ff9f1a"
                  strokeWidth="4"
                  strokeDasharray="10 6"
                />
              );
            })()}

            {/* Major Subcontinent Cities (visible in All-India view) */}
            {regionView === 'india' &&
              cities.map((c) => {
                const p = projectIndia(c.lat, c.lon, 'india');
                const st = getFactionFlagStyle(c.controller);
                return (
                  <g key={c.id} transform={`translate(${p.x}, ${p.y})`}>
                    <circle r="3.5" fill={st.primaryHex} stroke="#2a1d11" strokeWidth="1" />
                    <text
                      y="-7"
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fill="#2b1e11"
                    >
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
                  {isSelected && (
                    <circle r="18" fill="none" stroke="#ffd166" strokeWidth="2.8" />
                  )}
                  {/* Fort Keep Silhouette */}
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
                  {/* Mast + Dynamic Faction Dhwaj */}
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
                  {/* Active Siege Badge */}
                  {f.phase !== 'peace' && (
                    <circle cx="9" cy="-21" r="4.5" fill="#e53935" stroke="#fff" strokeWidth="1" />
                  )}
                  <text
                    y="19"
                    textAnchor="middle"
                    fontSize={regionView === 'sahyadri' ? '10.5' : '8.5'}
                    fontWeight="700"
                    fill="#1f140a"
                  >
                    {f.name}
                  </text>
                </g>
              );
            })}

            {/* Ocean Water Labels */}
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

        {/* Top-Right Chhatrapati Shivaji Maharaj (AI) Order Card */}
        <div className="pointer-events-none absolute top-3 right-3 w-[min(320px,42vw)] rounded border border-[#c89b3c]/75 bg-[#19130d]/92 p-3 shadow-xl">
          <div className="font-display text-[11px] font-bold tracking-wider text-[#f0c878]">
            Chhatrapati Shivaji Maharaj (AI)
          </div>
          <p className="font-deva mt-1 text-xs leading-snug text-[#f4ede1]">{shivajiOrder.mr}</p>
          <p className="font-deva mt-1 text-[11px] leading-snug text-[#d6c3a1]">{shivajiOrder.hi}</p>
        </div>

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
          <div className="absolute bottom-3 left-3 w-[min(335px,92vw)] rounded border border-[#c89b3c]/80 bg-[#18120d]/94 p-3 shadow-2xl">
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
              <div className="rounded bg-[#261d15] px-2 py-1">
                Garrison: <strong>{selectedFort.garrison}</strong>
              </div>
              <div className="rounded bg-[#261d15] px-2 py-1">
                Defence: <strong>{selectedFort.defenceStrength}</strong>
              </div>
              <div className="rounded bg-[#261d15] px-2 py-1">
                Supplies: <strong>{selectedFort.supplies}%</strong>
              </div>
            </div>

            <p className="mt-2 text-[11px] leading-snug text-[#d6c5aa]">
              {selectedFort.historicalNote}
            </p>
            {connectedVillages.length > 0 && (
              <div className="mt-1.5 text-[10px] text-[#39E879]">
                Linked Gaav: {connectedVillages.map((v) => `${v.name} (${v.morale}% morale)`).join(', ')}
              </div>
            )}

            {/* Player-Driven Siege Loop Controls */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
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
                    onClick={handleDispatchArmy}
                    className="rounded border border-[#c89b3c]/70 bg-[#2a2016] px-2.5 py-1.5 text-[11px] font-semibold text-[#f0c878] hover:bg-[#3a2c1e]"
                  >
                    Send Army
                  </button>
                </>
              )}
              {selectedFort.phase === 'siege_declared' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => triggerWarAction('breach_gate')}
                    className="rounded bg-[#b84a14] px-2.5 py-1.5 text-[11px] font-bold text-white"
                  >
                    Breach Gate
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => triggerWarAction('cliff_infiltrate')}
                    className="rounded bg-[#8a5a18] px-2.5 py-1.5 text-[11px] font-bold text-white"
                  >
                    Climb Cliff
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => triggerWarAction('jasoosi_sabotage')}
                    className="rounded bg-[#1a6a70] px-2.5 py-1.5 text-[11px] font-bold text-white"
                  >
                    Jasoosi Sabotage
                  </button>
                </>
              )}
              {selectedFort.phase === 'outer_breach' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => triggerWarAction('clear_garrison')}
                  className="rounded bg-[#a82b1e] px-3 py-1.5 text-[11px] font-bold text-white"
                >
                  Clear Garrison
                </button>
              )}
              {selectedFort.phase === 'garrison_cleared' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => triggerWarAction('hoist_bhagwa')}
                  className="rounded bg-[#e67e22] px-3 py-1.5 text-[11px] font-bold text-[#14100d] shadow-md hover:bg-[#f39c12]"
                >
                  🚩 Hoist Bhagwa Dhwaj
                </button>
              )}
              {onEnter3DBattle && (
                <button
                  type="button"
                  onClick={() => onEnter3DBattle(selectedFort.fortId)}
                  className="rounded border border-[#39E879]/60 bg-[#132219] px-2.5 py-1.5 text-[11px] font-semibold text-[#39E879]"
                >
                  Enter 3D Battle
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bottom-Center Army Recruitment Bar */}
        <div className="hidden lg:flex absolute bottom-3 left-[360px] right-3 items-center justify-between gap-2 rounded border border-[#c89b3c]/70 bg-[#18120d]/92 px-3 py-2 shadow-xl">
          <div className="text-[11px] font-bold text-[#f0c878]">
            Your Army · {totalSoldiers.toLocaleString()}
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <button type="button" onClick={() => handleRecruit('infantry', 200, 250)} className="rounded border border-[#c89b3c]/40 bg-[#271e16] px-2 py-1 hover:border-[#f0c878]">
              Mavla {army.infantry} (+250)
            </button>
            <button type="button" onClick={() => handleRecruit('cavalry', 350, 150)} className="rounded border border-[#c89b3c]/40 bg-[#271e16] px-2 py-1 hover:border-[#f0c878]">
              Cavalry {army.cavalry} (+150)
            </button>
            <button type="button" onClick={() => handleRecruit('archers', 220, 150)} className="rounded border border-[#c89b3c]/40 bg-[#271e16] px-2 py-1 hover:border-[#f0c878]">
              Archers {army.archers} (+150)
            </button>
            <button type="button" onClick={() => handleRecruit('artillery', 500, 20)} className="rounded border border-[#c89b3c]/40 bg-[#271e16] px-2 py-1 hover:border-[#f0c878]">
              Artillery {army.artillery} (+20)
            </button>
            <button type="button" onClick={() => handleRecruit('ships', 600, 2)} className="rounded border border-[#c89b3c]/40 bg-[#271e16] px-2 py-1 hover:border-[#f0c878]">
              Gurabs {army.ships} (+2)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default EmpireMapModal;

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BUILDING_BLUEPRINTS,
  MARKET_CATALOG,
  type BuildingCategory,
} from '../game/coopSystems';
import { SocketClient, type SocketStatus } from '../net/SocketClient';
import { getAuthHeaders, type AuthSession } from '../services/auth';
import { ExpansionPanel } from './ExpansionPanel';

interface BuildingView {
  buildingId: string;
  ownerPlayerId: string;
  ownerDisplayName: string;
  category: BuildingCategory;
  structureType: string;
  label: string;
  x: number;
  z: number;
  rotationYaw: number;
  constructionState: string;
  buildProgress: number;
  health: number;
  upgradeLevel: number;
  permissions: Record<string, string>;
}

interface PartyView {
  partyId: string;
  name: string;
  leaderPlayerId: string;
  sharedObjective: string | null;
  members: Array<{ playerId: string; displayName: string; role: string }>;
}

interface WorldView {
  worldId: string;
  name: string;
  inviteCode: string;
  friendlyFireEnabled: boolean;
  maxPlayers: number;
}

interface MedicalFacilityView {
  facilityId: string;
  name: string;
  region: string;
  vaidyaName: string;
}

interface PlayerLifeView {
  playerId: string;
  displayName: string;
  worldId: string;
  money: number;
  health: number;
  stamina: number;
  hunger: number;
  thirst: number;
  reputation: number;
  rankTitle: string;
  inventory: Record<string, number>;
  skills: Record<string, number>;
  injury: {
    severity: string;
    bleeding: boolean;
    status: string;
    facilityName: string | null;
    vaidyaName: string | null;
    rescueExpiresAtIso: string | null;
    treatmentCompletesAtIso: string | null;
  };
  horse: {
    name: string;
    stamina: number;
    health: number;
    fedLevel: number;
    isMounted: boolean;
    injuryStatus: string;
  };
}

interface CoopLifeModalProps {
  open: boolean;
  authSession: AuthSession | null;
  playerPos?: { x: number; z: number };
  onClose: () => void;
  onHorseMountChange?: (mounted: boolean) => void;
  onBuildingsSync?: (buildings: BuildingView[]) => void;
}

export function CoopLifeModal({
  open,
  authSession,
  playerPos = { x: -12, z: 6 },
  onClose,
  onHorseMountChange,
  onBuildingsSync,
}: CoopLifeModalProps) {
  const [tab, setTab] = useState<'build' | 'life' | 'medical' | 'coop' | 'siege'>('build');
  const [catFilter, setCatFilter] = useState<'all' | BuildingCategory>('all');
  const [player, setPlayer] = useState<PlayerLifeView | null>(null);
  const [worlds, setWorlds] = useState<WorldView[]>([]);
  const [parties, setParties] = useState<PartyView[]>([]);
  const [buildings, setBuildings] = useState<BuildingView[]>([]);
  const [facilities, setFacilities] = useState<MedicalFacilityView[]>([]);
  const [friendlyFire, setFriendlyFire] = useState(false);
  const [wsStatus, setWsStatus] = useState<SocketStatus>('disconnected');
  const [placeX, setPlaceX] = useState(Math.round(playerPos.x + 8));
  const [placeZ, setPlaceZ] = useState(Math.round(playerPos.z + 4));
  const [rotationDeg, setRotationDeg] = useState(0);
  const [partyName, setPartyName] = useState('');
  const [worldCode, setWorldCode] = useState('');
  const [worldName, setWorldName] = useState('');
  const [coBuilderId, setCoBuilderId] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Co-op Free-Roam active — friendly fire is disabled.');

  const headers = useCallback(
    () => ({
      'Content-Type': 'application/json',
      ...getAuthHeaders(authSession),
    }),
    [authSession]
  );

  const onBuildingsSyncRef = useRef(onBuildingsSync);
  onBuildingsSyncRef.current = onBuildingsSync;

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/coop/state', { headers: getAuthHeaders(authSession) });
      if (!res.ok) return;
      const data = await res.json();
      setPlayer(data.player ?? null);
      setWorlds(data.worlds ?? []);
      setParties(data.parties ?? []);
      setBuildings(data.buildings ?? []);
      setFacilities(data.medicalFacilities ?? []);
      setFriendlyFire(Boolean(data.friendlyFireEnabled));
      onBuildingsSyncRef.current?.(data.buildings ?? []);
    } catch {
      setStatusMsg('Unable to reach Co-op World API.');
    }
  }, [authSession]);

  useEffect(() => {
    if (!open) return;
    loadState();

    const sock = new SocketClient({
      onStatus: (s) => setWsStatus(s),
      onBuildingChanged: () => loadState(),
      onPlayerLifeChanged: () => loadState(),
      onPartyChanged: () => loadState(),
    });
    sock.connect({
      roomId: 'swarajya_coop_main',
      displayName: authSession?.displayName || 'Mavla-Builder',
      role: authSession?.role || 'vanguard',
      isGuest: !authSession || authSession.isGuest,
    });

    return () => sock.disconnect();
  }, [open, authSession, loadState]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const post = async (url: string, body: Record<string, unknown>, method = 'POST') => {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: headers(),
        body: method === 'DELETE' ? undefined : JSON.stringify(body),
      });
      const data = await res.json();
      setStatusMsg(data.message || (data.ok ? 'Done.' : 'Action failed.'));
      await loadState();
      return data;
    } catch {
      setStatusMsg('Network error communicating with server.');
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  const filteredBlueprints =
    catFilter === 'all'
      ? BUILDING_BLUEPRINTS
      : BUILDING_BLUEPRINTS.filter((b) => b.category === catFilter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Co-op Life, Free Building and Vaidya Medical Hub"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-[#c89b3c]/75 bg-[#18120d] text-[#f4ede1] shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c89b3c]/40 bg-[#211912] px-4 py-2.5">
          <div>
            <h2 className="font-display text-sm font-bold tracking-wider text-[#f0c878] sm:text-base">
              SWARAJYA CO-OP · FREE BUILDING · VAIDYA RECOVERY
            </h2>
            <p className="text-[10px] text-[#cbba9b]">
              {player ? `${player.displayName} · ${player.rankTitle} · Rep ${player.reputation}` : 'Loading Mavla profile…'} ·
              Friendly Fire: <strong className="text-[#39E879]">{friendlyFire ? 'ON' : 'OFF (Peaceful Co-op)'}</strong> ·
              WS: <strong className={wsStatus === 'connected' ? 'text-[#39E879]' : 'text-[#ef9a9a]'}>{wsStatus.toUpperCase()}</strong>
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            {player && (
              <>
                <span>₹ {player.money}</span>
                <span>🪵 {player.inventory.timber}</span>
                <span>🪨 {player.inventory.stone}</span>
                <span>⛏ {player.inventory.iron}</span>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#c89b3c]/60 bg-[#3a2618] px-3 py-1 text-xs font-bold text-[#f4ede1]"
            >
              Close
            </button>
          </div>
        </header>

        {/* Status Bar */}
        <div className="border-b border-[#c89b3c]/25 bg-[#140f0b] px-4 py-1.5 text-[11px] text-[#f0c878]">
          {statusMsg}
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-5 border-b border-[#c89b3c]/30 bg-[#231b14] text-[11px] font-bold">
          {([
            ['build', 'Free Building'],
            ['life', 'Life & Horse'],
            ['medical', 'Vaidya Hospital'],
            ['coop', 'Co-op Squad'],
            ['siege', 'Siege, Loot & Audio'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`py-2.5 ${tab === key ? 'bg-[#e67e22] text-[#14100d]' : 'text-[#cbba9b] hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {tab === 'build' && (
            <div className="space-y-4">
              {/* Placement Preview Coordinates & Rotation */}
              <div className="flex flex-wrap items-center gap-3 rounded border border-[#c89b3c]/35 bg-[#231a12] p-3">
                <label className="text-[11px]">
                  X:{' '}
                  <input
                    type="number"
                    value={placeX}
                    onChange={(e) => setPlaceX(Number(e.target.value))}
                    className="w-16 rounded border border-[#c89b3c]/40 bg-[#120e0a] px-1.5 py-0.5 text-white"
                  />
                </label>
                <label className="text-[11px]">
                  Z:{' '}
                  <input
                    type="number"
                    value={placeZ}
                    onChange={(e) => setPlaceZ(Number(e.target.value))}
                    className="w-16 rounded border border-[#c89b3c]/40 bg-[#120e0a] px-1.5 py-0.5 text-white"
                  />
                </label>
                <label className="text-[11px]">
                  Rotate°:{' '}
                  <input
                    type="number"
                    step={15}
                    value={rotationDeg}
                    onChange={(e) => setRotationDeg(Number(e.target.value))}
                    className="w-16 rounded border border-[#c89b3c]/40 bg-[#120e0a] px-1.5 py-0.5 text-white"
                  />
                </label>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value as 'all' | BuildingCategory)}
                  className="rounded border border-[#c89b3c]/40 bg-[#120e0a] px-2 py-1 text-[11px] text-[#f0c878]"
                >
                  <option value="all">All Categories</option>
                  <option value="personal">Personal</option>
                  <option value="military">Military</option>
                  <option value="transportation">Transportation</option>
                  <option value="community">Community</option>
                  <option value="fort_development">Fort Development</option>
                </select>
                <span className="text-[10px] text-[#cbba9b]">
                  Protected landmarks (Darbar, Maha Darwaza, Cistern, Flag Dais) are guarded against overlap.
                </span>
              </div>

              {/* Blueprints Grid */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {filteredBlueprints.map((bp) => (
                  <div key={bp.type} className="flex flex-col justify-between rounded border border-[#c89b3c]/35 bg-[#251c14] p-2.5">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#f0c878]">{bp.label}</span>
                        <span className="rounded bg-[#140f0b] px-1.5 py-0.5 text-[9px] uppercase text-[#cbba9b]">
                          {bp.category.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] text-[#d6c5aa]">
                        ₹{bp.costMoney} · 🪵{bp.costTimber} · 🪨{bp.costStone} · ⛏{bp.costIron} · {bp.buildDurationSec}s
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        post('/api/coop/building/place', {
                          structureType: bp.type,
                          x: placeX,
                          z: placeZ,
                          rotationYaw: (rotationDeg * Math.PI) / 180,
                        })
                      }
                      className="mt-2 rounded bg-[#c95012] py-1.5 text-[11px] font-bold text-white hover:bg-[#e0621b] disabled:opacity-50"
                    >
                      Place at ({placeX}, {placeZ})
                    </button>
                  </div>
                ))}
              </div>

              {/* Persistent World Structures List */}
              <div>
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#f0c878]">
                  Constructed Structures ({buildings.length}) — Persistent Across Disconnects & Restarts
                </h3>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {buildings.map((b) => (
                    <div key={b.buildingId} className="rounded border border-[#39E879]/35 bg-[#121f17] p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#39E879]">{b.label} (Lv.{b.upgradeLevel})</span>
                        <span className="text-[10px] uppercase text-[#f0c878]">
                          {b.constructionState} · {b.buildProgress}%
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#d6e0db]">
                        Owner: {b.ownerDisplayName} · Pos: ({b.x}, {b.z}) · HP: {b.health}%
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {b.buildProgress < 100 && (
                          <button type="button" disabled={busy} onClick={() => post('/api/coop/building/work', { buildingId: b.buildingId, action: 'build' })} className="rounded bg-[#e67e22] px-2 py-1 text-[10px] font-bold text-[#14100d]">
                            Build +40%
                          </button>
                        )}
                        <button type="button" disabled={busy} onClick={() => post('/api/coop/building/work', { buildingId: b.buildingId, action: 'repair' })} className="rounded border border-[#00C8D7]/50 bg-[#14252a] px-2 py-1 text-[10px] text-[#00C8D7]">
                          Repair
                        </button>
                        <button type="button" disabled={busy} onClick={() => post('/api/coop/building/work', { buildingId: b.buildingId, action: 'upgrade' })} className="rounded border border-[#c89b3c]/50 bg-[#2a2016] px-2 py-1 text-[10px] text-[#f0c878]">
                          Upgrade
                        </button>
                        {player && b.ownerPlayerId === player.playerId && (
                          <>
                            <input
                              type="text"
                              placeholder="Co-builder ID"
                              value={coBuilderId}
                              onChange={(e) => setCoBuilderId(e.target.value)}
                              className="w-24 rounded border border-[#c89b3c]/35 bg-[#120e0a] px-1.5 py-0.5 text-[10px]"
                            />
                            <button
                              type="button"
                              disabled={!coBuilderId.trim() || busy}
                              onClick={() =>
                                post('/api/coop/building/permission', {
                                  buildingId: b.buildingId,
                                  targetPlayerId: coBuilderId.trim(),
                                  permission: 'co_builder',
                                })
                              }
                              className="rounded bg-[#1a6a70] px-2 py-1 text-[10px] font-bold text-white disabled:opacity-40"
                            >
                              Share
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => post(`/api/coop/building/${b.buildingId}`, {}, 'DELETE')}
                              className="rounded bg-[#8a1e1e] px-2 py-1 text-[10px] font-bold text-white"
                            >
                              Demolish
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  {buildings.length === 0 && (
                    <div className="text-[11px] text-[#cbba9b]">No structures built yet. Select any blueprint above to construct!</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'life' && player && (
            <div className="space-y-4">
              {/* Vitals & Horse Panel */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded border border-[#c89b3c]/40 bg-[#231a12] p-3">
                  <div className="font-display text-xs font-bold text-[#f0c878]">Mavla Survival & Skills</div>
                  <div className="mt-2 grid grid-cols-4 gap-1.5 text-[11px]">
                    <div className="rounded bg-[#140f0b] p-1.5">HP: <strong>{player.health}</strong></div>
                    <div className="rounded bg-[#140f0b] p-1.5">Stam: <strong>{player.stamina}</strong></div>
                    <div className="rounded bg-[#140f0b] p-1.5">Food: <strong>{player.hunger}</strong></div>
                    <div className="rounded bg-[#140f0b] p-1.5">Water: <strong>{player.thirst}</strong></div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button type="button" disabled={busy} onClick={() => post('/api/coop/life/consume', { itemKey: 'food' })} className="rounded bg-[#2e7d32] px-2.5 py-1 text-[10px] font-bold text-white">
                      Eat Food ({player.inventory.food})
                    </button>
                    <button type="button" disabled={busy} onClick={() => post('/api/coop/life/consume', { itemKey: 'water' })} className="rounded bg-[#1b6ca8] px-2.5 py-1 text-[10px] font-bold text-white">
                      Drink Water ({player.inventory.water})
                    </button>
                    <button type="button" disabled={busy} onClick={() => post('/api/coop/life/consume', { itemKey: 'bandages' })} className="rounded bg-[#a85c1b] px-2.5 py-1 text-[10px] font-bold text-white">
                      Bandage ({player.inventory.bandages})
                    </button>
                    <button type="button" disabled={busy} onClick={() => post('/api/coop/life/action', { action: 'rest' })} className="rounded border border-[#c89b3c]/60 bg-[#2e2319] px-2.5 py-1 text-[10px] text-[#f0c878]">
                      Rest & Recover
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-[#cbba9b]">
                    {Object.entries(player.skills).map(([k, v]) => (
                      <span key={k} className="rounded bg-[#140f0b] px-1.5 py-0.5 capitalize">
                        {k}: <strong className="text-[#f0c878]">{v}</strong>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded border border-[#c89b3c]/40 bg-[#231a12] p-3">
                  <div className="font-display text-xs font-bold text-[#f0c878]">Horse — {player.horse.name}</div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5 text-[11px]">
                    <div className="rounded bg-[#140f0b] p-1.5">HP: <strong>{player.horse.health}</strong></div>
                    <div className="rounded bg-[#140f0b] p-1.5">Stam: <strong>{player.horse.stamina}</strong></div>
                    <div className="rounded bg-[#140f0b] p-1.5">Fed: <strong>{player.horse.fedLevel}</strong></div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const nextMounted = !player.horse.isMounted;
                        const r = await post('/api/coop/life/action', { action: nextMounted ? 'mount' : 'dismount' });
                        if (r?.ok) onHorseMountChange?.(nextMounted);
                      }}
                      className="rounded bg-[#e67e22] px-3 py-1.5 text-[11px] font-bold text-[#14100d]"
                    >
                      {player.horse.isMounted ? 'Dismount Horse (H)' : 'Mount Horse (H)'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => post('/api/coop/life/action', { action: 'feed_horse' })}
                      className="rounded border border-[#39E879]/50 bg-[#132219] px-3 py-1.5 text-[11px] font-semibold text-[#39E879]"
                    >
                      Feed Horse (1 Food)
                    </button>
                  </div>
                </div>
              </div>

              {/* Market */}
              <div>
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#f0c878]">
                  Village Bazaar / Market
                </h3>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {MARKET_CATALOG.map((item) => (
                    <div key={item.itemKey} className="flex items-center justify-between rounded border border-[#c89b3c]/30 bg-[#261d15] p-2.5">
                      <div>
                        <div className="font-bold text-[#f4ede1]">{item.label}</div>
                        <div className="text-[10px] text-[#cbba9b]">{item.effectNote}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => post('/api/coop/life/buy', { itemKey: item.itemKey })}
                        className="rounded bg-[#c95012] px-2.5 py-1.5 text-[10px] font-bold text-white shrink-0"
                      >
                        Buy ₹{item.priceMoney}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'medical' && player && (
            <div className="space-y-4">
              <div className="rounded border border-[#c89b3c]/50 bg-[#231a12] p-3">
                <div className="font-display text-sm font-bold text-[#f0c878]">
                  Current Medical Status: {player.injury.status.replace(/_/g, ' ').toUpperCase()}
                </div>
                <p className="mt-1 text-[11px] text-[#d6c5aa]">
                  No permanent death in Swarajya Co-op. When injured, teammates can revive you during the rescue window; otherwise you are transported to the nearest friendly Vaidya Shala without losing forts, buildings, or progression.
                </p>
                {player.injury.facilityName && (
                  <div className="mt-2 text-[11px] text-[#39E879]">
                    Facility: <strong>{player.injury.facilityName}</strong> · Treated by <strong>{player.injury.vaidyaName}</strong>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {player.injury.status === 'active' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => post('/api/coop/medical/injure', { damageOverflow: 18, x: playerPos.x, z: playerPos.z })}
                      className="rounded bg-[#a82b1e] px-3 py-1.5 text-[11px] font-bold text-white"
                    >
                      Simulate Battle Injury
                    </button>
                  )}
                  {player.injury.status === 'downed_awaiting_rescue' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => post('/api/coop/medical/revive', { targetPlayerId: player.playerId, useBandage: true })}
                        className="rounded bg-[#2e7d32] px-3 py-1.5 text-[11px] font-bold text-white"
                      >
                        Teammate Revive (Bandage)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => post('/api/coop/medical/transport', { useHerbalMedicine: true })}
                        className="rounded bg-[#e67e22] px-3 py-1.5 text-[11px] font-bold text-[#14100d]"
                      >
                        Transport to Vaidya (Herbal Kadha)
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {facilities.map((f) => (
                  <div key={f.facilityId} className="rounded border border-[#39E879]/30 bg-[#121f17] p-2.5">
                    <div className="font-bold text-[#39E879]">{f.name}</div>
                    <div className="text-[10px] text-[#d6e0db]">{f.region} · {f.vaidyaName}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'coop' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded border border-[#c89b3c]/40 bg-[#231a12] p-3">
                  <div className="font-display text-xs font-bold text-[#f0c878]">Create Co-op World</div>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      placeholder="World name (e.g. Konkan Campaign)"
                      value={worldName}
                      onChange={(e) => setWorldName(e.target.value)}
                      className="flex-1 rounded border border-[#c89b3c]/40 bg-[#120e0a] px-2 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={busy || !worldName.trim()}
                      onClick={() => {
                        post('/api/coop/world/create', { name: worldName });
                        setWorldName('');
                      }}
                      className="rounded bg-[#e67e22] px-3 py-1.5 text-xs font-bold text-[#14100d] disabled:opacity-40"
                    >
                      Create
                    </button>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      placeholder="Join by invite code (e.g. SWRJ-1674)"
                      value={worldCode}
                      onChange={(e) => setWorldCode(e.target.value)}
                      className="flex-1 rounded border border-[#c89b3c]/40 bg-[#120e0a] px-2 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={busy || !worldCode.trim()}
                      onClick={() => {
                        post('/api/coop/world/join', { code: worldCode });
                        setWorldCode('');
                      }}
                      className="rounded border border-[#39E879]/60 bg-[#132219] px-3 py-1.5 text-xs font-bold text-[#39E879]"
                    >
                      Join
                    </button>
                  </div>
                </div>

                <div className="rounded border border-[#c89b3c]/40 bg-[#231a12] p-3">
                  <div className="font-display text-xs font-bold text-[#f0c878]">Form / Join Mavla Squad</div>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      placeholder="Squad name"
                      value={partyName}
                      onChange={(e) => setPartyName(e.target.value)}
                      className="flex-1 rounded border border-[#c89b3c]/40 bg-[#120e0a] px-2 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        post('/api/coop/party/join', { name: partyName || 'Sahyadri Mavla Squad' });
                        setPartyName('');
                      }}
                      className="rounded bg-[#c95012] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Create Squad
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {worlds.map((w) => (
                  <div key={w.worldId} className="rounded border border-[#c89b3c]/30 bg-[#261d15] p-2.5">
                    <div className="font-bold text-[#f0c878]">{w.name}</div>
                    <div className="text-[10px] text-[#cbba9b]">
                      Invite Code: <strong className="text-[#39E879]">{w.inviteCode}</strong> · Max {w.maxPlayers} · Friendly Fire: {w.friendlyFireEnabled ? 'ON' : 'OFF'}
                    </div>
                  </div>
                ))}
              </div>

              {parties.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="font-display text-xs font-bold text-[#f0c878]">Active Squads</h3>
                  {parties.map((p) => (
                    <div key={p.partyId} className="rounded border border-[#39E879]/35 bg-[#121f17] p-2.5 text-[11px]">
                      <div className="font-bold text-[#39E879]">{p.name}</div>
                      <div className="text-[10px] text-[#d6e0db]">
                        Objective: {p.sharedObjective} · Members: {p.members.map((m) => m.displayName).join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'siege' && (
            <ExpansionPanel authSession={authSession} onStatus={setStatusMsg} />
          )}
        </div>
      </div>
    </div>
  );
}

export default CoopLifeModal;

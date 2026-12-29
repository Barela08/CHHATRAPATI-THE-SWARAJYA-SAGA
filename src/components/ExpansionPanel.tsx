import { useCallback, useEffect, useRef, useState } from 'react';
import { GameAudio } from '../game/audio';
import type { DestructibleFortStructure, TreasureItemSpec } from '../game/expansionSystems';
import { getAuthHeaders, type AuthSession } from '../services/auth';

interface WarehouseView {
  storageId: string;
  storageKind: 'personal' | 'group_party' | 'fort_warehouse';
  label: string;
  maxWeightKg: number;
  currentWeightKg: number;
  items: Record<string, number>;
}

interface LootLogView {
  eventId: string;
  fortId: string;
  sourceKind: string;
  totalMoney: number;
  shares: Array<{ playerId: string; money: number; items: Record<string, number> }>;
  distributedAtIso: string;
}

interface AnimalView {
  id: string;
  name: string;
  role: string;
  speedKmh: number;
  habitat: string;
  soundProfile: string;
}

interface ExpansionPanelProps {
  authSession: AuthSession | null;
  onStatus: (msg: string) => void;
}

export function ExpansionPanel({ authSession, onStatus }: ExpansionPanelProps) {
  const audioRef = useRef<GameAudio | null>(null);
  const [fortId, setFortId] = useState('sinhagad');
  const [structures, setStructures] = useState<DestructibleFortStructure[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseView[]>([]);
  const [lootLog, setLootLog] = useState<LootLogView[]>([]);
  const [catalog, setCatalog] = useState<TreasureItemSpec[]>([]);
  const [animals, setAnimals] = useState<AnimalView[]>([]);
  const [audioEnv, setAudioEnv] = useState<'outdoor' | 'fort_interior' | 'valley' | 'forest' | 'battlefield'>('outdoor');
  const [mood, setMood] = useState<'exploration' | 'danger' | 'battle' | 'victory'>('exploration');
  const [busy, setBusy] = useState(false);

  const ensureAudio = () => {
    if (!audioRef.current) {
      audioRef.current = new GameAudio();
    }
    audioRef.current.unlock();
    return audioRef.current;
  };

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  const loadExpansion = useCallback(async () => {
    try {
      const res = await fetch(`/api/coop/expansion/state?fortId=${encodeURIComponent(fortId)}`, {
        headers: getAuthHeaders(authSession),
      });
      if (!res.ok) return;
      const d = await res.json();
      setStructures(d.structures ?? []);
      setWarehouses(d.warehouses ?? []);
      setLootLog(d.lootLog ?? []);
      setCatalog(d.treasureCatalog ?? []);
      setAnimals(d.animals ?? []);
    } catch {
      onStatus('Unable to load siege/loot expansion state.');
    }
  }, [fortId, authSession, onStatus]);

  useEffect(() => {
    loadExpansion();
  }, [loadExpansion]);

  const fireSiegeWeapon = async (structureId: string, weaponKind: 'cannon' | 'battering_ram' | 'matchlock') => {
    setBusy(true);
    try {
      const a = ensureAudio();
      if (weaponKind === 'cannon') a.playCannonFire({ x: 0, y: 2, z: -18 });
      else if (weaponKind === 'matchlock') a.playMusketShot({ x: 3, y: 1.5, z: -14 });
      else a.playDebrisCrash({ x: 0, y: 1, z: -8 });

      const res = await fetch('/api/coop/siege/cannon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders(authSession) },
        body: JSON.stringify({ structureId, weaponKind }),
      });
      const data = await res.json();
      if (data.structure?.isDestroyed) a.playDebrisCrash({ x: 0, y: 2, z: -10 });
      onStatus(data.message || 'Siege action processed.');
      await loadExpansion();
    } finally {
      setBusy(false);
    }
  };

  const repairGate = async (structureId: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/coop/siege/repair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders(authSession) },
        body: JSON.stringify({ structureId }),
      });
      const data = await res.json();
      onStatus(data.message || 'Repaired.');
      await loadExpansion();
    } finally {
      setBusy(false);
    }
  };

  const claimLoot = async (sourceKind: 'military_spoil' | 'fort_treasury' | 'naval_prize') => {
    setBusy(true);
    try {
      const res = await fetch('/api/coop/loot/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders(authSession) },
        body: JSON.stringify({
          claimKey: `${fortId}_${sourceKind}_${Date.now()}`,
          fortId,
          sourceKind,
          participantIds: [authSession?.uid || 'mv_local_guest', 'mv_squadmate_ally'],
        }),
      });
      const data = await res.json();
      if (data.ok) ensureAudio().playLootChime(sourceKind === 'fort_treasury');
      onStatus(data.message || 'Spoils claimed.');
      await loadExpansion();
    } finally {
      setBusy(false);
    }
  };

  const transferOne = async (fromId: string, toId: string, itemKey: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/coop/warehouse/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders(authSession) },
        body: JSON.stringify({ fromStorageId: fromId, toStorageId: toId, itemKey, qty: 1 }),
      });
      const data = await res.json();
      onStatus(data.message || 'Warehouse updated.');
      await loadExpansion();
    } finally {
      setBusy(false);
    }
  };

  const personalWh = warehouses.find((w) => w.storageKind === 'personal');
  const fortWh = warehouses.find((w) => w.storageKind === 'fort_warehouse');

  return (
    <div className="space-y-4">
      {/* Historical Soundscape & Siege Horns */}
      <div className="rounded border border-[#c89b3c]/40 bg-[#231a12] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-display text-xs font-bold text-[#f0c878]">
              3D Positional Historical Audio Engine & Siege Horns
            </div>
            <div className="text-[10px] text-[#cbba9b]">
              Acoustic echo profile & context-sensitive war-drum mood (zero external MP3 loops)
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <select
              aria-label="Audio Environment"
              value={audioEnv}
              onChange={(e) => {
                const v = e.target.value as typeof audioEnv;
                setAudioEnv(v);
                ensureAudio().setEnvironment(v);
                onStatus(`Acoustic space switched to ${v.replace('_', ' ')}.`);
              }}
              className="rounded border border-[#c89b3c]/40 bg-[#120e0a] px-2 py-1 text-[10px] text-[#f0c878]"
            >
              <option value="outdoor">Outdoor Ridge</option>
              <option value="fort_interior">Fort Interior (Echo)</option>
              <option value="valley">Sahyadri Valley</option>
              <option value="forest">Dense Forest</option>
              <option value="battlefield">Battlefield</option>
            </select>
            <select
              aria-label="Audio Mood"
              value={mood}
              onChange={(e) => {
                const v = e.target.value as typeof mood;
                setMood(v);
                ensureAudio().setMood(v);
                onStatus(`Music mood set to ${v}.`);
              }}
              className="rounded border border-[#c89b3c]/40 bg-[#120e0a] px-2 py-1 text-[10px] text-[#f0c878]"
            >
              <option value="exploration">Exploration</option>
              <option value="danger">Danger</option>
              <option value="battle">Battle</option>
              <option value="victory">Victory</option>
            </select>
          </div>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button type="button" onClick={() => ensureAudio().playTutariBlast({ x: 0, y: 2, z: -8 })} className="rounded bg-[#e67e22] px-2.5 py-1 text-[10px] font-bold text-[#14100d]">
            Blow Tutari
          </button>
          <button type="button" onClick={() => ensureAudio().playConchShell({ x: 2, y: 2, z: -12 })} className="rounded bg-[#c89b3c] px-2.5 py-1 text-[10px] font-bold text-[#14100d]">
            Blow Shankha (Conch)
          </button>
          <button type="button" onClick={() => ensureAudio().playCannonFire({ x: -8, y: 2, z: -20 })} className="rounded bg-[#a82b1e] px-2.5 py-1 text-[10px] font-bold text-white">
            Test Cannon Boom
          </button>
          <button type="button" onClick={() => ensureAudio().playHorseHoof(true, { x: 0, y: 0, z: -4 })} className="rounded border border-[#c89b3c]/50 bg-[#2e2319] px-2.5 py-1 text-[10px] text-[#f0c878]">
            Horse Gallop SFX
          </button>
          <button type="button" onClick={() => ensureAudio().playBowRelease({ x: 4, y: 1.5, z: -6 })} className="rounded border border-[#c89b3c]/50 bg-[#2e2319] px-2.5 py-1 text-[10px] text-[#f0c878]">
            Bow Twang SFX
          </button>
        </div>
      </div>

      {/* Destructible Siege Fort Structures */}
      <div className="rounded border border-[#c89b3c]/40 bg-[#231a12] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-display text-xs font-bold text-[#f0c878]">
            Siege Artillery & Destructible Fort Defenses
          </div>
          <select
            aria-label="Target Fort"
            value={fortId}
            onChange={(e) => setFortId(e.target.value)}
            className="rounded border border-[#c89b3c]/40 bg-[#120e0a] px-2 py-1 text-[10px] text-[#f0c878]"
          >
            <option value="sinhagad">Sinhagad</option>
            <option value="shivneri">Shivneri</option>
            <option value="raigad">Raigad</option>
            <option value="rajgad">Rajgad</option>
            <option value="pratapgad">Pratapgad</option>
            <option value="panhala">Panhala</option>
          </select>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {structures.map((st) => {
            const pct = Math.round((st.hp / st.maxHp) * 100);
            return (
              <div key={st.structureId} className="rounded border border-[#c89b3c]/30 bg-[#140f0b] p-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[#f4ede1]">{st.label}</span>
                  <span className={st.isDestroyed ? 'font-bold text-[#ef5350]' : 'text-[#f0c878]'}>
                    {st.isDestroyed ? 'BREACHED' : `${st.hp}/${st.maxHp} HP`}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-[#2a2016]">
                  <div
                    className={`h-full ${pct > 50 ? 'bg-[#39E879]' : pct > 20 ? 'bg-[#f0c878]' : 'bg-[#e53935]'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  <button type="button" disabled={busy || st.isDestroyed} onClick={() => fireSiegeWeapon(st.structureId, 'cannon')} className="rounded bg-[#a82b1e] px-2 py-0.5 text-[10px] font-bold text-white disabled:opacity-40">
                    Cannon (-95)
                  </button>
                  <button type="button" disabled={busy || st.isDestroyed} onClick={() => fireSiegeWeapon(st.structureId, 'battering_ram')} className="rounded bg-[#8a4d18] px-2 py-0.5 text-[10px] font-bold text-white disabled:opacity-40">
                    Ram (-65)
                  </button>
                  <button type="button" disabled={busy || st.isDestroyed} onClick={() => fireSiegeWeapon(st.structureId, 'matchlock')} className="rounded bg-[#3b4e5a] px-2 py-0.5 text-[10px] font-bold text-white disabled:opacity-40">
                    Matchlock (-18)
                  </button>
                  <button type="button" disabled={busy} onClick={() => repairGate(st.structureId)} className="rounded border border-[#39E879]/50 bg-[#12241a] px-2 py-0.5 text-[10px] text-[#39E879]">
                    Repair
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Military Spoils Loot & Persistent Warehouses */}
      <div className="rounded border border-[#c89b3c]/40 bg-[#231a12] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-display text-xs font-bold text-[#f0c878]">
              Military Spoils & Persistent Warehouses
            </div>
            <div className="text-[10px] text-[#cbba9b]">
              Fair co-op split enforced server-side. Civilian home looting is strictly disabled.
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" disabled={busy} onClick={() => claimLoot('military_spoil')} className="rounded bg-[#c95012] px-2.5 py-1 text-[10px] font-bold text-white">
              Claim Military Spoil
            </button>
            <button type="button" disabled={busy} onClick={() => claimLoot('fort_treasury')} className="rounded bg-[#c89b3c] px-2.5 py-1 text-[10px] font-bold text-[#14100d]">
              Claim Fort Treasury
            </button>
            <button type="button" disabled={busy} onClick={() => claimLoot('naval_prize')} className="rounded bg-[#1a6a70] px-2.5 py-1 text-[10px] font-bold text-white">
              Claim Naval Prize
            </button>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-3">
          {warehouses.map((wh) => (
            <div key={wh.storageId} className="rounded border border-[#39E879]/30 bg-[#121f17] p-2.5 text-[10px]">
              <div className="font-bold text-[#39E879]">{wh.label}</div>
              <div className="text-[#cbba9b]">
                Weight: {wh.currentWeightKg} / {wh.maxWeightKg} kg
              </div>
              <div className="mt-1.5 space-y-1">
                {Object.entries(wh.items).map(([key, qty]) => {
                  const spec = catalog.find((c) => c.itemKey === key);
                  const canMoveToFort = wh.storageKind === 'personal' && fortWh;
                  const canMoveToPersonal = wh.storageKind === 'fort_warehouse' && personalWh;
                  return (
                    <div key={key} className="flex items-center justify-between gap-1 rounded bg-[#0c140f] px-1.5 py-0.5">
                      <span className="truncate text-[#f4ede1]" title={spec?.historicalContext}>
                        {spec?.name ?? key}: <strong>{qty}</strong>
                      </span>
                      {canMoveToFort && (
                        <button type="button" disabled={busy} onClick={() => transferOne(wh.storageId, fortWh.storageId, key)} className="text-[#f0c878] hover:underline">
                          →Vault
                        </button>
                      )}
                      {canMoveToPersonal && (
                        <button type="button" disabled={busy} onClick={() => transferOne(wh.storageId, personalWh.storageId, key)} className="text-[#00C8D7] hover:underline">
                          →Bag
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {lootLog.length > 0 && (
          <div className="mt-2 rounded bg-[#140f0b] p-2 text-[10px] text-[#d6c5aa]">
            Latest Fair Split: <strong>{lootLog[0].fortId.toUpperCase()} ({lootLog[0].sourceKind})</strong> —{' '}
            {lootLog[0].shares.map((s) => `${s.playerId}: ₹${s.money}`).join(' · ')}
          </div>
        )}
      </div>

      {/* Historical Animals & Ecology */}
      <div className="rounded border border-[#c89b3c]/35 bg-[#231a12] p-3">
        <div className="font-display text-xs font-bold text-[#f0c878]">
          17th-Century Fauna & Transport Ecology
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4 text-[10px]">
          {animals.map((an) => (
            <div key={an.id} className="rounded bg-[#140f0b] p-2">
              <div className="font-bold text-[#f4ede1]">{an.name}</div>
              <div className="text-[#cbba9b]">{an.role} · {an.speedKmh} km/h</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default ExpansionPanel;

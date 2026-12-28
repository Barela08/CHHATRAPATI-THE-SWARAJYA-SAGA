import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Anchor,
  Bird,
  Eye,
  Mountain,
  Redo2,
  Shield,
  Undo2,
} from 'lucide-react';
import { planFortStreaming } from '../game/fortLoader';
import { SERVER_TICK_HZ, selectMultiplayerTransport } from '../game/networkSync';
import { getGrassQualityBudget } from '../game/shaders/grassContract';
import { evaluateCommanderDirective } from '../game/shivajiAI';
import {
  DISGUISE_PROFILES,
  dispatchPigeonIntel,
  evaluateStealthTick,
  type IntelKind,
  type IntelReport,
} from '../game/stealthSystem';
import {
  HISTORICAL_FORTS_REGISTRY,
  MAVLA_ROLES,
  getFortById,
  getMavlaRoleSpec,
  sampleFortTerrainHeight,
  sampleTerrainSlope,
  type DisguiseId,
  type FortCategory,
  type MavlaRoleId,
  type TacticalFormationId,
} from '../game/terrainGen';
import {
  canRedo,
  canUndo,
  createUndoStack,
  pushUndoState,
  redoState,
  undoState,
} from '../game/undoStack';
import { refreshFeatureFlagsFromApi, type FeatureFlags } from '../services/featureFlags';
import { getAllowedBridgeOrigins } from '../services/postMessageBridge';

export interface TacticalPlan {
  roleId: MavlaRoleId;
  disguiseId: DisguiseId;
  formationId: TacticalFormationId;
  fortId: string;
}

interface HealthResponse {
  status: string;
  product: string;
  environment: string;
  uptimeSec: number;
  memoryMb: number;
  mode: string;
  services: Record<string, boolean>;
}

interface WarRoomModalProps {
  initialPlan: TacticalPlan;
  onDeploy: (plan: TacticalPlan) => void;
  onClose: () => void;
}

type WarRoomTab = 'loadout' | 'forts' | 'systems';

const FORMATIONS: Array<{ id: TacticalFormationId; label: string; note: string }> = [
  { id: 'shield_wall', label: 'Shield Wall', note: 'Steady frontline Dhal formation at Maha Darwaza.' },
  { id: 'ganimi_kava_pincer', label: 'Ganimi Kava Pincer', note: 'Swift flanking hit-and-retreat maneuver.' },
  { id: 'cliff_infiltration', label: 'Cliff Infiltration', note: 'Quiet rope ascent targeting unguarded ledges.' },
  { id: 'coastal_flank', label: 'Coastal Flank', note: 'Naval boat sweep around outer sea-fort bastions.' },
];

export default function WarRoomModal({ initialPlan, onDeploy, onClose }: WarRoomModalProps) {
  const [tab, setTab] = useState<WarRoomTab>('loadout');
  const [stack, setStack] = useState(() => createUndoStack<TacticalPlan>(initialPlan, 30));
  const [fortFilter, setFortFilter] = useState<'all' | FortCategory>('all');
  const [observerDistance, setObserverDistance] = useState(11);
  const [isCrouching, setIsCrouching] = useState(true);
  const [intelReports, setIntelReports] = useState<IntelReport[]>([]);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [flags, setFlags] = useState<FeatureFlags | null>(null);

  const plan = stack.present;
  const activeRole = getMavlaRoleSpec(plan.roleId);
  const activeFort = getFortById(plan.fortId);

  const updatePlan = (patch: Partial<TacticalPlan>) => {
    setStack((prev) => pushUndoState(prev, { ...prev.present, ...patch }));
  };

  useEffect(() => {
    if (tab !== 'systems') return;
    let active = true;
    fetch('/api/health', { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: HealthResponse) => {
        if (active) {
          setHealth(data);
          setHealthError(null);
        }
      })
      .catch((err) => {
        if (active) setHealthError(err instanceof Error ? err.message : 'Health check unreachable');
      });

    refreshFeatureFlagsFromApi().then((loaded) => {
      if (active) setFlags(loaded);
    });

    return () => {
      active = false;
    };
  }, [tab]);

  const stealthPreview = useMemo(() => {
    return evaluateStealthTick(
      0,
      {
        x: 0,
        z: observerDistance,
        isCrouching,
        isSprinting: false,
        disguise: plan.disguiseId,
        roleStealthMultiplier: activeRole.stealthMultiplier,
      },
      [
        {
          id: 'gate_sentry',
          x: 0,
          z: 0,
          yaw: 0,
          visionRange: 20,
          visionHalfAngleRad: 0.65,
          disguisePenetration: 1.0,
        },
      ],
      1.0,
      true
    );
  }, [observerDistance, isCrouching, plan.disguiseId, activeRole.stealthMultiplier]);

  const commanderOrder = useMemo(() => {
    return evaluateCommanderDirective({
      fortCategory: activeFort.category,
      formation: plan.formationId,
      mavlaHpRatio: 0.85,
      enemiesRemaining: 3,
      wave: 1,
      stealthAlert: stealthPreview.alertLevel,
      intelReports,
    });
  }, [activeFort.category, plan.formationId, stealthPreview.alertLevel, intelReports]);

  const filteredForts = useMemo(
    () =>
      fortFilter === 'all'
        ? HISTORICAL_FORTS_REGISTRY
        : HISTORICAL_FORTS_REGISTRY.filter((f) => f.category === fortFilter),
    [fortFilter]
  );

  const streamPlan = useMemo(() => {
    return planFortStreaming(
      activeFort.id,
      0,
      0,
      'medium',
      48,
      (import.meta.env as Record<string, string | undefined>).VITE_CDN_ASSETS_BASE_URL
    );
  }, [activeFort.id]);

  const grassBudget = useMemo(() => getGrassQualityBudget('medium'), []);
  const transportPlan = useMemo(
    () =>
      selectMultiplayerTransport(
        Boolean((import.meta.env as Record<string, string | undefined>).VITE_MULTIPLAYER_WS_URL),
        typeof RTCPeerConnection !== 'undefined'
      ),
    []
  );
  const allowedOrigins = useMemo(() => getAllowedBridgeOrigins(), []);

  const handleDispatchIntel = (kind: IntelKind) => {
    const report = dispatchPigeonIntel(activeFort.id, kind, intelReports.length * 12 + 4);
    setIntelReports((prev) => [report, ...prev.filter((r) => r.kind !== kind)]);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="war-room-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-[#39E879]/35 bg-[#0A0A0A] text-[#f4f7f5] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#39E879]/25 bg-[#101211] px-4 py-3 sm:px-6">
          <div>
            <h2
              id="war-room-title"
              className="font-display text-base font-bold tracking-[0.08em] text-[#39E879] sm:text-lg"
            >
              Swarajya Tactical War Room
            </h2>
            <p className="text-[11px] text-[#98a8a0]">
              Mavla Loadout · Jasoosi Espionage · Forts Registry · Live Systems · HackifyPro
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Tactical Undo / Redo Stack */}
            <button
              type="button"
              disabled={!canUndo(stack)}
              onClick={() => setStack((s) => undoState(s))}
              aria-label="Undo tactical change"
              className="flex items-center gap-1 rounded border border-[#00C8D7]/40 bg-[#131718] px-2.5 py-1.5 text-xs font-semibold text-[#00C8D7] transition-colors hover:bg-[#1a2224] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              disabled={!canRedo(stack)}
              onClick={() => setStack((s) => redoState(s))}
              aria-label="Redo tactical change"
              className="flex items-center gap-1 rounded border border-[#00C8D7]/40 bg-[#131718] px-2.5 py-1.5 text-xs font-semibold text-[#00C8D7] transition-colors hover:bg-[#1a2224] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
              <span>Redo</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close War Room"
              className="ml-1 rounded px-2.5 py-1 text-sm font-semibold text-[#98a8a0] hover:bg-white/10 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          className="flex items-center gap-1 overflow-x-auto border-b border-white/10 bg-[#0d0e0e] px-4 py-2 sm:px-6"
          role="tablist"
          aria-label="War room sections"
        >
          {([
            { id: 'loadout', label: 'Loadout & Orders', icon: Shield },
            { id: 'forts', label: 'Forts & Jasoosi', icon: Eye },
            { id: 'systems', label: 'Health & Flags', icon: Activity },
          ] as const).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`flex shrink-0 items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === id
                  ? 'bg-[#39E879] text-[#0A0A0A]'
                  : 'text-[#b5c2bc] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
          <span className="font-mono-num ml-auto hidden text-[11px] text-[#98a8a0] sm:inline">
            Undo stack: {stack.past.length} back · {stack.future.length} fwd
          </span>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {tab === 'loadout' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-8">
                {/* Role Selection (Exclusively Mavla roles) */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#39E879]">
                      1. Choose Mavla Role (Shivaji Maharaj is AI Commander Only)
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {MAVLA_ROLES.map((role) => {
                      const selected = plan.roleId === role.id;
                      return (
                        <button
                          key={role.id}
                          type="button"
                          onClick={() => updatePlan({ roleId: role.id })}
                          className={`rounded border p-3 text-left transition-colors ${
                            selected
                              ? 'border-[#39E879] bg-[#39E879]/10'
                              : 'border-white/15 bg-[#121413] hover:border-[#39E879]/45'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-white">{role.nameEn}</span>
                            <span className="font-deva text-[11px] text-[#00C8D7]">
                              {role.nameMr}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[#98a8a0]">{role.specialty}</p>
                          <div className="font-mono-num mt-2 flex flex-wrap gap-3 text-[10px] text-[#d5e0db]">
                            <span>HP {100 + role.hpBonus}</span>
                            <span>STA {100 + role.staminaBonus}</span>
                            <span>SPD {Math.round(role.speedMultiplier * 100)}%</span>
                            <span>STEALTH {role.stealthMultiplier.toFixed(2)}x</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Disguise & Formation */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#00C8D7]">
                      2. Jasoosi Disguise Kit
                    </h3>
                    <div className="space-y-1.5">
                      {DISGUISE_PROFILES.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => updatePlan({ disguiseId: d.id })}
                          className={`flex w-full items-center justify-between rounded border px-3 py-2 text-left text-xs transition-colors ${
                            plan.disguiseId === d.id
                              ? 'border-[#00C8D7] bg-[#00C8D7]/12 text-white'
                              : 'border-white/12 bg-[#121413] text-[#c7d3ce] hover:border-[#00C8D7]/40'
                          }`}
                        >
                          <span className="font-semibold">{d.labelEn}</span>
                          <span className="font-mono-num text-[10px] text-[#00C8D7]">
                            {Math.round(d.suspicionFactor * 100)}% vis
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#00C8D7]">
                      3. Squad Tactical Formation
                    </h3>
                    <div className="space-y-1.5">
                      {FORMATIONS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => updatePlan({ formationId: f.id })}
                          className={`w-full rounded border px-3 py-2 text-left transition-colors ${
                            plan.formationId === f.id
                              ? 'border-[#00C8D7] bg-[#00C8D7]/12 text-white'
                              : 'border-white/12 bg-[#121413] text-[#c7d3ce] hover:border-[#00C8D7]/40'
                          }`}
                        >
                          <div className="text-xs font-semibold">{f.label}</div>
                          <div className="text-[11px] text-[#98a8a0]">{f.note}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right briefing pane: Shivaji AI Commander Order Preview */}
              <aside className="flex flex-col justify-between gap-4 rounded border border-[#39E879]/25 bg-[#101312] p-4 lg:col-span-4">
                <div className="space-y-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#c89b3c]">
                    AI Commander Directive (Gameplay Cue)
                  </div>
                  <h4 className="font-display text-sm font-bold text-[#f4f7f5]">
                    Chhatrapati Shivaji Maharaj (NPC)
                  </h4>
                  <p className="rounded border border-[#c89b3c]/30 bg-[#191612] p-3 text-xs leading-relaxed text-[#f0e3cb]">
                    “{commanderOrder.labelEn}”
                  </p>
                  <p className="font-deva text-xs text-[#39E879]">{commanderOrder.labelMr}</p>
                  <div className="space-y-1 border-t border-white/10 pt-3 text-[11px] text-[#98a8a0]">
                    <div>
                      <strong className="text-white">Tactical effect:</strong>{' '}
                      {commanderOrder.tacticalBonus}
                    </div>
                    <div>
                      <strong className="text-white">Audio cue:</strong>{' '}
                      <span className="font-mono-num text-[#00C8D7]">
                        {commanderOrder.audioCueId}
                      </span>{' '}
                      (procedural fallback until actor voice packs are hosted)
                    </div>
                    <div>
                      <strong className="text-white">Equipment:</strong>{' '}
                      {activeRole.equipment.join(', ')}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-white/10 pt-3">
                  <p className="text-[11px] text-[#98a8a0]">
                    Playable 3D vertical slice launches at{' '}
                    <strong className="text-white">Shivneri Fort</strong> with your selected
                    Mavla stats applied live.
                  </p>
                  <button
                    type="button"
                    onClick={() => onDeploy(plan)}
                    className="w-full rounded bg-[#39E879] px-4 py-2.5 text-sm font-bold tracking-wide text-[#0A0A0A] transition-colors hover:bg-[#52f08d]"
                  >
                    Deploy as {activeRole.nameEn}
                  </button>
                </div>
              </aside>
            </div>
          )}

          {tab === 'forts' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#39E879]">
                    Historical Forts Registry ({filteredForts.length})
                  </h3>
                  <div className="flex items-center gap-1 rounded border border-white/15 p-0.5 text-[11px]">
                    {([
                      { id: 'all', label: 'All' },
                      { id: 'giri_durg', label: 'Hill (Giri)' },
                      { id: 'jala_durg', label: 'Sea (Jala)' },
                    ] as const).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFortFilter(f.id)}
                        className={`rounded px-2 py-1 font-semibold ${
                          fortFilter === f.id
                            ? 'bg-[#00C8D7] text-[#0A0A0A]'
                            : 'text-[#b5c2bc] hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {filteredForts.map((fort) => {
                    const selected = fort.id === plan.fortId;
                    const Icon = fort.category === 'giri_durg' ? Mountain : Anchor;
                    return (
                      <button
                        key={fort.id}
                        type="button"
                        onClick={() => updatePlan({ fortId: fort.id })}
                        className={`rounded border p-3 text-left transition-colors ${
                          selected
                            ? 'border-[#00C8D7] bg-[#00C8D7]/10'
                            : 'border-white/12 bg-[#121413] hover:border-white/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                            <Icon className="h-3.5 w-3.5 text-[#00C8D7]" />
                            {fort.nameEn}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              fort.releaseStatus === 'playable_prototype'
                                ? 'bg-[#39E879]/20 text-[#39E879]'
                                : 'bg-white/10 text-[#98a8a0]'
                            }`}
                          >
                            {fort.releaseStatus === 'playable_prototype' ? 'Playable' : 'Planned'}
                          </span>
                        </div>
                        <div className="font-deva mt-0.5 text-[11px] text-[#98a8a0]">
                          {fort.nameMr} · {fort.yearLabel}
                        </div>
                        <div className="font-mono-num mt-1.5 text-[10px] text-[#c7d3ce]">
                          {fort.elevationMeters}m · Seed #{fort.seed} · {fort.region}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Terrain/LOD Streaming + Jasoosi Vision Simulator */}
              <div className="space-y-4 lg:col-span-5">
                <div className="rounded border border-white/15 bg-[#111413] p-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#00C8D7]">
                    {activeFort.nameEn} · Streaming & Terrain Telemetry
                  </h4>
                  <div className="font-mono-num mt-2 grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded bg-[#0A0A0A] p-2">
                      <div className="text-[10px] text-[#98a8a0]">Sample (0,0) Y</div>
                      <div className="font-bold text-[#39E879]">
                        {sampleFortTerrainHeight(activeFort, 0, 0)}m
                      </div>
                    </div>
                    <div className="rounded bg-[#0A0A0A] p-2">
                      <div className="text-[10px] text-[#98a8a0]">Courtyard Slope</div>
                      <div className="font-bold text-[#00C8D7]">
                        {sampleTerrainSlope(activeFort, 0, 0)}
                      </div>
                    </div>
                    <div className="rounded bg-[#0A0A0A] p-2">
                      <div className="text-[10px] text-[#98a8a0]">LOD VRAM Est.</div>
                      <div className="font-bold text-white">
                        {streamPlan.totalEstimatedVramMb}/{streamPlan.budgetMb} MB
                      </div>
                    </div>
                    <div className="rounded bg-[#0A0A0A] p-2">
                      <div className="text-[10px] text-[#98a8a0]">Grass Budget</div>
                      <div className="font-bold text-white">
                        {grassBudget.maxInstances.toLocaleString()} blades
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-[#98a8a0]">
                    Asset Source:{' '}
                    <span className="text-white">
                      {streamPlan.cdnConfigured
                        ? 'CDN Draco/KTX2 streaming'
                        : 'Built-in procedural fort fallback (no CDN URL set)'}
                    </span>
                  </p>
                </div>

                <div className="rounded border border-[#39E879]/25 bg-[#101312] p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#39E879]">
                      Jasoosi Vision-Cone Check
                    </h4>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        stealthPreview.alertLevel === 'compromised'
                          ? 'bg-red-500/25 text-red-300'
                          : stealthPreview.alertLevel === 'suspicious'
                            ? 'bg-amber-500/25 text-amber-300'
                            : 'bg-[#39E879]/20 text-[#39E879]'
                      }`}
                    >
                      {stealthPreview.alertLevel}
                    </span>
                  </div>

                  <label className="mt-3 block text-[11px] text-[#c7d3ce]">
                    Sentry Distance: <strong className="font-mono-num">{observerDistance}m</strong>
                    <input
                      type="range"
                      min={2}
                      max={26}
                      value={observerDistance}
                      onChange={(e) => setObserverDistance(Number(e.target.value))}
                      className="mt-1 w-full accent-[#39E879]"
                    />
                  </label>

                  <label className="mt-2 flex items-center gap-2 text-xs text-[#c7d3ce]">
                    <input
                      type="checkbox"
                      checked={isCrouching}
                      onChange={(e) => setIsCrouching(e.target.checked)}
                      className="accent-[#39E879]"
                    />
                    Crouch / low profile movement
                  </label>

                  <div className="mt-3 h-2.5 w-full overflow-hidden rounded bg-black">
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${stealthPreview.suspicion}%`,
                        backgroundColor:
                          stealthPreview.alertLevel === 'compromised'
                            ? '#ef4444'
                            : stealthPreview.alertLevel === 'suspicious'
                              ? '#f59e0b'
                              : '#39E879',
                      }}
                    />
                  </div>
                  <div className="font-mono-num mt-1 flex justify-between text-[10px] text-[#98a8a0]">
                    <span>Suspicion +{stealthPreview.suspicion}% / sec</span>
                    <span>Role stealth {activeRole.stealthMultiplier.toFixed(2)}x</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDispatchIntel('hidden_tunnel')}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded border border-[#00C8D7]/50 bg-[#00C8D7]/12 px-3 py-1.5 text-xs font-semibold text-[#00C8D7] hover:bg-[#00C8D7]/20"
                  >
                    <Bird className="h-3.5 w-3.5" />
                    Dispatch Coded Pigeon Intel ({intelReports.length} sent)
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'systems' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded border border-white/15 bg-[#111413] p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#39E879]">
                  Live Server Health (/api/health)
                </h3>
                {healthError && (
                  <p className="mt-2 text-xs text-red-300">Error: {healthError}</p>
                )}
                {!health && !healthError && (
                  <p className="mt-2 text-xs text-[#98a8a0]">Checking server status...</p>
                )}
                {health && (
                  <div className="mt-2 space-y-2 text-xs">
                    <div className="font-mono-num grid grid-cols-2 gap-2">
                      <div className="rounded bg-[#0A0A0A] p-2">
                        <span className="text-[10px] text-[#98a8a0]">Status / Mode</span>
                        <div className="font-bold text-[#39E879]">
                          {health.status.toUpperCase()} · {health.mode}
                        </div>
                      </div>
                      <div className="rounded bg-[#0A0A0A] p-2">
                        <span className="text-[10px] text-[#98a8a0]">Uptime / RAM</span>
                        <div className="font-bold text-white">
                          {health.uptimeSec}s · {health.memoryMb} MB
                        </div>
                      </div>
                    </div>
                    <div className="divide-y divide-white/10 rounded bg-[#0A0A0A] px-3 py-1">
                      {Object.entries(health.services).map(([k, v]) => (
                        <div key={k} className="flex items-center justify-between py-1.5 text-[11px]">
                          <span className="text-[#b5c2bc]">{k}</span>
                          <span
                            className={`font-mono-num font-bold ${
                              v ? 'text-[#39E879]' : 'text-[#98a8a0]'
                            }`}
                          >
                            {v ? 'configured' : 'unset'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div className="rounded border border-white/15 bg-[#111413] p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#00C8D7]">
                    Multiplayer & Security Contract
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#c7d3ce]">
                    <li>
                      <strong className="text-white">Tick Rate:</strong>{' '}
                      <span className="font-mono-num text-[#39E879]">{SERVER_TICK_HZ} Hz</span>{' '}
                      authoritative + 60Hz client prediction & 500ms lag comp
                    </li>
                    <li>
                      <strong className="text-white">Active Transport:</strong>{' '}
                      <span className="font-mono-num text-[#00C8D7]">
                        {transportPlan.selected}
                      </span>{' '}
                      ({transportPlan.reason})
                    </li>
                    <li>
                      <strong className="text-white">postMessage Origins:</strong>{' '}
                      <span className="font-mono-num text-[11px]">{allowedOrigins.join(', ')}</span>
                    </li>
                    <li>
                      <strong className="text-white">Database Schema:</strong> Migrations{' '}
                      <span className="font-mono-num">0001 / 0002 / 0003</span> with PgBouncer
                      indexes & default-deny RLS
                    </li>
                  </ul>
                </div>

                {flags && (
                  <div className="rounded border border-white/15 bg-[#111413] p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#39E879]">
                      Runtime Feature Flags (/api/feature-flags)
                    </h3>
                    <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                      {Object.entries(flags).map(([k, enabled]) => (
                        <div
                          key={k}
                          className="flex items-center justify-between rounded bg-[#0A0A0A] px-2.5 py-1.5"
                        >
                          <span className="truncate pr-2 text-[#b5c2bc]">{k}</span>
                          <span
                            className={`font-mono-num font-bold ${
                              enabled ? 'text-[#39E879]' : 'text-[#73807a]'
                            }`}
                          >
                            {enabled ? 'ON' : 'OFF'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#0d0e0e] px-4 py-2.5 text-[11px] text-[#98a8a0] sm:px-6">
          <span>
            Chhatrapati: The Swarajya Saga · <strong className="text-[#39E879]">A Product of HackifyPro</strong>
          </span>
          <span>Honest status: Only Shivneri Fort prototype is playable today; live cloud/MP await credentials.</span>
        </div>
      </div>
    </div>
  );
}

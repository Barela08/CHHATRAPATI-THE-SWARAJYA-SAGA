import { getDirectionalAttackSpec } from '../game/directionalCombat';
import type { LocalizedStrings } from '../i18n/strings';
import {
  DEFAULT_CONTROL_BINDINGS,
  formatInputCodeLabel,
  type ControlBindings,
} from '../game/controls';
import { FORT_COLLIDERS } from '../game/rules';
import type { HudSnapshot } from '../types/game';

interface GameHUDProps {
  hud: HudSnapshot;
  bindings?: ControlBindings;
  t: LocalizedStrings;
  onPause: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onOpenEmpireMap?: () => void;
  isMobileUi: boolean;
}

const COMPASS_MARKS = [
  { deg: 0, label: 'N', kind: 'cardinal' as const },
  { deg: 45, label: 'NE', kind: 'inter' as const },
  { deg: 90, label: 'E', kind: 'cardinal' as const },
  { deg: 135, label: 'SE', kind: 'inter' as const },
  { deg: 180, label: 'S', kind: 'cardinal' as const },
  { deg: 225, label: 'SW', kind: 'inter' as const },
  { deg: 270, label: 'W', kind: 'cardinal' as const },
  { deg: 315, label: 'NW', kind: 'inter' as const },
];

function wrapSignedDeg(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

function getRoleLabel(role: HudSnapshot['mavlaRole'], fallback: string): string {
  if (role === 'jasoos') return 'Jasoos Scout';
  if (role === 'climber') return 'Cliff Climber';
  if (role === 'raider') return 'Sea Raider';
  return fallback;
}

/** Stylized antique-gold Maratha emblem (no fabricated photorealistic portrait) */
function MavlaCrestSvg() {
  return (
    <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id="crestBg" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#3a291b" />
          <stop offset="100%" stopColor="#140f0b" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="23" fill="url(#crestBg)" />
      {/* Crossed Talwars behind shield */}
      <path d="M11 37 L35 12" stroke="#d9c6a3" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M37 37 L13 12" stroke="#d9c6a3" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M10 34 L15 39" stroke="#c89b3c" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M38 34 L33 39" stroke="#c89b3c" strokeWidth="2.4" strokeLinecap="round" />
      {/* Stylized Maratha Pagdi / Dhal Silhouette */}
      <circle cx="24" cy="25" r="9.5" fill="#2b1e15" stroke="#e2b45d" strokeWidth="2" />
      <path d="M17 20 Q24 11 31 20 Q24 18 17 20 Z" fill="#df631b" stroke="#f0c878" strokeWidth="1" />
      <circle cx="24" cy="25.5" r="2.1" fill="#e2b45d" />
      <circle cx="20.2" cy="23.4" r="1.1" fill="#c89b3c" />
      <circle cx="27.8" cy="23.4" r="1.1" fill="#c89b3c" />
      <circle cx="20.2" cy="27.6" r="1.1" fill="#c89b3c" />
      <circle cx="27.8" cy="27.6" r="1.1" fill="#c89b3c" />
    </svg>
  );
}

/** Stylized royal Maratha seal badge for Chhatrapati Shivaji Maharaj (AI) command banner */
function RoyalSealSvg() {
  return (
    <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true">
      <rect width="40" height="40" rx="4" fill="#241911" />
      <polygon points="20,4 34,20 20,36 6,20" fill="#3a2514" stroke="#e2b45d" strokeWidth="1.6" />
      <path d="M12 24 Q20 11 28 24 Q20 20 12 24 Z" fill="#df631b" stroke="#f2c87e" strokeWidth="0.9" />
      <path d="M20 9 L21.7 13 L26 13.5 L22.8 16.4 L23.6 20.6 L20 18.5 L16.4 20.6 L17.2 16.4 L14 13.5 L18.3 13 Z" fill="#f0c878" transform="scale(0.55) translate(16.4, 24)" />
    </svg>
  );
}

export function GameHUD({
  hud,
  bindings = DEFAULT_CONTROL_BINDINGS,
  t,
  onPause,
  onToggleMute,
  onRestart,
  onOpenEmpireMap,
  isMobileUi,
}: GameHUDProps) {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (hud.ghostHp / Math.max(1, hud.maxHp)) * 100));
  const stamPct = Math.max(0, Math.min(100, (hud.stamina / Math.max(1, hud.maxStamina)) * 100));

  // Compass heading from camera yaw (0 rad = North toward Maha Darwaza)
  const headingDeg = ((((hud.camYaw ?? hud.playerYaw) * 180) / Math.PI) % 360 + 360) % 360;

  // Minimap coordinate mapping (world [-28..28] -> SVG [0..104])
  const mapCoord = (wx: number, wz: number) => ({
    sx: ((wx + 28) / 56) * 104,
    sy: ((28 - wz) / 56) * 104,
  });

  const attackLabel = formatInputCodeLabel(bindings.attack);
  const blockLabel = formatInputCodeLabel(bindings.block);
  const dodgeLabel = formatInputCodeLabel(bindings.dodge);
  const interactLabel = formatInputCodeLabel(bindings.interact);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none"
      aria-label="Game heads-up display"
    >
      {/* Subtle critical low-HP peripheral vignette */}
      {hud.lowHpWarning && (
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            boxShadow: 'inset 0 0 90px 18px rgba(185, 36, 20, 0.45)',
          }}
        />
      )}

      {/* TOP-LEFT: Circular Mavla Emblem + HP/Stamina Bars + Gold Diamond Objective */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          {/* Circular antique-gold emblem */}
          <div className="relative h-12 w-12 sm:h-14 sm:w-14 shrink-0 overflow-hidden rounded-full border-2 border-[#c89b3c] bg-[#17120e] shadow-lg">
            <MavlaCrestSvg />
          </div>

          <div className="w-[158px] sm:w-[196px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-[11px] sm:text-xs font-bold tracking-wider text-[#f4ede1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] whitespace-nowrap">
                {getRoleLabel(hud.mavlaRole, t.hud.playerRole)}
              </span>
              <span className="font-mono-num text-[10px] sm:text-[11px] font-bold text-[#e2b45d] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                {hud.hp}/{hud.maxHp}
              </span>
            </div>

            {/* Crimson Health Bar with Delayed Gold Ghost Bar */}
            <div className="relative mt-1 h-2.5 sm:h-3 w-full overflow-hidden rounded-[2px] border border-[#c89b3c]/55 bg-[#1b1410]/90">
              <div
                className="absolute inset-y-0 left-0 origin-left bg-[#f0be6e] transition-transform duration-150"
                style={{ width: '100%', transform: `scaleX(${ghostPct / 100})` }}
              />
              <div
                className="absolute inset-y-0 left-0 origin-left bg-[#b93221]"
                style={{ width: '100%', transform: `scaleX(${hpPct / 100})` }}
              />
            </div>

            {/* Antique Gold Stamina Bar */}
            <div className="relative mt-1 h-1.5 w-[88%] overflow-hidden rounded-[2px] border border-[#c89b3c]/40 bg-[#1b1410]/90">
              <div
                className="absolute inset-y-0 left-0 origin-left bg-[#d4a442]"
                style={{ width: '100%', transform: `scaleX(${stamPct / 100})` }}
              />
            </div>
          </div>
        </div>

        {/* Gold Diamond Objective directly below portrait */}
        <div className="flex items-start gap-2 pl-1">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-4 w-4 shrink-0 rotate-45 items-center justify-center border border-[#e2b45d] bg-[#1d150f]/90"
          >
            <span className="h-1.5 w-1.5 bg-[#e2b45d]" />
          </span>
          <div className="text-left drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
            <div className="font-display text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#f0c878]">
              {hud.enemiesRemaining === 0 && hud.wave === 2
                ? t.hud.objectiveDone
                : t.hud.objectiveTitle}
            </div>
            <div className="text-[11px] sm:text-xs font-semibold text-[#f4ede1] leading-tight">
              {t.hud.objectiveText}
            </div>
            <div className="font-mono-num mt-0.5 flex items-center gap-1.5 text-[10px] text-[#e2b45d]">
              <span>{t.hud.wave} {hud.wave}/2</span>
              <span aria-hidden="true">·</span>
              <span>{t.hud.enemiesLeft}: {hud.enemiesRemaining}</span>
              <span aria-hidden="true">·</span>
              <span>{hud.score}</span>
            </div>
          </div>
        </div>
      </div>

      {/* TOP-CENTER: Rotating Live Compass Bar + Chhatrapati Shivaji Maharaj AI Banner */}
      <div className="absolute top-3 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 sm:flex">
        {/* Live Rotating Compass */}
        <div className="relative h-6 w-[290px] overflow-hidden border-b border-[#c89b3c]/50 bg-[#14100d]/55 px-2">
          {/* Center tick marker */}
          <div className="absolute top-0 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-[#e2b45d]" />
          {COMPASS_MARKS.map((m) => {
            const rel = wrapSignedDeg(m.deg - headingDeg);
            if (Math.abs(rel) > 85) return null;
            const leftPct = 50 + (rel / 85) * 46;
            return (
              <span
                key={m.label}
                className={`absolute top-1.5 -translate-x-1/2 font-display leading-none ${
                  m.kind === 'cardinal'
                    ? 'text-[11px] font-bold text-[#f4ede1]'
                    : 'text-[9px] font-semibold text-[#c89b3c]/80'
                }`}
                style={{ left: `${leftPct}%` }}
              >
                {m.label}
              </span>
            );
          })}
          {/* Maha Darwaza North Objective Diamond pinned on compass */}
          {(() => {
            const relGate = wrapSignedDeg(0 - headingDeg);
            if (Math.abs(relGate) > 85) return null;
            return (
              <span
                aria-hidden="true"
                className="absolute bottom-0.5 h-2 w-2 -translate-x-1/2 rotate-45 border border-[#f2c87e] bg-[#df631b]"
                style={{ left: `${50 + (relGate / 85) * 46}%` }}
              />
            );
          })()}
        </div>

        {/* Commander / Historical AI Banner directly beneath compass */}
        {hud.subtitleKey && hud.subtitleSpeaker && (
          <div
            className="flex w-[min(460px,52vw)] items-center gap-2.5 border-l-2 border-[#e2b45d] bg-[#16110d]/84 px-3 py-2 shadow-lg"
            aria-live="polite"
          >
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-[#c89b3c]/70">
              <RoyalSealSvg />
            </div>
            <div className="min-w-0 text-left">
              <div className="font-display text-[10px] font-bold tracking-wider text-[#f0c878]">
                {t.speakerNames[hud.subtitleSpeaker]}
              </div>
              <p className="font-deva text-[11px] leading-snug text-[#f4ede1]">
                {t.subtitles[hud.subtitleKey] ?? ''}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Minimal Crisp Icon Controls */}
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4 pointer-events-auto flex items-center gap-1.5">
        {onOpenEmpireMap && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Empire War Map"
            title="Empire War Map [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenEmpireMap();
            }}
            className="hud-panel flex h-9 items-center gap-1 rounded-full border border-[#e67e22]/75 bg-[#24170e]/90 px-3 text-[11px] font-bold text-[#f7c85c] transition-colors hover:border-[#f7c85c]"
          >
            <span>Map</span>
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.muted ? t.hud.unmute : t.hud.mute}
          title={hud.muted ? t.hud.unmute : t.hud.mute}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="hud-panel flex h-9 w-9 items-center justify-center rounded-full border border-[#c89b3c]/50 bg-[#14100d]/80 transition-colors hover:border-[#e2b45d]"
        >
          {hud.muted ? (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.54 8.46a5 5 0 010 7.07" />
              <path d="M19.07 4.93a10 10 0 010 14.14" />
            </svg>
          )}
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label={t.restart}
          title={`${t.restart} [${formatInputCodeLabel(bindings.restart)}]`}
          onClick={(e) => {
            e.currentTarget.blur();
            onRestart();
          }}
          className="hud-panel flex h-9 w-9 items-center justify-center rounded-full border border-[#c89b3c]/50 bg-[#14100d]/80 transition-colors hover:border-[#e2b45d]"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label={t.hud.pause}
          title={`${t.hud.pause} [${formatInputCodeLabel(bindings.pause)}]`}
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          className="hud-panel flex h-9 w-9 items-center justify-center rounded-full border border-[#c89b3c]/50 bg-[#14100d]/80 transition-colors hover:border-[#e2b45d]"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
            <rect x="6" y="4" width="4" height="16" />
            <rect x="14" y="4" width="4" height="16" />
          </svg>
        </button>
      </div>

      {/* CENTER: Directional Combat Reticle — Live Talwar Stance, Slash Arc, Dhal Block & Parry Sparks */}
      {!isMobileUi && (() => {
        const armedDir = hud.armedSwingDir ?? 'right';
        const activeDir = hud.activeSwingDir ?? armedDir;
        const armedSpec = getDirectionalAttackSpec(armedDir);
        const activeSpec = getDirectionalAttackSpec(activeDir);
        return (
          <div
            className="pointer-events-none fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
            aria-hidden="true"
            data-swing-dir={armedDir}
            data-crouching={hud.isCrouching ? 'true' : 'false'}
            data-parrying={hud.isParrying ? 'true' : 'false'}
          >
            <svg viewBox="0 0 120 120" className="h-24 w-24 opacity-90">
              {/* Subtle curved camera-look indicator arcs */}
              <path
                d="M30 42 A36 36 0 0 1 90 42"
                fill="none"
                stroke="rgba(244,237,225,0.42)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <polygon points="90,42 84,36 82,45" fill="rgba(244,237,225,0.56)" />
              <polygon points="30,42 36,36 38,45" fill="rgba(244,237,225,0.56)" />

              {/* Live armed directional talwar stance wedge */}
              <polygon
                points={armedSpec.stanceChevronPoints}
                fill={hud.isAttacking ? '#f0c878' : 'rgba(226,180,93,0.78)'}
              />

              {/* Directional Talwar slash arc matching actual swingDir on LMB attack */}
              {hud.isAttacking && (
                <path
                  d={activeSpec.reticleArcPath}
                  fill="none"
                  stroke="#f0c878"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                />
              )}

              {/* Electric cyan/gold parry spark rays on timed RMB dhal parry */}
              {hud.isParrying && (
                <g stroke="#39E879" strokeWidth="2.4" strokeLinecap="round">
                  <line x1="60" y1="36" x2="60" y2="20" />
                  <line x1="39" y1="42" x2="28" y2="30" />
                  <line x1="81" y1="42" x2="92" y2="30" />
                  <line x1="36" y1="60" x2="20" y2="60" />
                  <line x1="84" y1="60" x2="100" y2="60" />
                </g>
              )}

              {/* Minimal crosshair ticks */}
              <line x1="60" y1="49" x2="60" y2="54" stroke="#f4ede1" strokeWidth="1.4" />
              <line x1="60" y1="66" x2="60" y2="71" stroke="#f4ede1" strokeWidth="1.4" />
              <line x1="49" y1="60" x2="54" y2="60" stroke="#f4ede1" strokeWidth="1.4" />
              <line x1="66" y1="60" x2="71" y2="60" stroke="#f4ede1" strokeWidth="1.4" />
              <circle
                cx="60"
                cy="60"
                r="1.6"
                fill={hud.isParrying ? '#39E879' : hud.isAttacking ? '#f0c878' : '#f4ede1'}
              />

              {/* Dynamic Dhal shield icon under reticle (glows antique gold on block, emerald on parry) */}
              <path
                d="M60 76 L70 80 L70 89 C70 95 65.5 100 60 103 C54.5 100 50 95 50 89 L50 80 Z"
                fill={
                  hud.isParrying
                    ? 'rgba(57,232,121,0.38)'
                    : hud.isBlocking
                    ? 'rgba(226,180,93,0.42)'
                    : 'rgba(20,16,13,0.32)'
                }
                stroke={
                  hud.isParrying
                    ? '#39E879'
                    : hud.isBlocking
                    ? '#f2c87e'
                    : 'rgba(244,237,225,0.72)'
                }
                strokeWidth={hud.isBlocking || hud.isParrying ? '2.2' : '1.4'}
              />
            </svg>
            {hud.isCrouching && (
              <span className="font-mono-num -mt-1 rounded bg-[#14100d]/85 px-1.5 py-0.5 text-[9px] font-bold tracking-widest text-[#00C8D7]">
                STEALTH
              </span>
            )}
          </div>
        );
      })()}

      {/* BOTTOM-LEFT: Compact Framed Minimap + Squad Readout (desktop/tablet) */}
      {!isMobileUi && (
        <div className="absolute bottom-4 left-4 flex flex-col gap-1.5">
          <div className="overflow-hidden rounded border border-[#c89b3c]/55 bg-[#14100d]/82 p-1 shadow-lg">
            <svg
              viewBox="0 0 104 104"
              className="h-[104px] w-[104px] bg-[#1e1a16]"
              aria-label="Fort minimap"
            >
              <rect x="8" y="8" width="88" height="88" fill="#2c2620" />
              <rect x="28" y="76" width="48" height="16" fill="#3f3428" stroke="#c89b3c" strokeWidth="0.6" />
              {FORT_COLLIDERS.map((o) => {
                const p1 = mapCoord(o.minX, o.maxZ);
                const p2 = mapCoord(o.maxX, o.minZ);
                return (
                  <rect
                    key={o.id}
                    x={p1.sx}
                    y={p1.sy}
                    width={Math.max(1.5, p2.sx - p1.sx)}
                    height={Math.max(1.5, p2.sy - p1.sy)}
                    fill="#6c6258"
                  />
                );
              })}
              {hud.minimapActors.map((a, idx) => {
                const p = mapCoord(a.x, a.z);
                if (a.kind === 'shivaji') {
                  return (
                    <circle key={`sh_${idx}`} cx={p.sx} cy={p.sy} r="3.2" fill="#ef9a47" stroke="#f4ede1" strokeWidth="0.8" />
                  );
                }
                if (a.kind === 'enemy') {
                  return (
                    <circle key={`en_${idx}`} cx={p.sx} cy={p.sy} r="2.6" fill="#d94230" />
                  );
                }
                const deg = ((a.yaw || 0) * 180) / Math.PI;
                return (
                  <g key={`pl_${idx}`} transform={`translate(${p.sx},${p.sy}) rotate(${deg})`}>
                    <polygon points="0,-4.4 3.2,3.4 0,1.7 -3.2,3.4" fill="#f4ede1" />
                  </g>
                );
              })}
              <text x="52" y="8" textAnchor="middle" fontSize="6" fill="#e2b45d" fontWeight="700">
                N
              </text>
            </svg>
          </div>
          <div className="font-mono-num text-[10px] font-semibold tracking-wider text-[#f4ede1]/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            SHIVNERI · {t.hud.wave} {hud.wave}/2 · {hud.enemiesRemaining} HOSTILES
          </div>
        </div>
      )}

      {/* BOTTOM-RIGHT: Translucent Circular Live-Bound Combat Action Badges (No fake actions!) */}
      {!isMobileUi && (
        <div className="absolute bottom-4 right-4 flex items-end gap-3">
          {/* LMB — Talwar Strike */}
          <div className="flex flex-col items-center gap-1">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition-colors ${
                hud.isAttacking
                  ? 'border-[#f2c87e] bg-[#df631b]/55 text-[#f4ede1]'
                  : 'border-[#c89b3c]/70 bg-[#14100d]/78 text-[#f4ede1]'
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.5 17.5L3 6V3h3l11.5 11.5" />
                <path d="M13 19l6-6" />
                <path d="M16 16l4 4" />
                <path d="M19 21l2-2" />
              </svg>
            </div>
            <span className="font-mono-num rounded bg-[#14100d]/85 px-1.5 py-0.5 text-[9px] font-bold text-[#e2b45d]">
              {attackLabel}
            </span>
            <span className="text-[10px] font-medium text-[#f4ede1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {t.hud.talwarLabel}
            </span>
          </div>

          {/* RMB — Dhal Shield Block / Parry */}
          <div className="flex flex-col items-center gap-1">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition-colors ${
                hud.isBlocking
                  ? 'border-[#f2c87e] bg-[#c89b3c]/55 text-[#f4ede1]'
                  : 'border-[#c89b3c]/70 bg-[#14100d]/78 text-[#f4ede1]'
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
                <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" />
                <circle cx="12" cy="11.5" r="1.5" fill="currentColor" />
              </svg>
            </div>
            <span className="font-mono-num rounded bg-[#14100d]/85 px-1.5 py-0.5 text-[9px] font-bold text-[#e2b45d]">
              {blockLabel}
            </span>
            <span className="text-[10px] font-medium text-[#f4ede1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {t.hud.dhalLabel}
            </span>
          </div>

          {/* Q — Dodge Roll */}
          <div className="flex flex-col items-center gap-1">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition-colors ${
                hud.isDodging
                  ? 'border-[#f2c87e] bg-[#39E879]/35 text-[#f4ede1]'
                  : 'border-[#c89b3c]/70 bg-[#14100d]/78 text-[#f4ede1]'
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M13 4a2 2 0 110 4 2 2 0 010-4z" />
                <path d="M6 17l4-4 3 2 5-5" />
                <path d="M4 12h4" />
                <path d="M3 16h2" />
              </svg>
            </div>
            <span className="font-mono-num rounded bg-[#14100d]/85 px-1.5 py-0.5 text-[9px] font-bold text-[#e2b45d]">
              {dodgeLabel}
            </span>
            <span className="text-[10px] font-medium text-[#f4ede1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {t.hud.dodgeLabel}
            </span>
          </div>

          {/* E — Interact (only shown when standing beside Chhatrapati Shivaji Maharaj AI) */}
          {hud.interactPrompt && (
            <div className="flex flex-col items-center gap-1">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#f2c87e] bg-[#df631b]/45 text-[#f4ede1]">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                </svg>
              </div>
              <span className="font-mono-num rounded bg-[#14100d]/85 px-1.5 py-0.5 text-[9px] font-bold text-[#e2b45d]">
                {interactLabel}
              </span>
              <span className="text-[10px] font-medium text-[#f4ede1] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                Report
              </span>
            </div>
          )}
        </div>
      )}

      {/* Center Interact Prompt near Chhatrapati Shivaji Maharaj AI */}
      {hud.interactPrompt && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 rounded border border-[#c89b3c]/70 bg-[#14100d]/88 px-4 py-1.5 text-xs font-semibold tracking-wide text-[#f4ede1]">
          {t.hud.interactHint}
        </div>
      )}

      {/* Mobile Subtitle Strip (top-center compact banner) */}
      {isMobileUi && hud.subtitleKey && hud.subtitleSpeaker && (
        <div
          className="fixed top-[118px] left-1/2 w-[min(92vw,420px)] -translate-x-1/2 border-l-2 border-[#e2b45d] bg-[#16110d]/86 px-3 py-2 text-left"
          aria-live="polite"
        >
          <div className="font-display text-[10px] font-bold tracking-wider text-[#f0c878]">
            {t.speakerNames[hud.subtitleSpeaker]}
          </div>
          <p className="font-deva mt-0.5 text-xs leading-snug text-[#f4ede1]">
            {t.subtitles[hud.subtitleKey] ?? ''}
          </p>
        </div>
      )}

      {/* Subtle Pointer-Lock / Mouse-Look Hint on Desktop when unlocked and no active subtitle */}
      {!isMobileUi && !hud.pointerLocked && !hud.interactPrompt && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 rounded bg-[#14100d]/65 px-2.5 py-1 text-[10px] font-medium tracking-wide text-[#f4ede1]/80">
          Drag Mouse to Aim Angle · {attackLabel} Talwar · {blockLabel} Dhal / Parry · C Crouch
        </div>
      )}
    </div>
  );
}

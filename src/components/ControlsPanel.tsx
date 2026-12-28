import { useEffect, useMemo, useState } from 'react';
import {
  CONTROL_ACTION_LIST,
  DEFAULT_CONTROL_BINDINGS,
  READ_ONLY_CAMERA_CONTROLS,
  detectBindingConflicts,
  formatInputCodeLabel,
  mouseEventButtonToCode,
  type ControlActionId,
  type ControlBindings,
  type ControlCategory,
} from '../game/controls';

interface ControlsPanelProps {
  bindings: ControlBindings;
  onChangeBindings: (next: ControlBindings) => void;
  onRemappingChange?: (active: boolean) => void;
}

const CATEGORY_ORDER: Array<{ id: ControlCategory; title: string }> = [
  { id: 'movement', title: 'Movement Controls' },
  { id: 'combat', title: 'Combat Controls' },
  { id: 'defence', title: 'Defence Controls' },
  { id: 'interaction', title: 'Interaction Controls' },
  { id: 'menu', title: 'Menu & Utility Controls' },
];

export function ControlsPanel({
  bindings,
  onChangeBindings,
  onRemappingChange,
}: ControlsPanelProps) {
  const [listeningAction, setListeningAction] = useState<ControlActionId | null>(null);

  const conflicts = useMemo(() => detectBindingConflicts(bindings), [bindings]);
  const hasConflicts = Object.keys(conflicts).length > 0;

  useEffect(() => {
    onRemappingChange?.(listeningAction !== null);
    return () => onRemappingChange?.(false);
  }, [listeningAction, onRemappingChange]);

  // Listen for next key or mouse button while remapping an action
  useEffect(() => {
    if (!listeningAction) return;

    const assign = (code: string) => {
      onChangeBindings({ ...bindings, [listeningAction]: code });
      setListeningAction(null);
    };

    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape' && listeningAction !== 'pause') {
        setListeningAction(null);
        return;
      }
      assign(e.code);
    };

    const onMouse = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.dataset?.remapCancel === 'true') return;
      const code = mouseEventButtonToCode(e.button);
      if (!code) return;
      e.preventDefault();
      e.stopPropagation();
      assign(code);
    };

    const onContext = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    window.addEventListener('contextmenu', onContext, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onMouse, true);
      window.removeEventListener('contextmenu', onContext, true);
    };
  }, [listeningAction, bindings, onChangeBindings]);

  // Dynamic labels for the physical SVG mouse diagram
  const findActionForMouse = (mouseCode: 'MouseLeft' | 'MouseRight' | 'MouseMiddle') => {
    const found = CONTROL_ACTION_LIST.find((m) => bindings[m.id] === mouseCode);
    return found ? found.name : 'Unassigned';
  };

  const lmbAction = findActionForMouse('MouseLeft');
  const rmbAction = findActionForMouse('MouseRight');
  const mmbAction = findActionForMouse('MouseMiddle');

  const isCodeConflicting = (code: string) => Boolean(conflicts[code]);

  return (
    <div className="space-y-5 text-sm">
      {/* Top interactive status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#39E879]/25 bg-[#0f1311] px-3.5 py-2.5 text-xs text-[#d6e0db]">
        <span>
          {listeningAction
            ? 'Press any Keyboard key or Mouse button (LMB / RMB / MMB) to bind…'
            : 'Click any keycap to remap it live. Changes persist automatically.'}
        </span>
        <div className="flex items-center gap-2">
          {listeningAction && (
            <button
              type="button"
              data-remap-cancel="true"
              onClick={() => setListeningAction(null)}
              className="rounded border border-white/25 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/10"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setListeningAction(null);
              onChangeBindings({ ...DEFAULT_CONTROL_BINDINGS });
            }}
            className="rounded border border-[#00C8D7]/45 bg-[#00C8D7]/10 px-2.5 py-1 text-[11px] font-semibold text-[#00C8D7] hover:bg-[#00C8D7]/20"
          >
            Restore Defaults
          </button>
        </div>
      </div>

      {hasConflicts && (
        <div
          role="alert"
          className="rounded border border-amber-400/50 bg-amber-950/50 px-3.5 py-2 text-xs text-amber-200"
        >
          <strong>Binding Conflict:</strong>{' '}
          {Object.entries(conflicts)
            .map(
              ([code, ids]) =>
                `${formatInputCodeLabel(code)} is shared by ${ids
                  .map((id) => CONTROL_ACTION_LIST.find((m) => m.id === id)?.name ?? id)
                  .join(' & ')}`
            )
            .join(' · ')}
        </div>
      )}

      {/* Visual Mouse Diagram + Camera Controls */}
      <div className="grid grid-cols-1 gap-4 rounded border border-white/12 bg-[#101212] p-4 sm:grid-cols-12 sm:items-center">
        <div className="flex justify-center sm:col-span-4">
          <svg
            viewBox="0 0 180 200"
            className="h-44 w-auto select-none"
            role="img"
            aria-label="Physical mouse button diagram showing Left Button, Right Button, and Middle Scroll Wheel assignments"
          >
            {/* Mouse cable */}
            <path d="M90 6 Q90 22 90 28" stroke="#6c7b74" strokeWidth="3" fill="none" />
            {/* Main body */}
            <rect
              x="44"
              y="28"
              width="92"
              height="152"
              rx="46"
              fill="#151918"
              stroke="#39E879"
              strokeOpacity="0.45"
              strokeWidth="2"
            />
            {/* Left Mouse Button (LMB) */}
            <path
              d="M46 74 Q46 32 88 30 L88 86 L46 86 Z"
              fill={lmbAction !== 'Unassigned' ? 'rgba(57,232,121,0.32)' : '#1e2422'}
              stroke="#39E879"
              strokeWidth="1.5"
            />
            {/* Right Mouse Button (RMB) */}
            <path
              d="M92 30 Q134 32 134 74 L134 86 L92 86 Z"
              fill={rmbAction !== 'Unassigned' ? 'rgba(0,200,215,0.32)' : '#1e2422'}
              stroke="#00C8D7"
              strokeWidth="1.5"
            />
            {/* Scroll Wheel / MMB */}
            <rect
              x="83"
              y="46"
              width="14"
              height="30"
              rx="7"
              fill={mmbAction !== 'Unassigned' ? '#f59e0b' : '#35403b'}
              stroke="#f4f7f5"
              strokeWidth="1.2"
            />
            {/* Labels on mouse */}
            <text x="67" y="69" textAnchor="middle" fontSize="11" fontWeight="700" fill="#f4f7f5">
              LMB
            </text>
            <text x="113" y="69" textAnchor="middle" fontSize="11" fontWeight="700" fill="#f4f7f5">
              RMB
            </text>
            <text x="90" y="132" textAnchor="middle" fontSize="10" fill="#98a8a0">
              MOVE
            </text>
            <text x="90" y="146" textAnchor="middle" fontSize="9" fill="#6d7c75">
              Orbit Camera
            </text>
          </svg>
        </div>

        <div className="space-y-3 sm:col-span-8">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#00C8D7]">
            Mouse & Camera Controls
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded border border-[#39E879]/35 bg-[#0A0A0A] p-2.5 text-xs">
              <div className="font-bold text-[#39E879]">Left Mouse Button (LMB)</div>
              <div className="mt-0.5 font-medium text-white">{lmbAction}</div>
              <div className="text-[11px] text-[#98a8a0]">Click to strike · Hold + drag to orbit</div>
            </div>
            <div className="rounded border border-[#00C8D7]/35 bg-[#0A0A0A] p-2.5 text-xs">
              <div className="font-bold text-[#00C8D7]">Right Mouse Button (RMB)</div>
              <div className="mt-0.5 font-medium text-white">{rmbAction}</div>
              <div className="text-[11px] text-[#98a8a0]">Context menu disabled during play</div>
            </div>
            {READ_ONLY_CAMERA_CONTROLS.map((cam) => (
              <div
                key={cam.id}
                className="rounded border border-white/12 bg-[#0A0A0A] p-2.5 text-xs"
              >
                <div className="font-bold text-[#f4f7f5]">{cam.name}</div>
                <div className="font-mono-num text-[11px] text-[#c89b3c]">{cam.inputLabel}</div>
                <div className="mt-0.5 text-[11px] text-[#98a8a0]">{cam.description}</div>
              </div>
            ))}
          </div>
          {mmbAction !== 'Unassigned' && (
            <p className="text-[11px] text-amber-300">
              Middle Mouse Button (MMB) currently bound to: <strong>{mmbAction}</strong>
            </p>
          )}
        </div>
      </div>

      {/* Tactile Keyboard Keycap Categories */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {CATEGORY_ORDER.map(({ id, title }) => {
          const actions = CONTROL_ACTION_LIST.filter((a) => a.category === id);
          return (
            <section
              key={id}
              className="rounded border border-white/12 bg-[#101212] p-3.5"
              aria-label={title}
            >
              <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#39E879]">
                {title}
              </h3>
              <div className="space-y-2">
                {actions.map((action) => {
                  const boundCode = bindings[action.id];
                  const isListening = listeningAction === action.id;
                  const conflict = isCodeConflicting(boundCode);

                  return (
                    <div
                      key={action.id}
                      className={`flex items-center justify-between gap-3 rounded border px-2.5 py-2 ${
                        conflict
                          ? 'border-amber-400/60 bg-amber-950/25'
                          : 'border-white/10 bg-[#0A0A0A]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white">{action.name}</span>
                          <span className="rounded bg-[#39E879]/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#39E879]">
                            Active
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-[#98a8a0]">
                          {action.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setListeningAction(isListening ? null : action.id)
                          }
                          aria-label={`Remap ${action.name}, currently ${formatInputCodeLabel(boundCode)}`}
                          className={`font-mono-num min-w-[66px] rounded border-b-2 px-2.5 py-1 text-center text-xs font-bold transition-colors ${
                            isListening
                              ? 'border-[#39E879] bg-[#39E879] text-[#0A0A0A]'
                              : conflict
                                ? 'border-amber-400 bg-amber-900/60 text-amber-100'
                                : 'border-[#3a4540] bg-[#1a201d] text-[#f4f7f5] hover:border-[#39E879]'
                          }`}
                        >
                          {isListening ? 'Press…' : formatInputCodeLabel(boundCode)}
                        </button>
                        {action.secondaryAlt && (
                          <span className="font-mono-num text-[9px] text-[#7c8a83]">
                            Alt: {formatInputCodeLabel(action.secondaryAlt)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

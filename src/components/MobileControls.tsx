import { useRef, useState } from 'react';
import { resolveSwingDirectionFromDelta } from '../game/directionalCombat';
import type { InputManager } from '../game/input';
import type { LocalizedStrings } from '../i18n/strings';

interface MobileControlsProps {
  input: InputManager | null;
  t: LocalizedStrings;
  showInteract: boolean;
}

export function MobileControls({ input, t, showInteract }: MobileControlsProps) {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const joyOrigin = useRef<{ id: number; cx: number; cy: number } | null>(null);
  const camTouch = useRef<{ id: number; x: number; y: number } | null>(null);
  const swipeOrigin = useRef<{ id: number; x: number; y: number; fired: boolean } | null>(null);

  const MAX_RADIUS = 38;

  return (
    <div className="pointer-events-none fixed inset-0 z-20" aria-label="Touch controls">
      {/* Right-half camera look drag zone */}
      <div
        className="pointer-events-auto absolute top-20 right-0 bottom-36 left-1/2"
        onTouchStart={(e) => {
          const touch = e.changedTouches[0];
          if (!touch || camTouch.current) return;
          camTouch.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
        }}
        onTouchMove={(e) => {
          if (!camTouch.current || !input) return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const touch = e.changedTouches[i];
            if (touch.identifier === camTouch.current.id) {
              const dx = touch.clientX - camTouch.current.x;
              const dy = touch.clientY - camTouch.current.y;
              camTouch.current.x = touch.clientX;
              camTouch.current.y = touch.clientY;
              input.addTouchCameraDelta(dx, dy);
              break;
            }
          }
        }}
        onTouchEnd={() => {
          camTouch.current = null;
        }}
        onTouchCancel={() => {
          camTouch.current = null;
        }}
      />

      {/* Bottom-left virtual joystick */}
      <div
        className="pointer-events-auto absolute bottom-6 left-5 flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#c89b3c]/50 bg-[#161311]/70 touch-none"
        role="application"
        aria-label="Movement joystick"
        onTouchStart={(e) => {
          const touch = e.changedTouches[0];
          if (!touch) return;
          const rect = e.currentTarget.getBoundingClientRect();
          joyOrigin.current = {
            id: touch.identifier,
            cx: rect.left + rect.width * 0.5,
            cy: rect.top + rect.height * 0.5,
          };
        }}
        onTouchMove={(e) => {
          if (!joyOrigin.current || !input) return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const touch = e.changedTouches[i];
            if (touch.identifier === joyOrigin.current.id) {
              const rawX = touch.clientX - joyOrigin.current.cx;
              const rawY = touch.clientY - joyOrigin.current.cy;
              const dist = Math.hypot(rawX, rawY);
              const clamped = Math.min(dist, MAX_RADIUS);
              const angle = Math.atan2(rawY, rawX);
              const ox = Math.cos(angle) * clamped;
              const oy = Math.sin(angle) * clamped;
              setKnobOffset({ x: ox, y: oy });
              input.setTouchMove(ox / MAX_RADIUS, -oy / MAX_RADIUS);
              break;
            }
          }
        }}
        onTouchEnd={() => {
          joyOrigin.current = null;
          setKnobOffset({ x: 0, y: 0 });
          input?.setTouchMove(0, 0);
        }}
        onTouchCancel={() => {
          joyOrigin.current = null;
          setKnobOffset({ x: 0, y: 0 });
          input?.setTouchMove(0, 0);
        }}
      >
        <div
          className="h-12 w-12 rounded-full border border-[#f0c878]/70 bg-[#c95012]/85 shadow-md"
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
        />
      </div>

      {/* Bottom-right combat action cluster */}
      <div className="pointer-events-auto absolute right-5 bottom-6 grid grid-cols-2 gap-3 touch-none">
        {showInteract && (
          <button
            type="button"
            onTouchStart={() => input?.triggerTouchInteract()}
            onClick={() => input?.triggerTouchInteract()}
            className="col-span-2 flex h-11 items-center justify-center rounded border border-[#ef9a47] bg-[#1a1512]/90 px-4 text-xs font-bold text-[#f4ede1]"
          >
            {t.hud.interactHint}
          </button>
        )}

        <button
          type="button"
          aria-label={t.hud.dhalLabel}
          onTouchStart={() => input?.setTouchBlock(true)}
          onTouchEnd={() => input?.setTouchBlock(false)}
          onTouchCancel={() => input?.setTouchBlock(false)}
          onMouseDown={() => input?.setTouchBlock(true)}
          onMouseUp={() => input?.setTouchBlock(false)}
          className="flex h-14 w-14 items-center justify-center rounded-full border border-[#c89b3c]/70 bg-[#1a1512]/85 text-[11px] font-bold text-[#f4ede1] active:bg-[#3a3026]"
        >
          {t.hud.dhalLabel.split(' ')[0]}
        </button>

        <button
          type="button"
          aria-label="Jump"
          onTouchStart={() => input?.triggerTouchJump()}
          onClick={() => input?.triggerTouchJump()}
          className="flex h-14 w-14 items-center justify-center rounded-full border border-[#c89b3c]/70 bg-[#1a1512]/85 text-[11px] font-bold text-[#f4ede1] active:bg-[#3a3026]"
        >
          Jump
        </button>

        <button
          type="button"
          aria-label={t.hud.dodgeLabel}
          onTouchStart={() => input?.triggerTouchDodge()}
          onClick={() => input?.triggerTouchDodge()}
          className="flex h-14 w-14 items-center justify-center rounded-full border border-[#c89b3c]/70 bg-[#1a1512]/85 text-[11px] font-bold text-[#f4ede1] active:bg-[#3a3026]"
        >
          {t.hud.dodgeLabel}
        </button>

        <button
          type="button"
          aria-label={`${t.hud.talwarLabel} (tap or swipe angle)`}
          onTouchStart={(e) => {
            const touch = e.changedTouches[0];
            if (!touch) return;
            swipeOrigin.current = {
              id: touch.identifier,
              x: touch.clientX,
              y: touch.clientY,
              fired: false,
            };
          }}
          onTouchMove={(e) => {
            if (!swipeOrigin.current || swipeOrigin.current.fired || !input) return;
            for (let i = 0; i < e.changedTouches.length; i++) {
              const touch = e.changedTouches[i];
              if (touch.identifier === swipeOrigin.current.id) {
                const dx = touch.clientX - swipeOrigin.current.x;
                const dy = touch.clientY - swipeOrigin.current.y;
                if (Math.hypot(dx, dy) >= 18) {
                  swipeOrigin.current.fired = true;
                  const dir = resolveSwingDirectionFromDelta(dx, dy, 'right', 14);
                  input.triggerTouchDirectionalAttack(dir);
                }
                break;
              }
            }
          }}
          onTouchEnd={() => {
            if (swipeOrigin.current && !swipeOrigin.current.fired) {
              input?.triggerTouchAttack();
            }
            swipeOrigin.current = null;
          }}
          onTouchCancel={() => {
            swipeOrigin.current = null;
          }}
          onClick={() => input?.triggerTouchAttack()}
          className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-[#f0a55a] bg-[#c95012]/92 text-[11px] font-bold leading-tight text-white shadow-lg active:bg-[#e0621b]"
        >
          <span>{t.hud.talwarLabel}</span>
          <span className="text-[8px] font-medium opacity-80">SWIPE</span>
        </button>
      </div>
    </div>
  );
}

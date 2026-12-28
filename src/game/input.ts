import {
  DEFAULT_CONTROL_BINDINGS,
  isEditableEventTarget,
  loadControlBindings,
  mouseEventButtonToCode,
  type ControlActionId,
  type ControlBindings,
  type InputCode,
} from './controls';
import {
  resolveSwingDirectionFromDelta,
  type SwingDirection,
} from './directionalCombat';
import { JUMP_BUFFER_SEC } from './rules';

export interface InputSnapshot {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  crouchHeld: boolean;
  blockHeld: boolean;
  jumpBuffered: boolean;
  jumpHeld: boolean;
  attackBuffered: boolean;
  armedSwingDir: SwingDirection;
  swipeAttackDir: SwingDirection | null;
  dodgeBuffered: boolean;
  interactPressed: boolean;
  cameraDeltaYaw: number;
  cameraDeltaPitch: number;
  cameraZoomDelta: number;
}

export interface InputCallbacks {
  onPauseToggle: () => void;
  onMuteToggle: () => void;
  onRestart: () => void;
  onTitleStart: () => void;
  onFirstGesture: () => void;
}

/**
 * Unified keyboard, mouse, and mobile touch input manager.
 * Reads all mappings live from `ControlBindings` (single source of truth).
 * - Tracks held states separately from edge-triggered buffers.
 * - Ignores hotkeys while typing in inputs, textareas, selects, or menus.
 * - Clears all held inputs cleanly on window blur / visibilitychange.
 */
export class InputManager {
  private heldCodes = new Set<InputCode>();
  private lastMouseX: number | null = null;
  private lastMouseY: number | null = null;
  private camDeltaYaw = 0;
  private camDeltaPitch = 0;
  private camZoomDelta = 0;
  private bindings: ControlBindings;
  private remappingSuspended = false;
  private gameplayActive = false;

  // Touch inputs driven by React MobileControls
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchBlockHeld = false;
  private touchSprint = false;

  // Edge buffers (countdown timers)
  private jumpBufferTimer = 0;
  private attackBufferTimer = 0;
  private dodgeBufferTimer = 0;
  private interactQueued = false;
  private armedSwingDir: SwingDirection = 'right';
  private swipeAttackDir: SwingDirection | null = null;

  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: InputCallbacks,
    initialBindings?: ControlBindings
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bindings = initialBindings ? { ...initialBindings } : loadControlBindings();
    this.bind();
  }

  public getBindings(): ControlBindings {
    return { ...this.bindings };
  }

  public setBindings(next: ControlBindings): void {
    this.bindings = { ...DEFAULT_CONTROL_BINDINGS, ...next };
    this.clearAll();
  }

  /** Pause input triggers temporarily while the user is rebinding a key in the Controls menu */
  public setRemappingSuspended(suspended: boolean): void {
    this.remappingSuspended = suspended;
    if (suspended) this.clearAll();
  }

  /** Enable/disable free mouse-look camera movement (active only during gameplay) */
  public setGameplayActive(active: boolean): void {
    this.gameplayActive = active;
    if (!active) {
      this.lastMouseX = null;
      this.lastMouseY = null;
      if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
        try {
          document.exitPointerLock?.();
        } catch {
          // Ignore exit errors in restricted iframes
        }
      }
    }
  }

  public isPointerLocked(): boolean {
    return typeof document !== 'undefined' && document.pointerLockElement === this.canvas;
  }

  private matchesAction(code: InputCode, actionId: ControlActionId, includeAlt = true): boolean {
    if (this.bindings[actionId] === code) return true;
    if (!includeAlt) return false;
    if (actionId === 'moveForward' && code === 'ArrowUp') return this.bindings.moveForward === 'KeyW';
    if (actionId === 'moveBackward' && code === 'ArrowDown') return this.bindings.moveBackward === 'KeyS';
    if (actionId === 'moveLeft' && code === 'ArrowLeft') return this.bindings.moveLeft === 'KeyA';
    if (actionId === 'moveRight' && code === 'ArrowRight') return this.bindings.moveRight === 'KeyD';
    if (actionId === 'sprint' && code === 'ShiftRight') return this.bindings.sprint === 'ShiftLeft';
    if (actionId === 'attack' && code === 'KeyJ') return this.bindings.attack === 'MouseLeft';
    if (actionId === 'block' && code === 'KeyK') return this.bindings.block === 'MouseRight';
    if (actionId === 'pause' && code === 'KeyP') return this.bindings.pause === 'Escape';
    return false;
  }

  private isActionHeld(actionId: ControlActionId): boolean {
    for (const code of this.heldCodes) {
      if (this.matchesAction(code, actionId, true)) return true;
    }
    return false;
  }

  private triggerPressAction(code: InputCode, isCanvasTarget: boolean): void {
    if (this.matchesAction(code, 'pause', true)) {
      this.callbacks.onPauseToggle();
      return;
    }
    if (this.matchesAction(code, 'mute', true)) {
      this.callbacks.onMuteToggle();
      return;
    }
    if (this.matchesAction(code, 'restart', true)) {
      this.callbacks.onRestart();
      return;
    }
    if (code === 'Enter' || code === 'Space') {
      this.callbacks.onTitleStart();
    }
    if (this.matchesAction(code, 'jump', true)) {
      this.jumpBufferTimer = JUMP_BUFFER_SEC;
    }
    if (this.matchesAction(code, 'attack', true)) {
      if (code !== 'MouseLeft' || isCanvasTarget) {
        this.attackBufferTimer = 0.14;
      }
    }
    if (this.matchesAction(code, 'dodge', true)) {
      this.dodgeBufferTimer = 0.14;
    }
    if (this.matchesAction(code, 'interact', true)) {
      this.interactQueued = true;
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.remappingSuspended || isEditableEventTarget(e.target)) return;
    this.callbacks.onFirstGesture();
    const code = e.code;

    // Prevent scrolling on Space / arrow keys during active play
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      this.matchesAction(code, 'jump', false)
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;
    this.heldCodes.add(code);
    this.triggerPressAction(code, false);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldCodes.delete(e.code);
  };

  private onPointerOrMouseDown = (e: PointerEvent | MouseEvent) => {
    if ('pointerType' in e && e.pointerType === 'touch') return;
    if (this.remappingSuspended || isEditableEventTarget(e.target)) return;
    this.callbacks.onFirstGesture();

    const code = mouseEventButtonToCode(e.button);
    if (!code) return;

    const isCanvas = e.target === this.canvas;
    if (isCanvas) {
      if (e.button === 0 || e.button === 2) {
        e.preventDefault();
      }
      // Request Pointer Lock on left-click during active play for seamless 360 mouse-look
      if (
        e.button === 0 &&
        this.gameplayActive &&
        document.pointerLockElement !== this.canvas &&
        typeof this.canvas.requestPointerLock === 'function'
      ) {
        try {
          const res = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
          if (res && typeof res.catch === 'function') res.catch(() => {});
        } catch {
          // Fallback hover mouse-look stays active automatically
        }
      }
      this.heldCodes.add(code);
      this.triggerPressAction(code, true);
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.remappingSuspended || !this.gameplayActive) {
      this.lastMouseX = null;
      this.lastMouseY = null;
      return;
    }

    if (document.pointerLockElement === this.canvas) {
      const mx = Math.max(-80, Math.min(80, e.movementX));
      const my = Math.max(-60, Math.min(60, e.movementY));
      this.armedSwingDir = resolveSwingDirectionFromDelta(mx, my, this.armedSwingDir);
      this.camDeltaYaw += mx * 0.0044;
      this.camDeltaPitch += my * 0.0034;
      this.lastMouseX = null;
      this.lastMouseY = null;
      return;
    }

    // Free hover mouse-look fallback (works smoothly even inside iframes without pointer lock)
    if (this.lastMouseX === null || this.lastMouseY === null) {
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      return;
    }
    const dx = Math.max(-80, Math.min(80, e.clientX - this.lastMouseX));
    const dy = Math.max(-60, Math.min(60, e.clientY - this.lastMouseY));
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    this.armedSwingDir = resolveSwingDirectionFromDelta(dx, dy, this.armedSwingDir);
    this.camDeltaYaw += dx * 0.0052;
    this.camDeltaPitch += dy * 0.0036;
  };

  private onPointerOrMouseUp = (e: PointerEvent | MouseEvent) => {
    if ('pointerType' in e && e.pointerType === 'touch') return;
    const code = mouseEventButtonToCode(e.button);
    if (code) this.heldCodes.delete(code);
  };

  private onPointerCancel = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    this.heldCodes.delete('MouseLeft');
    this.heldCodes.delete('MouseRight');
    this.heldCodes.delete('MouseMiddle');
  };

  private onWheel = (e: WheelEvent) => {
    if (this.remappingSuspended) return;
    this.camZoomDelta += Math.sign(e.deltaY) * 0.55;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (e.target === this.canvas) {
      e.preventDefault();
    }
  };

  private onBlur = () => {
    this.clearAll();
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.clearAll();
    }
  };

  private onMouseLeave = () => {
    this.lastMouseX = null;
    this.lastMouseY = null;
  };

  private bind(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    // Use Pointer Events (capture) so Babylon.js / touch-action never swallow LMB/RMB clicks
    const supportsPointer = typeof (globalThis as { PointerEvent?: unknown }).PointerEvent !== 'undefined';
    if (supportsPointer) {
      this.canvas.addEventListener('pointerdown', this.onPointerOrMouseDown, true);
      window.addEventListener('pointerup', this.onPointerOrMouseUp, true);
      window.addEventListener('pointercancel', this.onPointerCancel, true);
    } else {
      this.canvas.addEventListener('mousedown', this.onPointerOrMouseDown, true);
      window.addEventListener('mouseup', this.onPointerOrMouseUp, true);
    }
    window.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mouseleave', this.onMouseLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
  }

  public clearAll(): void {
    this.heldCodes.clear();
    this.lastMouseX = null;
    this.lastMouseY = null;
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchBlockHeld = false;
    this.touchSprint = false;
    this.jumpBufferTimer = 0;
    this.attackBufferTimer = 0;
    this.dodgeBufferTimer = 0;
    this.interactQueued = false;
    this.swipeAttackDir = null;
    this.camDeltaYaw = 0;
    this.camDeltaPitch = 0;
  }

  // Mobile Touch API
  public setTouchMove(x: number, z: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveZ = Math.max(-1, Math.min(1, z));
    this.touchSprint = Math.hypot(this.touchMoveX, this.touchMoveZ) > 0.88;
  }

  public addTouchCameraDelta(dx: number, dy: number): void {
    this.armedSwingDir = resolveSwingDirectionFromDelta(dx, dy, this.armedSwingDir);
    this.camDeltaYaw += dx * 0.0082;
    this.camDeltaPitch += dy * 0.0062;
  }

  public triggerTouchAttack(): void {
    this.callbacks.onFirstGesture();
    this.swipeAttackDir = this.armedSwingDir;
    this.attackBufferTimer = 0.14;
  }

  public triggerTouchDirectionalAttack(dir: SwingDirection): void {
    this.callbacks.onFirstGesture();
    this.armedSwingDir = dir;
    this.swipeAttackDir = dir;
    this.attackBufferTimer = 0.16;
  }

  public setTouchBlock(held: boolean): void {
    this.callbacks.onFirstGesture();
    this.touchBlockHeld = held;
  }

  public triggerTouchJump(): void {
    this.callbacks.onFirstGesture();
    this.jumpBufferTimer = JUMP_BUFFER_SEC;
  }

  public triggerTouchDodge(): void {
    this.callbacks.onFirstGesture();
    this.dodgeBufferTimer = 0.14;
  }

  public triggerTouchInteract(): void {
    this.callbacks.onFirstGesture();
    this.interactQueued = true;
  }

  public sample(dt: number): InputSnapshot {
    let moveX = this.touchMoveX;
    let moveZ = this.touchMoveZ;

    if (this.isActionHeld('moveLeft')) moveX -= 1;
    if (this.isActionHeld('moveRight')) moveX += 1;
    if (this.isActionHeld('moveForward')) moveZ += 1;
    if (this.isActionHeld('moveBackward')) moveZ -= 1;

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const sprint = this.touchSprint || this.isActionHeld('sprint');
    const crouchHeld = this.heldCodes.has('KeyC') || this.heldCodes.has('ControlLeft');
    const blockHeld = this.touchBlockHeld || this.isActionHeld('block');
    const jumpHeld = this.isActionHeld('jump');

    const snapshot: InputSnapshot = {
      moveX,
      moveZ,
      sprint,
      crouchHeld,
      blockHeld,
      jumpBuffered: this.jumpBufferTimer > 0,
      jumpHeld,
      attackBuffered: this.attackBufferTimer > 0,
      armedSwingDir: this.armedSwingDir,
      swipeAttackDir: this.swipeAttackDir,
      dodgeBuffered: this.dodgeBufferTimer > 0,
      interactPressed: this.interactQueued,
      cameraDeltaYaw: this.camDeltaYaw,
      cameraDeltaPitch: this.camDeltaPitch,
      cameraZoomDelta: this.camZoomDelta,
    };

    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    this.attackBufferTimer = Math.max(0, this.attackBufferTimer - dt);
    this.dodgeBufferTimer = Math.max(0, this.dodgeBufferTimer - dt);
    this.interactQueued = false;
    this.camDeltaYaw = 0;
    this.camDeltaPitch = 0;
    this.camZoomDelta = 0;
    return snapshot;
  }

  public consumeJumpBuffer(): void {
    this.jumpBufferTimer = 0;
  }

  public consumeAttackBuffer(): void {
    this.attackBufferTimer = 0;
    this.swipeAttackDir = null;
  }

  public consumeDodgeBuffer(): void {
    this.dodgeBufferTimer = 0;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    const supportsPointer = typeof (globalThis as { PointerEvent?: unknown }).PointerEvent !== 'undefined';
    if (supportsPointer) {
      this.canvas.removeEventListener('pointerdown', this.onPointerOrMouseDown, true);
      window.removeEventListener('pointerup', this.onPointerOrMouseUp, true);
      window.removeEventListener('pointercancel', this.onPointerCancel, true);
    } else {
      this.canvas.removeEventListener('mousedown', this.onPointerOrMouseDown, true);
      window.removeEventListener('mouseup', this.onPointerOrMouseUp, true);
    }
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mouseleave', this.onMouseLeave);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
  }
}

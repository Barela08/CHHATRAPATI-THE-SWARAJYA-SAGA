/**
 * Single Source of Truth for ALL real Keyboard & Mouse gameplay controls.
 *
 * Strictly reflects mechanics that genuinely exist in `InputManager` and
 * `SwarajyaGameEngine` — zero dummy or unimplemented bindings.
 */

export type ControlCategory =
  | 'movement'
  | 'combat'
  | 'defence'
  | 'camera'
  | 'interaction'
  | 'menu';

export type ControlActionId =
  | 'moveForward'
  | 'moveBackward'
  | 'moveLeft'
  | 'moveRight'
  | 'sprint'
  | 'jump'
  | 'attack'
  | 'block'
  | 'dodge'
  | 'interact'
  | 'pause'
  | 'mute'
  | 'restart';

export type InputCode = string; // e.g. 'KeyW', 'Space', 'ShiftLeft', 'MouseLeft', 'MouseRight', 'MouseMiddle'

export type ControlBindings = Record<ControlActionId, InputCode>;

export interface ControlActionMeta {
  id: ControlActionId;
  category: ControlCategory;
  name: string;
  description: string;
  secondaryAlt?: InputCode; // Fixed ergonomic alt (e.g. Arrow keys / KeyP)
  enabled: boolean;
  triggerType: 'hold' | 'press';
  remappable: boolean;
}

export interface ReadOnlyCameraControl {
  id: 'cameraLook' | 'cameraZoom';
  category: 'camera';
  name: string;
  inputLabel: string;
  description: string;
  enabled: true;
}

export const DEFAULT_CONTROL_BINDINGS: ControlBindings = {
  moveForward: 'KeyW',
  moveBackward: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  sprint: 'ShiftLeft',
  jump: 'Space',
  attack: 'MouseLeft',
  block: 'MouseRight',
  dodge: 'KeyQ',
  interact: 'KeyE',
  pause: 'Escape',
  mute: 'KeyN',
  restart: 'KeyR',
};

export const CONTROL_ACTION_LIST: readonly ControlActionMeta[] = [
  {
    id: 'moveForward',
    category: 'movement',
    name: 'Move Forward',
    description: 'Walk or run forward toward the camera look direction.',
    secondaryAlt: 'ArrowUp',
    enabled: true,
    triggerType: 'hold',
    remappable: true,
  },
  {
    id: 'moveBackward',
    category: 'movement',
    name: 'Move Backward',
    description: 'Retreat or backpedal across the fort courtyard.',
    secondaryAlt: 'ArrowDown',
    enabled: true,
    triggerType: 'hold',
    remappable: true,
  },
  {
    id: 'moveLeft',
    category: 'movement',
    name: 'Move Left',
    description: 'Strafe left relative to the camera orientation.',
    secondaryAlt: 'ArrowLeft',
    enabled: true,
    triggerType: 'hold',
    remappable: true,
  },
  {
    id: 'moveRight',
    category: 'movement',
    name: 'Move Right',
    description: 'Strafe right relative to the camera orientation.',
    secondaryAlt: 'ArrowRight',
    enabled: true,
    triggerType: 'hold',
    remappable: true,
  },
  {
    id: 'sprint',
    category: 'movement',
    name: 'Sprint / Run',
    description: 'Hold while moving to dash faster (consumes stamina).',
    secondaryAlt: 'ShiftRight',
    enabled: true,
    triggerType: 'hold',
    remappable: true,
  },
  {
    id: 'jump',
    category: 'movement',
    name: 'Jump',
    description: 'Vault across courtyard stone plinths and low terrace steps.',
    enabled: true,
    triggerType: 'press',
    remappable: true,
  },
  {
    id: 'attack',
    category: 'combat',
    name: 'Primary Talwar Attack',
    description: 'Swing a 3-step Maratha sword combo against hostile guards.',
    secondaryAlt: 'KeyJ',
    enabled: true,
    triggerType: 'press',
    remappable: true,
  },
  {
    id: 'dodge',
    category: 'combat',
    name: 'Dodge Roll',
    description: 'Perform an evasive roll with brief invulnerability frames.',
    enabled: true,
    triggerType: 'press',
    remappable: true,
  },
  {
    id: 'block',
    category: 'defence',
    name: 'Dhal Shield Block / Parry',
    description: 'Hold to block incoming strikes; tap right before impact for a timed parry.',
    secondaryAlt: 'KeyK',
    enabled: true,
    triggerType: 'hold',
    remappable: true,
  },
  {
    id: 'interact',
    category: 'interaction',
    name: 'Report to Commander',
    description: 'Interact with Chhatrapati Shivaji Maharaj (AI NPC) on the Darbar terrace.',
    enabled: true,
    triggerType: 'press',
    remappable: true,
  },
  {
    id: 'pause',
    category: 'menu',
    name: 'Pause Menu',
    description: 'Open or close the pause dialog and access settings or controls.',
    secondaryAlt: 'KeyP',
    enabled: true,
    triggerType: 'press',
    remappable: true,
  },
  {
    id: 'mute',
    category: 'menu',
    name: 'Toggle Mute',
    description: 'Mute or restore procedural Web Audio ambience, horns, and SFX.',
    enabled: true,
    triggerType: 'press',
    remappable: true,
  },
  {
    id: 'restart',
    category: 'menu',
    name: 'Restart Courtyard',
    description: 'Reset waves, Mavla vitality, and score back to the opening position.',
    enabled: true,
    triggerType: 'press',
    remappable: true,
  },
];

export const READ_ONLY_CAMERA_CONTROLS: readonly ReadOnlyCameraControl[] = [
  {
    id: 'cameraLook',
    category: 'camera',
    name: 'Camera Look / Aim',
    inputLabel: 'Move Mouse (Click to Lock)',
    description: 'Move the mouse to aim your camera smoothly; click the battlefield to lock pointer.',
    enabled: true,
  },
  {
    id: 'cameraZoom',
    category: 'camera',
    name: 'Camera Zoom',
    inputLabel: 'Mouse Wheel',
    description: 'Scroll forward or backward to tighten or widen the tactical camera distance.',
    enabled: true,
  },
];

const BINDINGS_STORAGE_KEY = 'swarajya_control_bindings_v1';

export function isMouseBinding(code: InputCode): boolean {
  return code === 'MouseLeft' || code === 'MouseRight' || code === 'MouseMiddle';
}

export function mouseEventButtonToCode(button: number): InputCode | null {
  if (button === 0) return 'MouseLeft';
  if (button === 1) return 'MouseMiddle';
  if (button === 2) return 'MouseRight';
  return null;
}

export function formatInputCodeLabel(code: InputCode): string {
  if (code === 'MouseLeft') return 'LMB';
  if (code === 'MouseRight') return 'RMB';
  if (code === 'MouseMiddle') return 'MMB';
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft') return 'L-Shift';
  if (code === 'ShiftRight') return 'R-Shift';
  if (code === 'ControlLeft') return 'L-Ctrl';
  if (code === 'ControlRight') return 'R-Ctrl';
  if (code === 'AltLeft') return 'L-Alt';
  if (code === 'AltRight') return 'R-Alt';
  if (code === 'Escape') return 'Esc';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

/**
 * Guard preventing gameplay hotkeys from triggering while typing into inputs/forms.
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  const tag = (el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

/**
 * Detect duplicate bindings assigned to two different gameplay actions.
 * Returns a map from duplicated InputCode -> list of conflicting action IDs.
 */
export function detectBindingConflicts(bindings: ControlBindings): Record<string, ControlActionId[]> {
  const byCode = new Map<InputCode, ControlActionId[]>();
  for (const [actionId, code] of Object.entries(bindings) as Array<[ControlActionId, InputCode]>) {
    if (!code) continue;
    const list = byCode.get(code) ?? [];
    list.push(actionId);
    byCode.set(code, list);
  }
  const conflicts: Record<string, ControlActionId[]> = {};
  for (const [code, actions] of byCode.entries()) {
    if (actions.length > 1) conflicts[code] = actions;
  }
  return conflicts;
}

export function loadControlBindings(): ControlBindings {
  if (typeof window === 'undefined') return { ...DEFAULT_CONTROL_BINDINGS };
  try {
    const raw = window.localStorage.getItem(BINDINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONTROL_BINDINGS };
    const parsed = JSON.parse(raw) as Partial<ControlBindings>;
    const merged: ControlBindings = { ...DEFAULT_CONTROL_BINDINGS };
    for (const meta of CONTROL_ACTION_LIST) {
      const val = parsed[meta.id];
      if (typeof val === 'string' && val.trim().length > 0 && val.length <= 24) {
        merged[meta.id] = val.trim();
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_CONTROL_BINDINGS };
  }
}

export function saveControlBindings(bindings: ControlBindings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BINDINGS_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore privacy/quota storage failures
  }
}

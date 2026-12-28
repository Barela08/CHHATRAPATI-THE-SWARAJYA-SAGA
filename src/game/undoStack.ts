/**
 * Bounded Undo/Redo stack for tactical pre-mission planning:
 * Mavla role selection, Jasoosi disguise choice, formation placement, and target fort.
 * Zero side effects — deterministic immutable snapshots for reliable UI & tests.
 */

export interface UndoStackState<T> {
  past: T[];
  present: T;
  future: T[];
  maxHistory: number;
}

export function createUndoStack<T>(initial: T, maxHistory = 24): UndoStackState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    maxHistory: Math.max(1, maxHistory),
  };
}

export function pushUndoState<T>(stack: UndoStackState<T>, next: T): UndoStackState<T> {
  // Skip pushing identical serialized snapshots so Undo steps always change state
  if (JSON.stringify(stack.present) === JSON.stringify(next)) {
    return stack;
  }
  const past = [...stack.past, stack.present];
  if (past.length > stack.maxHistory) {
    past.shift();
  }
  return {
    ...stack,
    past,
    present: next,
    future: [],
  };
}

export function undoState<T>(stack: UndoStackState<T>): UndoStackState<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    ...stack,
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function redoState<T>(stack: UndoStackState<T>): UndoStackState<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  return {
    ...stack,
    past: [...stack.past, stack.present],
    present: next,
    future: stack.future.slice(1),
  };
}

export function canUndo<T>(stack: UndoStackState<T>): boolean {
  return stack.past.length > 0;
}

export function canRedo<T>(stack: UndoStackState<T>): boolean {
  return stack.future.length > 0;
}

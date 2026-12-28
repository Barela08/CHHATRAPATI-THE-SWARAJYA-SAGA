import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTROL_ACTION_LIST,
  DEFAULT_CONTROL_BINDINGS,
  READ_ONLY_CAMERA_CONTROLS,
  detectBindingConflicts,
  formatInputCodeLabel,
  isEditableEventTarget,
  isMouseBinding,
  mouseEventButtonToCode,
} from './controls.ts';

test('DEFAULT_CONTROL_BINDINGS covers every real action with zero conflicts', () => {
  assert.equal(CONTROL_ACTION_LIST.length, 13);
  for (const meta of CONTROL_ACTION_LIST) {
    assert.equal(meta.enabled, true, `${meta.id} must be enabled`);
    const code = DEFAULT_CONTROL_BINDINGS[meta.id];
    assert.ok(typeof code === 'string' && code.length > 0, `${meta.id} must have a default code`);
  }
  const conflicts = detectBindingConflicts(DEFAULT_CONTROL_BINDINGS);
  assert.deepEqual(conflicts, {});
  assert.equal(READ_ONLY_CAMERA_CONTROLS.length, 2);
});

test('detectBindingConflicts flags duplicate keys accurately', () => {
  const modified = {
    ...DEFAULT_CONTROL_BINDINGS,
    dodge: DEFAULT_CONTROL_BINDINGS.attack,
    interact: 'KeyR',
  };
  const conflicts = detectBindingConflicts(modified);
  assert.deepEqual(conflicts.MouseLeft, ['attack', 'dodge']);
  assert.deepEqual(conflicts.KeyR, ['interact', 'restart']);
});

test('formatInputCodeLabel and mouse button conversion match expected keycaps', () => {
  assert.equal(mouseEventButtonToCode(0), 'MouseLeft');
  assert.equal(mouseEventButtonToCode(1), 'MouseMiddle');
  assert.equal(mouseEventButtonToCode(2), 'MouseRight');
  assert.equal(mouseEventButtonToCode(4), null);

  assert.equal(isMouseBinding('MouseLeft'), true);
  assert.equal(isMouseBinding('KeyQ'), false);

  assert.equal(formatInputCodeLabel('MouseLeft'), 'LMB');
  assert.equal(formatInputCodeLabel('MouseRight'), 'RMB');
  assert.equal(formatInputCodeLabel('MouseMiddle'), 'MMB');
  assert.equal(formatInputCodeLabel('ShiftLeft'), 'L-Shift');
  assert.equal(formatInputCodeLabel('Escape'), 'Esc');
  assert.equal(formatInputCodeLabel('KeyE'), 'E');
  assert.equal(formatInputCodeLabel('Digit2'), '2');
  assert.equal(formatInputCodeLabel('ArrowUp'), '↑');
});

test('isEditableEventTarget blocks hotkeys on inputs, selects, textareas, and contenteditable', () => {
  assert.equal(isEditableEventTarget(null), false);
  assert.equal(isEditableEventTarget({ tagName: 'DIV' } as unknown as EventTarget), false);
  assert.equal(isEditableEventTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'textarea' } as unknown as EventTarget), true);
  assert.equal(isEditableEventTarget({ tagName: 'SELECT' } as unknown as EventTarget), true);
  assert.equal(
    isEditableEventTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget),
    true
  );
});

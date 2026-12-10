import type { Action, InputState } from '../core/input';

const ACTIONS: Record<string, Action> = {
  Space: 'jump',
  ArrowUp: 'jump',
  KeyW: 'jump',
  KeyX: 'breath',
  KeyE: 'interact',
  KeyV: 'vanish',
  KeyR: 'swap',
  KeyC: 'dash',
  ShiftLeft: 'dash',
  ShiftRight: 'dash',
};
const DIRECTIONS: Record<string, -1 | 1> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

export function bindKeyboard(input: InputState): void {
  window.addEventListener('keydown', ({ code, repeat }) => {
    if (repeat) return;
    const direction = DIRECTIONS[code];
    if (direction) input.setDirection(code, direction);
    const action = ACTIONS[code];
    if (action) input.press(action, code);
  });
  window.addEventListener('keyup', ({ code }) => {
    if (code in DIRECTIONS) input.setDirection(code, 0);
    const action = ACTIONS[code];
    if (action) input.release(action, code);
  });
}

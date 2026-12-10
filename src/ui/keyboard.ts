import type { InputState } from '../core/input';
import { actionOf } from '../core/keys';

/** Keys as set in Ustawienia (src/core/keys.ts); the wheel of Pingi is read by Fale itself. */
export function bindKeyboard(input: InputState): void {
  window.addEventListener('keydown', ({ code, repeat }) => {
    if (repeat) return;
    const action = actionOf(code);
    if (action === 'left' || action === 'right') input.setDirection(code, action === 'left' ? -1 : 1);
    else if (action && action !== 'wheel') input.press(action, code);
  });
  window.addEventListener('keyup', ({ code }) => {
    const action = actionOf(code);
    if (action === 'left' || action === 'right') input.setDirection(code, 0);
    else if (action && action !== 'wheel') input.release(action, code);
  });
}

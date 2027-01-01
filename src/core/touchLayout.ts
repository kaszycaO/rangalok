/** Where the player has put the buttons of the touch screen herself (Ustawienia → Sterowanie → Rozłożenie przycisków). */
import type { Action } from './input';

/** What can be moved: the arrows together, every action, and the button of the Pingi on a phone. */
export type TouchPlace = 'dpad' | Action | 'wheel';

export const TOUCH_PLACES: readonly TouchPlace[] = ['dpad', 'jump', 'breath', 'interact', 'dash', 'vanish', 'swap', 'block', 'wheel'];

/** The middle of each button moved, as parts of the screen, so that it fits any screen; those left out are where the game puts them. */
export type TouchLayout = Partial<Record<TouchPlace, { x: number; y: number }>>;

/** Takes what is usable from a stored layout. */
export function parseLayout(stored: unknown): TouchLayout {
  const layout: TouchLayout = {};
  if (typeof stored !== 'object' || stored === null) return layout;
  for (const place of TOUCH_PLACES) {
    const point = (stored as Record<string, unknown>)[place] as { x?: unknown; y?: unknown } | null | undefined;
    if (typeof point !== 'object' || point === null) continue;
    const { x, y } = point;
    if (typeof x === 'number' && typeof y === 'number' && x >= 0 && x <= 1 && y >= 0 && y <= 1) layout[place] = { x, y };
  }
  return layout;
}

/** For the other hand. */
export const mirrored = (layout: TouchLayout): TouchLayout =>
  Object.fromEntries(Object.entries(layout).map(([place, { x, y }]) => [place, { x: 1 - x, y }]));

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Those lying on one another. */
export function clashes<T extends string>(boxes: readonly (readonly [T, Rect])[]): Set<T> {
  const found = new Set<T>();
  boxes.forEach(([one, a], at) => {
    for (const [other, b] of boxes.slice(at + 1)) {
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) found.add(one).add(other);
    }
  });
  return found;
}

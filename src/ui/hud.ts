import type { Session } from '../core/session';

export interface Hud {
  update(session: Session): void;
  toast(text: string): void;
}

const TOAST_TIME = 2500;

/** Icons come from the game's own sprites, so replacing an asset changes the HUD too. */
export function createHud(root: HTMLElement, toast: HTMLElement, icon: (key: string) => string): Hud {
  const lives = root.querySelector<HTMLElement>('[data-hud="lives"]')!;
  const brushes = root.querySelector<HTMLElement>('[data-hud="brushes"]')!;
  const garlic = root.querySelector<HTMLImageElement>('img[data-icon="garlic"]')!;
  for (const image of root.querySelectorAll<HTMLImageElement>('img')) image.src = icon(image.dataset['icon']!);
  root.hidden = false;

  let timer = 0;
  let shown = '';
  return {
    update(session) {
      const state = `${session.lives}/${session.brushes}/${session.hasGarlic}`;
      if (state === shown) return;
      shown = state;
      lives.textContent = String(session.lives);
      brushes.textContent = String(session.brushes);
      garlic.classList.toggle('missing', !session.hasGarlic);
    },
    toast(text) {
      toast.textContent = text;
      toast.hidden = false;
      clearTimeout(timer);
      timer = window.setTimeout(() => (toast.hidden = true), TOAST_TIME);
    },
  };
}

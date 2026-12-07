import { create } from './dom';
import type { Session } from '../core/session';

export interface Hud {
  setVisible(visible: boolean): void;
  update(session: Session): void;
  toast(text: string, time?: number): void;
  /** The hits a boss can still take; null hides them. */
  showBoss(boss: { name: string; left: number; all: number } | null): void;
  /** Pochód: Zapas czasu in seconds (null while marching) and the wreaths she carries; null hides both. */
  showProcession(state: { time: number | null; wreaths: number } | null): void;
}

const TOAST_TIME = 1600;

/** Icons come from the game's own sprites, so replacing an asset changes the HUD too. */
export function createHud(root: HTMLElement, toast: HTMLElement, icon: (key: string) => string): Hud {
  const lives = root.querySelector<HTMLElement>('[data-hud="lives"]')!;
  const brushes = root.querySelector<HTMLElement>('[data-hud="brushes"]')!;
  /** Onions not given to Hulia yet: in Real mode they give no lives, so this is what she can still get. */
  const onions = root.querySelector<HTMLElement>('[data-hud="onions"]')!;
  const garlic = root.querySelector<HTMLImageElement>('img[data-icon="garlic"]')!;
  for (const image of root.querySelectorAll<HTMLImageElement>('img')) image.src = icon(image.dataset['icon']!);

  const boss = root.querySelector<HTMLElement>('#boss')!;
  const wreaths = root.querySelector<HTMLElement>('[data-hud="wreaths"]')!;
  const clock = root.querySelector<HTMLElement>('[data-hud="time"]')!;
  let marching = '';
  let timer = 0;
  let shown = '';
  return {
    setVisible(visible) {
      root.hidden = !visible;
    },
    update(session) {
      const state = `${session.lives}/${session.brushes}/${session.onions}/${session.hasGarlic}`;
      if (state === shown) return;
      shown = state;
      lives.textContent = String(session.lives);
      brushes.textContent = String(session.brushes);
      onions.textContent = String(session.onions);
      garlic.classList.toggle('missing', !session.hasGarlic);
    },
    showProcession(state) {
      const now = state === null ? '' : `${state.time}/${state.wreaths}`;
      if (now === marching) return;
      marching = now;
      wreaths.hidden = state === null;
      clock.hidden = state?.time === null || state === null;
      if (!state) return;
      wreaths.querySelector('b')!.textContent = String(state.wreaths);
      clock.querySelector('b')!.textContent = String(state.time ?? '');
      clock.classList.toggle('short', state.time !== null && state.time <= 5);
    },
    showBoss(state) {
      boss.hidden = state === null;
      if (!state) return;
      const pips = Array.from({ length: state.all }, (_, index) => create('i', { className: index < state.left ? 'full' : '' }));
      boss.replaceChildren(create('b', {}, state.name), create('span', {}, ...pips));
    },
    toast(text, time = TOAST_TIME) {
      toast.textContent = text;
      toast.hidden = false;
      clearTimeout(timer);
      timer = window.setTimeout(() => (toast.hidden = true), time);
    },
  };
}

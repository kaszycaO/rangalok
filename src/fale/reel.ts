/** The reel of a draw: of a Los z płótna or a Posiłek (docs/Fale-multiplayer.md §7.9, §19), and of the Sklep Multiplayer (§20). */
import { create } from '../ui/dom';
import { button } from '../ui/menu/kit';

/** Pictures roll under the marker, slow down and stop on what she got, the one at `stop`; times in ms, `tile` in px. */
export const REEL = { time: 4500, tile: 112, count: 46, stop: 39 } as const;

/** Where in its tile the marker stops, in px from the middle: never quite the same. */
export const reelOffset = (): number => (Math.random() * 2 - 1) * REEL.tile * 0.36;

export const reelTile = (picture: HTMLElement, name: string, rarity: string, blank = false): HTMLElement =>
  create('div', { className: `fs-reel-tile ${rarity}${blank ? ' blank' : ''}` }, create('span', { className: 'fs-reel-art' }, picture), create('span', { className: 'fs-reel-name' }, name));

export interface ReelSpec {
  /** REEL.count of them. */
  tiles: readonly HTMLElement[];
  offset: number;
  /** performance.now() when it was drawn: it rolls for REEL.time from then. */
  at: number;
  note: string;
  /** A picture passes the marker. */
  onTick: () => void;
  onSkip: () => void;
}

/** The reel while it rolls; it goes on from where it is now even when the window is drawn again. */
export function reelView({ tiles, offset, at, note, onTick, onSkip }: ReelSpec): HTMLElement {
  const strip = create('div', { className: 'fs-reel-strip' }, ...tiles);
  strip.style.setProperty('--tile', `${REEL.tile}px`);
  const reel = create('div', { className: 'fs-reel' }, strip, create('i', { className: 'fs-reel-marker' }));
  reel.setAttribute('aria-hidden', 'true');
  const skip = button('Pomiń', { onClick: onSkip, className: 'fs-reel-skip' });
  const wrap = create('div', { className: 'fs-reel-wrap' }, reel, create('div', { className: 'fs-reel-foot' }, create('span', { className: 'fs-note' }, note), skip));
  wrap.setAttribute('role', 'status');
  wrap.setAttribute('aria-label', 'Losowanie');
  requestAnimationFrame(() => {
    if (!strip.isConnected) return;
    const middle = reel.clientWidth / 2;
    const end = -(REEL.stop * REEL.tile + REEL.tile / 2 + offset - middle);
    const start = middle - REEL.tile * 1.5;
    const roll = strip.animate([{ transform: `translateX(${start}px)` }, { transform: `translateX(${end}px)` }], {
      duration: REEL.time,
      easing: 'cubic-bezier(0.08, 0.75, 0.16, 1)',
      fill: 'forwards',
    });
    roll.currentTime = Math.min(REEL.time, performance.now() - at);
    // A tick for each picture that passes the marker.
    let passed = -1;
    const tick = (): void => {
      if (!strip.isConnected || roll.playState === 'finished') return;
      const progress = roll.effect?.getComputedTiming().progress ?? 0;
      const x = start + (end - start) * progress;
      const under = Math.floor((middle - x) / REEL.tile);
      if (passed >= 0 && under !== passed) onTick();
      passed = under;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  return wrap;
}

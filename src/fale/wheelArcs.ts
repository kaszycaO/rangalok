/** Where the Pingi and emotki stand around a thumb at the right edge of a phone (wheel.ts, fale.css `.fale-wheel.edge`). */

/** Side of an item in px, and how much bigger the chosen one is drawn (`.fw-item.on`). */
export const ITEM = 54;
export const CHOSEN = 1.14;
/** From the middle of one row to the next: the chosen one and a neighbour still do not touch. */
const ROW = Math.ceil((ITEM * (1 + CHOSEN)) / 2) + 3;
/** How far left of the thumb each arc bows out, in rows: a square needs a whole row of room to the side, too. */
const BOW = { ping: 2.15, emote: 3.3 } as const;
/** Free above and below the outer items. */
const EDGE = 4;

/** Px between the middle of the arcs and the top or the bottom of the screen. */
export const ARC_ROOM = 2 * ROW + (ITEM * CHOSEN) / 2 + EDGE;

/**
 * Places of `pings` on the inner arc and `emotes` on the outer, from top to bottom, from the middle by the thumb. They
 * go by even rows and not by even angles: squares on a slant would run into each other. On a very low screen all of
 * it shrinks together, with `scale` for the items.
 */
export function arcs(pings: number, emotes: number, height: number): { scale: number; pings: { x: number; y: number }[]; emotes: { x: number; y: number }[] } {
  const scale = Math.min(1, height / (2 * ARC_ROOM));
  const arc = (count: number, bow: number): { x: number; y: number }[] =>
    Array.from({ length: count }, (_, index) => {
      const row = index - (count - 1) / 2;
      return { x: -Math.sqrt(bow ** 2 - row ** 2) * ROW * scale, y: row * ROW * scale };
    });
  return { scale, pings: arc(pings, BOW.ping), emotes: arc(emotes, BOW.emote) };
}

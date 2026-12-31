/** Kromki chleba (docs/Fale-multiplayer.md §20): what a match gives, what skins cost and the odds of a draw. *(balans)* */
import type { SkinQuality } from '../sim/looks.ts';

export const BREAD = {
  fale: {
    /** For every Fala beaten, and more for a Fala bossa. */
    wave: 3,
    boss: 10,
  },
  run: {
    land: 20,
    /** A Kromka for so many vampires of the team, up to the most. */
    vampires: 10,
    mostVampires: 20,
    victory: 40,
  },
  /** For who stayed to the end, however short the match. */
  least: 1,
} as const;

export const SKIN_PRICES: Record<SkinQuality, number> = { rare: 120, epic: 300, legendary: 800 };

export const DRAW = {
  price: 60,
  /** Back when she has every skin of the quality drawn. */
  back: 30,
  /** In percent. */
  odds: { rare: 70, epic: 24, legendary: 6 } satisfies Record<SkinQuality, number>,
} as const;

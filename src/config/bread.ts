/** Kromki chleba (docs/Fale-multiplayer.md §20): what a match gives, what skins cost and the odds of a draw. *(balans)* */
import type { SkinQuality } from '../sim/looks.ts';
import type { Prize } from '../sim/skins.ts';

export const BREAD = {
  fale: {
    /** For every Fala beaten, and more for a Fala bossa. */
    wave: 3,
    boss: 15,
  },
  run: {
    land: 10,
    /** A Kromka for so many vampires of the team, up to the most. */
    vampires: 20,
    mostVampires: 10,
    victory: 20,
  },
  /** For who stayed to the end, however short the match. */
  least: 1,
} as const;

export const SKIN_PRICES: Record<SkinQuality, number> = { rare: 120, epic: 300, legendary: 800 };

export const DRAW = {
  price: 60,
  /** Back when she has every Emotka, or every Skin of the quality drawn. */
  back: 30,
  /** In percent: an Emotka, or a Skin of a quality. */
  odds: { emote: 70, rare: 20, epic: 8, legendary: 2 } satisfies Record<Prize, number>,
} as const;

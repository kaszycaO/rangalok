import { RED_STEP, YELLOW_STEP } from './colorMask';

/** A furnishing of the shop: while it stands in the room the heroine plays without the colours she has earned. */
export const MIRROR_ID = 'grey-mirror';

/**
 * The red comes with the first chapter finished in any game, and stays with the account; a game from before it
 * has it in its save. The grey mirror standing in the room puts it out, but never in a level of a later chapter:
 * those are made for Zryw, with Szare bloki on the way. `chapter` counts from 0.
 */
export const hasRed = (earned: boolean, placed: readonly string[], chapter = 0): boolean =>
  chapter >= 1 || (earned && !placed.includes(MIRROR_ID));

/** The yellow comes with the second chapter finished, like the red with the first; the mirror leaves it to the third chapter on. */
export const hasYellow = (earned: boolean, placed: readonly string[], chapter = 0): boolean =>
  chapter >= 2 || (earned && !placed.includes(MIRROR_ID));

/** She begins a level in the colours she has, never in fewer than the level gives her. */
export const heroineColorOf = (levelColor: number, red: boolean, yellow = false): number =>
  yellow ? Math.max(levelColor, YELLOW_STEP) : red ? Math.max(levelColor, RED_STEP) : levelColor;

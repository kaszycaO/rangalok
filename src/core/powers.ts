import { RED_STEP, YELLOW_STEP } from './colorMask';

/** A furnishing of the shop: while it stands in the room the heroine plays without the colours she has earned. */
export const MIRROR_ID = 'grey-mirror';

/**
 * The red comes with the first chapter finished in any game, and stays with the account; a game from before it
 * has it in its save. The grey mirror standing in the room puts it out.
 */
export const hasRed = (earned: boolean, placed: readonly string[]): boolean => earned && !placed.includes(MIRROR_ID);

/** The yellow comes with the second chapter finished, like the red with the first; the mirror puts it out too. */
export const hasYellow = hasRed;

/** She begins a level in the colours she has, never in fewer than the level gives her. */
export const heroineColorOf = (levelColor: number, red: boolean, yellow = false): number =>
  yellow ? Math.max(levelColor, YELLOW_STEP) : red ? Math.max(levelColor, RED_STEP) : levelColor;

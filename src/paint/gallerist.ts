import type { SaveData } from '../core/save.ts';
import { fillSteps, offerSteps } from '../story/talk.ts';
import type { GalleristTalk, Step } from '../story/types.ts';

/** A wandering gallerist from Kraków; her name means "white" in Hindi. */
export const GALLERIST_NAME = 'Safed';
/** Her character id in the story, for conversations. */
export const GALLERIST_ID = 'safed';

/** The choice of her conversations: Lomdi paints now or later. Never saved, it only leads the conversation. */
export const PAINT_CHOICE = 'safed-paint';
/** The answer that opens the easel. */
export const PAINT_NOW = 'now';

/** When Lomdi comes to her: the commission, or a question about the painting already begun. */
export const askSteps = (talk: GalleristTalk | undefined, subject: string, begun: boolean): Step[] =>
  offerSteps(begun ? talk?.again : talk?.offer, PAINT_CHOICE, GALLERIST_ID, { subject });

export type HandOver = 'empty' | 'failed' | 'paid';

/** When Lomdi gives her the painting. */
export const handOverSteps = (talk: GalleristTalk | undefined, result: HandOver, reward: number): Step[] => fillSteps(talk?.[result], { reward });

/** One commission in each level of a game; after it she has gone on. */
export const hasCommission = (save: Pick<SaveData, 'commissions'>, levelId: string): boolean => !save.commissions.includes(levelId);

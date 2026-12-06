import type { ChoiceStep, Line, Narration, TalkAnswer, TalkOffer, TalkSteps } from './types.ts';

/** When the story is missing a line, the NPC says this. */
export const SILENT = '…';

/** One line of the pool at random. */
export const pickFrom = (pool: readonly string[] | undefined, random: () => number = Math.random): string =>
  pool && pool.length > 0 ? pool[Math.floor(random() * pool.length)]! : SILENT;

/** Puts the values into `{name}`. */
export const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

export const fillSteps = (steps: TalkSteps | undefined, values: Readonly<Record<string, string | number>>): (Line | Narration)[] =>
  (steps ?? []).map((step) => ('narration' in step ? { narration: fill(step.narration, values) } : { ...step, text: fill(step.text, values) }));

/** An answer as a choice option, its reply said by `speaker`. */
export const optionOf = (id: string, answer: TalkAnswer | undefined, speaker: string, random: () => number = Math.random): ChoiceStep['options'][number] => ({
  id,
  text: answer?.text ?? SILENT,
  sentiment: 0,
  reply: answer?.reply && answer.reply.length > 0 ? [{ speaker, text: pickFrom(answer.reply, random) }] : [],
});

/** The offer's steps and a choice of `now` and `later`. Never saved: the choice only leads the conversation. */
export function offerSteps(offer: TalkOffer | undefined, choice: string, speaker: string, values: Readonly<Record<string, string | number>>): (Line | Narration | ChoiceStep)[] {
  return [
    ...fillSteps(offer?.steps, values),
    { choice, character: speaker, options: [optionOf('now', offer?.now, speaker), optionOf('later', offer?.later, speaker)] },
  ];
}

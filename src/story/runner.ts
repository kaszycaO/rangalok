import { HEROINE_ID, isChoice, type ChoiceOption, type Choices, type ChoiceStep, type Line, type Narration, type Step } from './types.ts';

/**
 * Walks through a conversation. A choice made before is not offered again: its answer is simply spoken.
 * When only reading, choices never made are left out.
 */
export class StoryRunner {
  private readonly queue: Step[];
  private readonly choices: Choices;
  private readonly readOnly: boolean;

  constructor(steps: readonly Step[], choices: Choices, readOnly = false) {
    this.queue = [...steps];
    this.choices = choices;
    this.readOnly = readOnly;
    this.settle();
  }

  /** null when the conversation is over. */
  get current(): Step | null {
    return this.queue[0] ?? null;
  }

  advance(): void {
    if (!this.current || isChoice(this.current)) return;
    this.queue.shift();
    this.settle();
  }

  /** Jumps to the next open choice or to the end: an answer is never skipped. */
  skip(): void {
    while (this.current && !isChoice(this.current)) this.advance();
  }

  choose(optionId: string): ChoiceOption | null {
    const step = this.current;
    if (!step || !isChoice(step)) return null;
    const option = step.options.find(({ id }) => id === optionId);
    if (!option) return null;
    this.queue.shift();
    this.queue.unshift(...spoken(option));
    return option;
  }

  private settle(): void {
    for (let step = this.current; step && isChoice(step); step = this.current) {
      const option = findChosen(step, this.choices);
      if (!option && !this.readOnly) return;
      this.queue.shift();
      if (option) this.queue.unshift(...spoken(option));
    }
  }
}

const spoken = ({ text, reply }: ChoiceOption): (Line | Narration)[] => [{ speaker: HEROINE_ID, text }, ...reply];

export function findChosen(step: ChoiceStep, choices: Choices): ChoiceOption | undefined {
  return step.options.find(({ id }) => id === choices[step.choice]);
}

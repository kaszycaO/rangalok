import { HEROINE_ID, isChoice, isStage, type StageStep, type ChoiceOption, type Choices, type ChoiceStep, type Step } from './types.ts';

/**
 * Walks through a conversation. A choice made before is not offered again: its answer is simply spoken.
 * When only reading, choices never made and what happens on the stage are left out.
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

  /** Says these steps instead of everything still to come. */
  divert(steps: readonly Step[]): void {
    this.queue.splice(0, this.queue.length, ...steps);
    this.settle();
  }

  /** Jumps to the next open choice, the next easel or to the end: an answer or a painting is never skipped. Returns what was to happen on the stage. */
  skip(): StageStep[] {
    const skipped: StageStep[] = [];
    while (this.current && !isChoice(this.current) && !isPainting(this.current)) {
      if (isStage(this.current)) skipped.push(this.current);
      this.advance();
    }
    return skipped;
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
    for (let step = this.current; step; step = this.current) {
      if (isStage(step) && this.readOnly) {
        this.queue.shift();
        continue;
      }
      if (!isChoice(step)) return;
      const option = findChosen(step, this.choices);
      if (!option && !this.readOnly) return;
      this.queue.shift();
      if (option) this.queue.unshift(...spoken(option));
    }
  }
}

const isPainting = (step: Step): boolean => isStage(step) && step.stage === 'paint';

const spoken = ({ text, reply }: ChoiceOption): Step[] => [{ speaker: HEROINE_ID, text }, ...reply];

export function findChosen(step: ChoiceStep, choices: Choices): ChoiceOption | undefined {
  return step.options.find(({ id }) => id === choices[step.choice]);
}

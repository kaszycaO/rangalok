import { CLERK_VAMPIRE } from '../config/gameplay';
import { between, type Random } from './random';

export type ThrowPhase = 'idle' | 'warning';

/** When a vampire that throws things makes its gesture and throws. */
export class Thrower {
  phase: ThrowPhase = 'idle';
  private readonly random: Random;
  private left: number;

  constructor(random: Random) {
    this.random = random;
    // The first throw comes soon after she is seen.
    this.left = CLERK_VAMPIRE.warningTime;
  }

  /** Returns whether it throws now. It rests anyway, but makes the gesture only while it sees her. */
  update(deltaMs: number, sees: boolean): boolean {
    this.left = Math.max(0, this.left - deltaMs);
    if (this.phase === 'idle') {
      if (this.left === 0 && sees) {
        this.phase = 'warning';
        this.left = CLERK_VAMPIRE.warningTime;
      }
      return false;
    }
    if (this.left > 0) return false;
    this.phase = 'idle';
    this.left = between(this.random, CLERK_VAMPIRE.rest);
    return true;
  }
}

import { WATER_VAMPIRE } from '../config/gameplay';
import { between, type Random } from './random';

export type LeapPhase = 'hidden' | 'warning' | 'leaping';

/** When a vampire in the water leaps, and how high above the water it is. */
export class LeapBrain {
  phase: LeapPhase = 'hidden';
  private readonly random: Random;
  /** Time spent in this phase, in ms. */
  private time = 0;
  private rest: number;

  constructor(random: Random) {
    this.random = random;
    this.rest = between(random, WATER_VAMPIRE.rest);
  }

  private get launchSpeed(): number {
    return Math.sqrt(2 * WATER_VAMPIRE.gravity * WATER_VAMPIRE.leapHeight);
  }

  /** Height of its feet above the water; 0 unless leaping. */
  get rise(): number {
    if (this.phase !== 'leaping') return 0;
    const seconds = this.time / 1000;
    return Math.max(0, this.launchSpeed * seconds - (WATER_VAMPIRE.gravity * seconds ** 2) / 2);
  }

  /** Past the top of the leap. */
  get falling(): boolean {
    return this.phase === 'leaping' && this.time / 1000 > this.launchSpeed / WATER_VAMPIRE.gravity;
  }

  /** Whole leap, from the water back to it, in ms. */
  static get leapTime(): number {
    return (2 * Math.sqrt(2 * WATER_VAMPIRE.gravity * WATER_VAMPIRE.leapHeight) * 1000) / WATER_VAMPIRE.gravity;
  }

  /** `near`: the heroine is close sideways, so it does not wait out its rest. */
  update(deltaMs: number, inView: boolean, near: boolean): void {
    // Out of sight it waits under the water, but always finishes a started leap.
    if (this.phase === 'hidden' && !inView) return;
    this.time += deltaMs;
    if (this.phase === 'hidden') {
      if (this.time >= WATER_VAMPIRE.quiet && (near || this.time >= this.rest)) this.enter('warning');
    } else if (this.phase === 'warning') {
      if (this.time >= WATER_VAMPIRE.warningTime) this.enter('leaping');
    } else if (this.time >= LeapBrain.leapTime) {
      this.enter('hidden');
      this.rest = between(this.random, WATER_VAMPIRE.rest);
    }
  }

  private enter(phase: LeapPhase): void {
    this.phase = phase;
    this.time = 0;
  }
}

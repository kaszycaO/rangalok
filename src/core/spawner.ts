import { VAMPIRE_MOTHER } from '../config/gameplay';
import { between, type Random } from './random';

/** Rhythm of a vampire mother. */
export class Spawner {
  private readonly random: Random;
  private left: number;

  constructor(random: Random) {
    this.random = random;
    this.left = between(random, VAMPIRE_MOTHER.spawnEvery);
  }

  /** True when a vampling should appear now. The clock stops while inactive or full. */
  update(deltaMs: number, active: boolean, alive: number): boolean {
    if (!active || alive >= VAMPIRE_MOTHER.maxVamplings) return false;
    this.left -= deltaMs;
    if (this.left > 0) return false;
    this.left = between(this.random, VAMPIRE_MOTHER.spawnEvery);
    return true;
  }
}

import { between, type Random } from './random';

export interface PatrolOptions {
  speed: number;
  /** Farthest distance from the home. */
  range: number;
  turnEvery: readonly [number, number];
}

/** Walks back and forth around a home, never where it cannot stand. */
export class Patrol {
  x = 0;
  direction: -1 | 1 = 1;
  private home = 0;
  private turnLeft = 0;
  private readonly options: PatrolOptions;
  private readonly random: Random;

  constructor(options: PatrolOptions, random: Random) {
    this.options = options;
    this.random = random;
  }

  /** Begins around a new home. */
  start(home: number): void {
    this.home = home;
    this.x = home;
    this.direction = this.random() < 0.5 ? -1 : 1;
    this.turnLeft = between(this.random, this.options.turnEvery);
  }

  /** Returns whether it moved. */
  update(deltaMs: number, canStand: (x: number) => boolean): boolean {
    const { speed, range, turnEvery } = this.options;
    this.turnLeft -= deltaMs;
    if (this.turnLeft <= 0) {
      this.turnLeft = between(this.random, turnEvery);
      if (this.random() < 0.5) this.turn();
    }
    const next = this.x + (this.direction * speed * deltaMs) / 1000;
    if (Math.abs(next - this.home) > range || !canStand(next)) {
      this.turn();
      return false;
    }
    this.x = next;
    return true;
  }

  private turn(): void {
    this.direction = this.direction === 1 ? -1 : 1;
  }
}

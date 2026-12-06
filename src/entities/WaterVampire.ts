import Phaser from 'phaser';
import { overlaps, boxAt, type Box } from '../core/box';
import { LeapBrain } from '../core/leap';
import { WATER_VAMPIRE } from '../config/gameplay';
import { OBJECTS } from '../level/objects';
import type { LevelObject } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';
import { emitSound } from '../world/effects';

/** Topielec: bubbles under the water of a hole, then leaps straight up. The stakes do not work on it, the breath does. */
export class WaterVampire extends Enemy {
  /** The water's surface. */
  private readonly surface: number;
  private readonly brain = new LeapBrain(Math.random);
  private wasLeaping = false;

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y }: LevelObject) {
    super(scene, place, 'waterVampire', x, y, id);
    this.surface = y;
    this.place();
  }

  private get leaping(): boolean {
    return this.brain.phase === 'leaping';
  }

  /** Under the water it can be neither hit nor touched. */
  override get hitbox(): Box {
    const { width, height } = OBJECTS.waterVampire;
    return this.leaping ? boxAt(this.x, this.surface - this.brain.rise, width, height) : boxAt(this.x, this.surface + height + 2, width, height);
  }

  override get harmful(): boolean {
    return this.leaping;
  }

  override get solid(): boolean {
    return false;
  }

  override get taunts(): boolean {
    return this.leaping;
  }

  step({ deltaMs, heroineX, view }: EnemyContext): void {
    const near = Math.abs(heroineX - this.x) < WATER_VAMPIRE.sense;
    this.brain.update(deltaMs, overlaps(boxAt(this.x, this.surface, 1, 1), view), near);
    if (this.leaping !== this.wasLeaping) {
      this.wasLeaping = this.leaping;
      emitSound(this.scene, 'splash');
    }
    this.place();
    this.setFlipX(heroineX < this.x);
  }

  private place(): void {
    const { phase, falling, rise } = this.brain;
    // Under the water only the ripples and the eyes show, at the bottom of the frame.
    this.setY(phase === 'leaping' ? this.surface - rise : this.surface + 4);
    this.animate(phase === 'leaping' ? (falling ? 'down' : 'up') : phase);
  }
}

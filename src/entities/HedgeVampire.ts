import Phaser from 'phaser';
import { HEDGE_VAMPIRE, VAMPIRE } from '../config/gameplay';
import { Patrol } from '../core/patrol';
import type { LevelObject } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';
import { walkable } from './Vampire';

/** Niewidek: walks around its spot almost invisible; only the grey around it gives it away, and the breath shows it. */
export class HedgeVampire extends Enemy {
  private readonly canStand: (x: number, y: number) => boolean;
  private readonly patrol = new Patrol(VAMPIRE.walk, Math.random);
  private shownLeft = 0;

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y }: LevelObject) {
    super(scene, place, 'hedgeVampire', x, y, id);
    this.canStand = walkable(place.area, 'hedgeVampire');
    this.patrol.start(x);
    this.setAlpha(HEDGE_VAMPIRE.alpha);
  }

  override get taunts(): boolean {
    return false;
  }

  override scare(): void {
    this.shownLeft = HEDGE_VAMPIRE.shownTime;
  }

  step({ deltaMs, heroineX }: EnemyContext): void {
    this.shownLeft = Math.max(0, this.shownLeft - deltaMs);
    // It fades back in the last part of the time it is shown.
    this.setAlpha(Math.max(HEDGE_VAMPIRE.alpha, Math.min(1, (this.shownLeft / HEDGE_VAMPIRE.shownTime) * 3)));
    const walking = this.patrol.update(deltaMs, (x) => this.canStand(x, this.y));
    this.setX(this.patrol.x);
    this.setFlipX(walking ? this.patrol.direction < 0 : heroineX < this.x);
    this.animate(walking ? 'walk' : 'idle');
  }
}

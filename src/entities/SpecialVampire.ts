import Phaser from 'phaser';
import { SPECIAL_VAMPIRE } from '../config/gameplay';
import type { LevelObject } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace, type HitKind } from './Enemy';
import { walkable } from './Vampire';

/** Służby specjalne: a mask against garlic, and always straight at the heroine; they stop at an edge. */
export class SpecialVampire extends Enemy {
  private readonly canStand: (x: number, y: number) => boolean;
  private puffLeft = 0;

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y }: LevelObject) {
    super(scene, place, 'specialVampire', x, y, id);
    this.canStand = walkable(place.area, 'vampire');
    this.animate('walk');
  }

  /** The breath only steams up the mask. */
  override takeHit(kind: HitKind): boolean {
    if (kind !== 'breath') return true;
    if (this.puffLeft === 0) {
      this.puffLeft = SPECIAL_VAMPIRE.puffEvery;
      const puff = this.scene.add.circle(this.x + (this.flipX ? -6 : 6), this.y - 20, 4, 0xe8e4ec, 0.8).setDepth(3);
      this.scene.tweens.add({ targets: puff, scale: 2.5, alpha: 0, y: puff.y - 8, duration: 450, onComplete: () => puff.destroy() });
    }
    return false;
  }

  /** Masks and nerves: the warm light does not stop them. */
  override get fearsLight(): boolean {
    return false;
  }

  step({ deltaMs, heroineX, heroineY }: EnemyContext): void {
    this.puffLeft = Math.max(0, this.puffLeft - deltaMs);
    const { sight, speed } = SPECIAL_VAMPIRE;
    const sees = Math.abs(heroineX - this.x) < sight.x && Math.abs(heroineY - this.y) < sight.y;
    const direction = heroineX < this.x ? -1 : 1;
    this.setFlipX(direction < 0);
    if (!sees || Math.abs(heroineX - this.x) < 2) {
      this.anims.pause();
      return;
    }
    const x = this.x + (direction * speed * deltaMs) / 1000;
    if (!this.canStand(x, this.y)) {
      this.anims.pause();
      return;
    }
    this.setX(x);
    this.animate('walk');
    this.anims.resume();
  }
}

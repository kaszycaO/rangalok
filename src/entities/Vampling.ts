import Phaser from 'phaser';
import { HEROINE, TILE, VAMPLING } from '../config/gameplay';
import { animationKey } from '../core/assets';
import type { Box } from '../core/box';
import { between } from '../core/random';
import { OBJECTS } from '../level/objects';
import { isSolid } from '../level/terrain';
import type { Area } from '../level/types';
import { Enemy, type EnemyContext } from './Enemy';

/** Wanders at random, turning at walls and edges. */
export class Vampling extends Enemy {
  declare body: Phaser.Physics.Arcade.Body;
  private readonly area: Area;
  private direction: -1 | 1;
  private turnLeft: number;

  constructor(scene: Phaser.Scene, area: Area, x: number, y: number, levelId: string | null) {
    super(scene, 'vampling', x, y, levelId);
    this.area = area;
    this.direction = Math.random() < 0.5 ? -1 : 1;
    this.turnLeft = between(Math.random, VAMPLING.turnEvery);
    scene.physics.add.existing(this);
    const { width, height } = OBJECTS.vampling;
    this.body.setSize(width, height, false);
    this.body.setOffset((this.width - width) / 2, this.height - height);
    this.body.setGravityY(HEROINE.gravity);
    this.body.setMaxVelocityY(HEROINE.maxFallSpeed);
    this.body.setCollideWorldBounds(true);
    this.play(animationKey('vampling', 'walk'));
  }

  // The sprite follows the body only after the frame, so collisions read the body.
  override get hitbox(): Box {
    const { left, right, top, bottom } = this.body;
    return { left, right, top, bottom };
  }

  step({ deltaMs }: EnemyContext): void {
    this.turnLeft -= deltaMs;
    if (this.turnLeft <= 0) {
      this.turnLeft = between(Math.random, VAMPLING.turnEvery);
      if (Math.random() < 0.5) this.direction = this.direction === 1 ? -1 : 1;
    }
    if (this.body.blocked.left) this.direction = 1;
    else if (this.body.blocked.right) this.direction = -1;
    else if (this.body.blocked.down && this.atEdge()) this.direction = this.direction === 1 ? -1 : 1;
    this.setFlipX(this.direction < 0);
    this.body.setVelocityX(this.direction * VAMPLING.speed);
  }

  private atEdge(): boolean {
    const front = this.direction > 0 ? this.body.right + 1 : this.body.left - 1;
    return !isSolid(this.area, Math.floor(front / TILE), Math.round(this.body.bottom / TILE));
  }
}

import Phaser from 'phaser';
import { BREATH, HEROINE, TILE, VAMPLING } from '../config/gameplay';
import type { Box } from '../core/box';
import { between } from '../core/random';
import { OBJECTS } from '../level/objects';
import { isSolid } from '../level/terrain';
import type { Area } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';

/** Wanders at random, turning at walls and edges, and runs from the breath unless it is fearless. */
export class Vampling extends Enemy {
  declare body: Phaser.Physics.Arcade.Body;
  private readonly area: Area;
  private readonly fearless: boolean;
  private direction: -1 | 1;
  private turnLeft: number;
  private fleeLeft = 0;
  private pace = 1;

  constructor(scene: Phaser.Scene, place: EnemyPlace, x: number, y: number, levelId: string | null, fearless = false) {
    super(scene, place, 'vampling', x, y, levelId);
    this.area = place.area;
    this.fearless = fearless;
    this.direction = Math.random() < 0.5 ? -1 : 1;
    this.turnLeft = between(Math.random, VAMPLING.turnEvery);
    scene.physics.add.existing(this);
    const { width, height } = OBJECTS.vampling;
    this.body.setSize(width, height, false);
    this.body.setOffset((this.width - width) / 2, this.height - height);
    this.body.setGravityY(HEROINE.gravity);
    this.body.setMaxVelocityY(HEROINE.maxFallSpeed);
    this.body.setCollideWorldBounds(true);
    this.animate('walk');
  }

  // The sprite follows the body only after the frame, so collisions read the body.
  override get hitbox(): Box {
    const { left, right, top, bottom } = this.body;
    return { left, right, top, bottom };
  }

  override scare(fromX: number): void {
    if (this.fearless) return;
    this.direction = this.x < fromX ? -1 : 1;
    this.fleeLeft = BREATH.duration;
  }

  step({ deltaMs, pace }: EnemyContext): void {
    this.pace = pace;
    if (this.fleeLeft > 0) {
      this.fleeLeft -= deltaMs;
      this.flee();
      return;
    }
    this.turnLeft -= deltaMs;
    if (this.turnLeft <= 0) {
      this.turnLeft = between(Math.random, VAMPLING.turnEvery);
      if (Math.random() < 0.5) this.direction = this.direction === 1 ? -1 : 1;
    }
    if (this.body.blocked.left) this.direction = 1;
    else if (this.body.blocked.right) this.direction = -1;
    else if (this.body.blocked.down && this.atEdge()) this.direction = this.direction === 1 ? -1 : 1;
    this.setFlipX(this.direction < 0);
    this.body.setVelocityX(this.direction * VAMPLING.speed * this.pace);
  }

  /** Runs straight away; at a wall or an edge it cowers instead of turning back. */
  private flee(): void {
    const cornered =
      (this.direction < 0 ? this.body.blocked.left : this.body.blocked.right) || (this.body.blocked.down && this.atEdge());
    this.setFlipX(this.direction < 0);
    this.body.setVelocityX(cornered ? 0 : this.direction * VAMPLING.speed * VAMPLING.fleeFactor * this.pace);
  }

  private atEdge(): boolean {
    const front = this.direction > 0 ? this.body.right + 1 : this.body.left - 1;
    return !isSolid(this.area, Math.floor(front / TILE), Math.round(this.body.bottom / TILE));
  }
}

import Phaser from 'phaser';
import { DYBUK, TILE } from '../config/gameplay';
import { boxAt, type Box } from '../core/box';
import { dybukStep } from '../core/dybuk';
import { DYBUK_LOOK } from '../level/objects';
import { areaSize, overlapsTerrain } from '../level/terrain';
import type { Area, DybukBlockObject, Point } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace, type HitKind } from './Enemy';

/** Her middle, which the Dybuk flies at. */
const HEROINE_MIDDLE = 14;

/**
 * Dybuk: comes out of its grey block and takes shape, harmless for a while; then flies slowly after the heroine,
 * through the terrain, never out of its circle around the block. In the terrain it is a shadow and does not hurt.
 * The stakes go through it: only the breath beats it.
 */
export class Dybuk extends Enemy {
  private readonly area: Area;
  /** The middle of its block. */
  private readonly home: Point;
  private readonly radius: number;
  private appearLeft: number;
  private inWall = false;

  /** `start` is where its middle comes out. */
  constructor(scene: Phaser.Scene, place: EnemyPlace, block: DybukBlockObject, start: Point) {
    super(scene, place, 'dybuk', start.x, start.y + DYBUK_LOOK.height / 2, block.id);
    this.area = place.area;
    this.home = { x: block.x, y: block.y - TILE / 2 };
    this.radius = block.radius * TILE;
    this.appearLeft = DYBUK.appearTime;
    this.keepInside();
    this.inWall = this.overlapsWall();
    this.animate('appear');
    this.setAlpha(0.2);
  }

  private get middle(): Point {
    return { x: this.x, y: this.y - DYBUK_LOOK.height / 2 };
  }

  override get hitbox(): Box {
    return boxAt(this.x, this.y, DYBUK_LOOK.width, DYBUK_LOOK.height);
  }

  override get harmful(): boolean {
    return this.appearLeft === 0 && !this.inWall;
  }

  /** Nothing to stand on: a jump onto it is a touch. */
  override get solid(): boolean {
    return false;
  }

  override takeHit(kind: HitKind): boolean {
    return kind === 'breath';
  }

  step({ deltaMs, heroineX, heroineY }: EnemyContext): void {
    this.setFlipX(heroineX < this.x);
    if (this.appearLeft > 0) {
      this.appearLeft = Math.max(0, this.appearLeft - deltaMs);
      this.setAlpha(0.2 + (DYBUK.alpha - 0.2) * (1 - this.appearLeft / DYBUK.appearTime));
      if (this.appearLeft > 0) return;
    }
    const next = dybukStep(this.middle, { x: heroineX, y: heroineY - HEROINE_MIDDLE }, this.home, this.radius, (DYBUK.speed * deltaMs) / 1000);
    this.setPosition(next.x, next.y + DYBUK_LOOK.height / 2);
    this.keepInside();
    this.inWall = this.overlapsWall();
    this.setAlpha(this.inWall ? DYBUK.wallAlpha : DYBUK.alpha);
    this.animate('fly');
  }

  private overlapsWall(): boolean {
    return overlapsTerrain(this.area, this.x, this.y, DYBUK_LOOK.width, DYBUK_LOOK.height);
  }

  /** Within the area, wherever its circle reaches. */
  private keepInside(): void {
    const { width, height } = areaSize(this.area);
    const half = DYBUK_LOOK.width / 2;
    this.setPosition(Phaser.Math.Clamp(this.x, half, width - half), Phaser.Math.Clamp(this.y, DYBUK_LOOK.height, height));
  }
}

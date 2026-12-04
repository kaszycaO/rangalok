import Phaser from 'phaser';
import { GALLERIST } from '../config/gameplay';
import { animationKey } from '../core/assets';
import { boxAt, overlaps, type Box } from '../core/box';
import { Patrol } from '../core/patrol';
import { OBJECTS } from '../level/objects';
import { areaSize, overlapsTerrain, standsOnTerrain } from '../level/terrain';
import type { Area, SimpleObject } from '../level/types';

const MARK_HEIGHT = 34;

/** Safed: she strolls around her spot, with a mark above her while she has a commission. */
export class Gallerist {
  readonly object: SimpleObject;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly mark: Phaser.GameObjects.Sprite;
  private readonly area: Area;
  /** Easels and puddles: she walks around neither. */
  private readonly blocked: Box[];
  private readonly patrol = new Patrol(GALLERIST.walk, Math.random);
  private leaving = false;

  constructor(scene: Phaser.Scene, area: Area, object: SimpleObject) {
    this.object = object;
    this.area = area;
    const { sprite } = OBJECTS.gallerist;
    this.sprite = scene.add.sprite(object.x, object.y, sprite!).setOrigin(0.5, 1);
    const idle = animationKey(sprite!, 'idle');
    if (scene.anims.exists(idle)) this.sprite.play(idle);
    this.mark = scene.add.sprite(object.x, object.y - MARK_HEIGHT, 'mark').setOrigin(0.5, 1);
    this.mark.play(animationKey('mark', 'loop'));
    this.blocked = area.objects
      .filter(({ type }) => type === 'easel' || type === 'turpentine')
      .map(({ type, x, y }) => boxAt(x, y, OBJECTS[type].width, OBJECTS[type].height));
    this.patrol.start(object.x);
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  get present(): boolean {
    return !this.leaving;
  }

  step(deltaMs: number, heroineX: number): void {
    if (this.leaving) return;
    // She waits for the heroine and looks at her.
    const waiting = Math.abs(heroineX - this.sprite.x) < GALLERIST.waitRange;
    const walking = !waiting && this.patrol.update(deltaMs, (x) => this.canStand(x));
    this.sprite.setX(this.patrol.x);
    this.sprite.setFlipX(walking ? this.patrol.direction < 0 : heroineX < this.sprite.x);
    this.mark.setX(this.patrol.x);
  }

  /** She has her painting and goes on to the next level. */
  leave(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.mark.setVisible(false);
    this.sprite.scene.tweens.add({ targets: this.sprite, alpha: 0, duration: GALLERIST.leaveTime, onComplete: () => this.sprite.setVisible(false) });
  }

  destroy(): void {
    this.sprite.destroy();
    this.mark.destroy();
  }

  private canStand(x: number): boolean {
    const { width, height } = OBJECTS.gallerist;
    const { y } = this.object;
    const box = boxAt(x, y, width, height);
    return (
      box.left >= 0 &&
      box.right <= areaSize(this.area).width &&
      standsOnTerrain(this.area, x, y, width) &&
      !overlapsTerrain(this.area, x, y, width, height) &&
      !this.blocked.some((other) => overlaps(other, box))
    );
  }
}

import Phaser from 'phaser';
import { GUARD_VAMPIRE } from '../config/gameplay';
import { Patrol } from '../core/patrol';
import type { LevelObject } from '../level/types';
import { crumbs, emitSound } from '../world/effects';
import { Enemy, type EnemyContext, type EnemyPlace, type HitKind } from './Enemy';
import { walkable } from './Vampire';

const BLINK_TIME = 90;

/** Wampirzy strażnik: the first hit takes its armour of folders, and for a while nothing hurts it. The second defeats it. */
export class GuardVampire extends Enemy {
  private readonly canStand: (x: number, y: number) => boolean;
  private readonly patrol = new Patrol(GUARD_VAMPIRE.walk, Math.random);
  private armoured = true;
  private shakenLeft = 0;

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y }: LevelObject) {
    super(scene, place, 'guardVampire', x, y, id);
    this.canStand = walkable(place.area, 'vampire');
    this.patrol.start(x);
    this.animate('walk');
  }

  get armour(): boolean {
    return this.armoured;
  }

  override takeHit(_kind: HitKind): boolean {
    if (this.shakenLeft > 0) return false;
    if (!this.armoured) return true;
    this.armoured = false;
    this.shakenLeft = GUARD_VAMPIRE.shakenTime;
    emitSound(this.scene, 'page');
    crumbs(this.scene, this.x, this.y - 16);
    crumbs(this.scene, this.x, this.y - 8);
    return false;
  }

  step({ deltaMs, heroineX }: EnemyContext): void {
    this.shakenLeft = Math.max(0, this.shakenLeft - deltaMs);
    const walking = this.shakenLeft === 0 && this.patrol.update(deltaMs, (x) => this.canStand(x, this.y));
    this.setX(this.patrol.x);
    this.setFlipX(walking ? this.patrol.direction < 0 : heroineX < this.x);
    this.setAlpha(this.shakenLeft > 0 && this.scene.time.now % (2 * BLINK_TIME) < BLINK_TIME ? 0.4 : 1);
    this.animate(this.armoured ? 'walk' : 'bare');
  }
}

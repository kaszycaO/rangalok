import Phaser from 'phaser';
import { animationKey } from '../core/assets';
import type { Box } from '../core/box';
import { boxAt } from '../core/box';
import { OBJECTS } from '../level/objects';
import type { Area } from '../level/types';

export interface EnemyContext {
  /** Already sped up by `pace`. */
  deltaMs: number;
  /** How many times faster than usual vampires move. */
  pace: number;
  heroineX: number;
  view: Box;
}

export type EnemyType = 'vampling' | 'vampire' | 'vampireMother' | 'boss';
/** Where, and in which costume: the sprite of an enemy type. */
export interface EnemyPlace {
  area: Area;
  costume: (type: EnemyType) => string;
}

/** A vampire of any kind. All of them die from one stomp or breath. */
export abstract class Enemy extends Phaser.Physics.Arcade.Sprite {
  readonly enemyType: EnemyType;
  /** Id in the level file; spawned vamplings have none. */
  readonly levelId: string | null;

  constructor(scene: Phaser.Scene, { costume }: EnemyPlace, type: EnemyType, x: number, y: number, levelId: string | null) {
    super(scene, x, y, costume(type));
    this.enemyType = type;
    this.levelId = levelId;
    scene.add.existing(this);
    this.setOrigin(0.5, 1);
  }

  get hitbox(): Box {
    const { width, height } = OBJECTS[this.enemyType];
    return boxAt(this.x, this.y, width, height);
  }

  /** Whether touching it from the side hurts. */
  get harmful(): boolean {
    return true;
  }

  /** Whether she bounces off it. */
  get solid(): boolean {
    return true;
  }

  /** Sees the breath begin at this x. Most vampires do not care. */
  scare(_fromX: number): void {}

  protected animate(name: string): void {
    this.play(animationKey(this.texture.key, name), true);
  }

  abstract step(context: EnemyContext): void;
}

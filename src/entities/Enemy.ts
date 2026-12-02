import Phaser from 'phaser';
import type { Box } from '../core/box';
import { boxAt } from '../core/box';
import { OBJECTS } from '../level/objects';

export interface EnemyContext {
  deltaMs: number;
  heroineX: number;
  view: Box;
}

export type EnemyType = 'vampling' | 'vampire' | 'vampireMother';

/** A vampire of any kind. All of them die from one stomp or breath. */
export abstract class Enemy extends Phaser.Physics.Arcade.Sprite {
  readonly enemyType: EnemyType;
  /** Id in the level file; spawned vamplings have none. */
  readonly levelId: string | null;

  constructor(scene: Phaser.Scene, type: EnemyType, x: number, y: number, levelId: string | null) {
    super(scene, x, y, OBJECTS[type].sprite!);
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

  abstract step(context: EnemyContext): void;
}

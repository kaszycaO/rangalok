import Phaser from 'phaser';
import { animationKey } from '../core/assets';
import type { Box } from '../core/box';
import { boxAt } from '../core/box';
import type { Circle } from '../core/zones';
import { DYBUK_LOOK, OBJECTS } from '../level/objects';
import type { Area } from '../level/types';

export interface EnemyContext {
  /** Already sped up by `pace`. */
  deltaMs: number;
  /** How many times faster than usual vampires move. */
  pace: number;
  heroineX: number;
  /** Her feet. */
  heroineY: number;
  view: Box;
}

export type EnemyType = 'vampling' | 'vampire' | 'vampireMother' | 'waterVampire' | 'lightVampire' | 'hedgeVampire' | 'clerkVampire' | 'batling' | 'guardVampire' | 'specialVampire' | 'dybuk' | 'boss' | 'arena';
/** What hit a vampire. */
export type HitKind = 'breath' | 'stomp';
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
    const { width, height } = this.enemyType === 'dybuk' ? DYBUK_LOOK : OBJECTS[this.enemyType];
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

  /** Whether it calls out when it sees the heroine; one that hides does not give itself away. */
  get taunts(): boolean {
    return true;
  }

  /** Grey circles besides the one around it, e.g. where its spotlight shines. */
  get extraZones(): Circle[] {
    return [];
  }

  /** Whether something of its own, e.g. a thrown folder, hurts her. */
  touches(_heroine: Box): boolean {
    return false;
  }

  /** Whether it takes her garlic without hurting her. */
  drains(_heroine: Box): boolean {
    return false;
  }

  /** The breath blows away what it has thrown in this area. */
  blow(_area: Box): void {}

  /** Sees the breath begin at this x. Most vampires do not care. */
  scare(_fromX: number): void {}

  /** Dazed, e.g. by a hunter's garlic: it stands still for this long. */
  stunLeft = 0;

  /** True when the hit defeats it; armour or a mask may take it instead. */
  takeHit(_kind: HitKind): boolean {
    return true;
  }

  /** Whether it keeps out of the warm light of a candle. */
  get fearsLight(): boolean {
    return true;
  }

  protected animate(name: string): void {
    this.play(animationKey(this.texture.key, name), true);
  }

  abstract step(context: EnemyContext): void;
}

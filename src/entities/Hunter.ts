import Phaser from 'phaser';
import { HUNTER } from '../config/gameplay';
import { animationKey } from '../core/assets';
import { boxAt, overlaps, type Box } from '../core/box';
import { Patrol } from '../core/patrol';
import { OBJECTS } from '../level/objects';
import type { SimpleObject } from '../level/types';
import { crumbs, emitSound } from '../world/effects';
import type { Enemy } from './Enemy';
import { walkable } from './Vampire';
import type { Area } from '../level/types';

const GREY = 0x8a8a8a;

/** What a hunter's garlic does when it lands on a vampire. */
export interface HunterHost {
  /** Small ones are defeated by it. */
  defeat(enemy: Enemy): void;
  /** A vampire has drained the hunter: the hunter waits for the heroine to defeat it. */
  onDrained(hunter: Hunter): void;
  onRescued(hunter: Hunter): void;
}

interface Clove {
  sprite: Phaser.GameObjects.Sprite;
  target: Enemy;
  fromX: number;
  fromY: number;
  time: number;
}

/** Łowca: a resident with garlic who walks about and throws it at vampires. Bitten, he greys and sits until saved. */
export class Hunter {
  readonly object: SimpleObject;
  readonly sprite: Phaser.GameObjects.Sprite;
  /** The vampire that drained him; defeating it gives him back his colour. */
  drainedBy: Enemy | null = null;
  private readonly scene: Phaser.Scene;
  private readonly host: HunterHost;
  private readonly canStand: (x: number, y: number) => boolean;
  private readonly patrol = new Patrol(HUNTER.walk, Math.random);
  private throwLeft: number = HUNTER.throwEvery;
  private cloves: Clove[] = [];

  constructor(scene: Phaser.Scene, area: Area, object: SimpleObject, host: HunterHost) {
    this.scene = scene;
    this.object = object;
    this.host = host;
    this.canStand = walkable(area, 'vampire');
    this.patrol.start(object.x);
    this.sprite = scene.add.sprite(object.x, object.y, 'npc-hunter').setOrigin(0.5, 1);
    const idle = animationKey('npc-hunter', 'idle');
    if (scene.anims.exists(idle)) this.sprite.play(idle);
  }

  get box(): Box {
    const { width, height } = OBJECTS.hunter;
    return boxAt(this.sprite.x, this.sprite.y, width, height);
  }

  get drained(): boolean {
    return this.drainedBy !== null;
  }

  step(deltaMs: number, enemies: readonly Enemy[]): void {
    this.fly(deltaMs);
    if (this.drained) {
      // Defeated some other way, e.g. fallen into a hole: he is free all the same.
      if (!this.drainedBy!.active) this.rescue();
      return;
    }
    const biter = enemies.find((enemy) => enemy.harmful && enemy.enemyType !== 'boss' && enemy.enemyType !== 'arena' && overlaps(enemy.hitbox, this.box));
    if (biter) {
      this.drain(biter);
      return;
    }
    if (this.patrol.update(deltaMs, (x) => this.canStand(x, this.sprite.y))) this.sprite.setFlipX(this.patrol.direction < 0);
    this.sprite.setX(this.patrol.x);
    this.throwLeft -= deltaMs;
    if (this.throwLeft > 0) return;
    const target = this.nearest(enemies);
    if (!target) return;
    this.throwLeft = HUNTER.throwEvery;
    this.throwAt(target);
  }

  /** The vampire he was waiting for has been defeated. */
  rescue(): void {
    if (!this.drained) return;
    this.drainedBy = null;
    this.sprite.clearTint().setAngle(0).setY(this.object.y);
    this.patrol.start(this.sprite.x);
    this.host.onRescued(this);
  }

  destroy(): void {
    for (const { sprite } of this.cloves) sprite.destroy();
    this.sprite.destroy();
  }

  private drain(biter: Enemy): void {
    this.drainedBy = biter;
    emitSound(this.scene, 'bite');
    // Grey, sitting on the ground.
    this.sprite.setTint(GREY).setY(this.object.y + 6);
    this.sprite.anims.stop();
    this.host.onDrained(this);
  }

  private nearest(enemies: readonly Enemy[]): Enemy | undefined {
    const { x, y } = this.sprite;
    const { sight } = HUNTER;
    return enemies
      .filter((enemy) => enemy.visible && enemy.enemyType !== 'boss' && enemy.enemyType !== 'arena' && Math.abs(enemy.x - x) < sight.x && Math.abs(enemy.y - y) < sight.y)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  }

  private throwAt(target: Enemy): void {
    const { x, y } = this.sprite;
    this.sprite.setFlipX(target.x < x);
    const sprite = this.scene.add.sprite(x, y - 20, 'garlic').setDepth(2).setScale(0.6);
    this.cloves.push({ sprite, target, fromX: x, fromY: y - 20, time: 0 });
  }

  /** Cloves fly in an arc to where the target is now. */
  private fly(deltaMs: number): void {
    for (const clove of [...this.cloves]) {
      clove.time += deltaMs / 1000;
      const progress = Math.min(1, clove.time / HUNTER.garlicTime);
      const { target } = clove;
      const toY = target.y - 12;
      clove.sprite.setPosition(Phaser.Math.Linear(clove.fromX, target.x, progress), Phaser.Math.Linear(clove.fromY, toY, progress) - Math.sin(progress * Math.PI) * 24);
      clove.sprite.rotation += deltaMs / 80;
      if (progress < 1) continue;
      this.cloves.splice(this.cloves.indexOf(clove), 1);
      crumbs(this.scene, clove.sprite.x, clove.sprite.y);
      clove.sprite.destroy();
      if (!target.active) continue;
      if (target.enemyType === 'vampling' || target.enemyType === 'batling') this.host.defeat(target);
      else target.stunLeft = HUNTER.stunTime;
    }
  }
}

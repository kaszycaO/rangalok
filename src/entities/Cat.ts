import Phaser from 'phaser';
import { CATS, type CatId } from '../config/gameplay';
import { animationKey } from '../core/assets';
import { CatBrain, type Prey } from '../core/cat';
import type { Enemy } from './Enemy';

/** A vampire as a cat sees it. */
export interface EnemyPrey extends Prey {
  enemy: Enemy;
}

/** Kosma or Roma: the sprite of a CatBrain. Nothing hurts a cat. */
export class Cat {
  readonly id: CatId;
  readonly sprite: Phaser.GameObjects.Sprite;
  readonly brain: CatBrain<EnemyPrey>;
  /** In Trytytka's hair: she carries it, see the `tangle` stage. */
  held = false;
  private readonly key: string;
  private heartIn = 0;

  constructor(scene: Phaser.Scene, id: CatId) {
    this.id = id;
    this.key = `cat-${id}`;
    this.brain = new CatBrain(CATS[id], Math.random);
    this.sprite = scene.add.sprite(0, 0, this.key).setOrigin(0.5, 1).setDepth(0.9);
  }

  /** Shows what the brain has done in this frame. */
  show(deltaMs: number): void {
    const { brain, sprite } = this;
    sprite.setVisible(!this.held);
    if (this.held) return;
    sprite.setPosition(Math.round(brain.x), Math.round(brain.y)).setFlipX(brain.facing < 0);
    this.play(brain.mood === 'fury' ? 'fury' : brain.mood === 'rolling' ? 'roll' : brain.leaping || !['follow', 'wait'].includes(brain.mood) ? 'leap' : brain.moving ? 'run' : 'sit');
    // Little hearts as long as the catnip lasts.
    this.heartIn = brain.dullLeft > 0 ? this.heartIn - deltaMs : 0;
    if (brain.dullLeft === 0 || this.heartIn > 0) return;
    this.heartIn = brain.mood === 'rolling' ? 350 : 1100;
    this.heart();
  }

  play(name: string): void {
    this.sprite.play(animationKey(this.key, name), true);
  }

  destroy(): void {
    this.sprite.destroy();
  }

  private heart(): void {
    const { scene } = this.sprite;
    const x = this.sprite.x + (Math.random() * 2 - 1) * 6;
    const y = this.sprite.y - 16;
    const heart = scene.add.container(x, y, [
      scene.add.rectangle(-1, 0, 2, 2, 0xff7fb0),
      scene.add.rectangle(2, 0, 2, 2, 0xff7fb0),
      scene.add.rectangle(0.5, 1.5, 3, 2, 0xff7fb0),
      scene.add.rectangle(0.5, 3, 1, 1, 0xff7fb0),
    ]).setDepth(3);
    scene.tweens.add({ targets: heart, y: y - 14, alpha: 0, duration: 900, onComplete: () => heart.destroy() });
  }
}

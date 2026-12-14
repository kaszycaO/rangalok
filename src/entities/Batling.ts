import Phaser from 'phaser';
import { BATLING } from '../config/gameplay';
import { boxAt, type Box } from '../core/box';
import { OBJECTS } from '../level/objects';
import type { LevelObject } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';

/** Nietoperek: flies back and forth around its spot, waving up and down, and bites at a touch. */
export class Batling extends Enemy {
  private readonly homeX: number;
  private readonly homeY: number;
  private time = Math.random() * 10000;

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y }: LevelObject) {
    super(scene, place, 'batling', x, y, id);
    this.homeX = x;
    this.homeY = y;
    this.animate('fly');
  }

  override get hitbox(): Box {
    const { width, height } = OBJECTS.batling;
    return boxAt(this.x, this.y - 2, width, height);
  }

  /** Too small and too quick to keep out of the light: it puts candles out instead. */
  override get fearsLight(): boolean {
    return false;
  }

  step({ deltaMs }: EnemyContext): void {
    this.time += deltaMs;
    const seconds = this.time / 1000;
    const { range, speed, wave, waveHeight } = BATLING;
    this.setPosition(this.homeX + Math.sin(seconds * speed) * range, this.homeY + Math.sin(seconds * wave) * waveHeight);
    this.setFlipX(Math.cos(seconds * speed) < 0);
  }
}

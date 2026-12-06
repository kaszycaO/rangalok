import Phaser from 'phaser';
import { LIGHT_VAMPIRE } from '../config/gameplay';
import { overlaps, type Box } from '../core/box';
import type { Circle } from '../core/zones';
import { overlapsTerrain, standsOnTerrain } from '../level/terrain';
import type { Area, LevelObject } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';

/** Oświetleniowiec: stands and sweeps the floor with a spotlight. The grey rides on the light, which takes her garlic. */
export class LightVampire extends Enemy {
  private readonly beam: Phaser.GameObjects.Graphics;
  /** Where the middle of the light can go. */
  private readonly from: number;
  private readonly to: number;
  private time: number;

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y }: LevelObject) {
    super(scene, place, 'lightVampire', x, y, id);
    [this.from, this.to] = sweep(place.area, x, y);
    this.time = Math.random() * LIGHT_VAMPIRE.period;
    this.beam = scene.add.graphics().setDepth(1);
    this.animate('idle');
    this.draw();
  }

  /** The middle of the light on the floor. */
  private get spotX(): number {
    const middle = (this.from + this.to) / 2;
    return middle + ((this.to - this.from) / 2) * Math.sin((this.time / LIGHT_VAMPIRE.period) * 2 * Math.PI);
  }

  private get spot(): Box {
    const { width, height } = LIGHT_VAMPIRE.spot;
    return { left: this.spotX - width / 2, right: this.spotX + width / 2, top: this.y - height, bottom: this.y };
  }

  override get extraZones(): Circle[] {
    return [{ x: this.spotX, y: this.y - LIGHT_VAMPIRE.spot.height / 2, radius: LIGHT_VAMPIRE.zone }];
  }

  override drains(heroine: Box): boolean {
    return overlaps(this.spot, heroine);
  }

  step({ deltaMs }: EnemyContext): void {
    this.time += deltaMs;
    this.setFlipX(this.spotX < this.x);
    this.draw();
  }

  private draw(): void {
    const { width } = LIGHT_VAMPIRE.spot;
    const lampX = this.x + (this.flipX ? -6 : 6);
    const lampY = this.y - LIGHT_VAMPIRE.lamp;
    this.beam.clear();
    this.beam.fillStyle(0xfff1a0, 0.22).fillTriangle(lampX, lampY, this.spotX - width / 2, this.y, this.spotX + width / 2, this.y);
    this.beam.fillStyle(0xfff6c0, 0.5).fillEllipse(this.spotX, this.y - 1, width, 6);
  }

  override destroy(fromScene?: boolean): void {
    this.beam.destroy();
    super.destroy(fromScene);
  }
}

/** How far the light goes each way while the floor stays flat and free, up to its range. */
function sweep(area: Area, x: number, y: number): [number, number] {
  const free = (at: number): boolean => standsOnTerrain(area, at, y, 1) && !overlapsTerrain(area, at, y, 1, LIGHT_VAMPIRE.spot.height);
  const reach = (side: -1 | 1): number => {
    let distance = 0;
    while (distance < LIGHT_VAMPIRE.range && free(x + side * (distance + 1))) distance++;
    return x + side * Math.max(0, distance - LIGHT_VAMPIRE.spot.width / 2);
  };
  return [reach(-1), reach(1)];
}

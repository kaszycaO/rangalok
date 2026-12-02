import Phaser from 'phaser';
import { VAMPIRE_MOTHER } from '../config/gameplay';
import { overlaps } from '../core/box';
import { Spawner } from '../core/spawner';
import { OBJECTS } from '../level/objects';
import { areaSize, overlapsTerrain } from '../level/terrain';
import type { Area, LevelObject } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';
import { Vampling } from './Vampling';
import { emitSound } from '../world/effects';

/** Never moves; keeps producing vamplings while the heroine is near. */
export class VampireMother extends Enemy {
  private readonly place: EnemyPlace;
  private readonly area: Area;
  private readonly onSpawn: (vampling: Vampling) => void;
  private readonly spawner = new Spawner(Math.random);
  private children: Vampling[] = [];

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y }: LevelObject, onSpawn: (vampling: Vampling) => void) {
    super(scene, place, 'vampireMother', x, y, id);
    this.place = place;
    this.area = place.area;
    this.onSpawn = onSpawn;
    this.animate('idle');
  }

  step({ deltaMs, heroineX, view }: EnemyContext): void {
    const margin = VAMPIRE_MOTHER.activeMargin;
    const active = overlaps(this.hitbox, {
      left: view.left - margin,
      right: view.right + margin,
      top: view.top - margin,
      bottom: view.bottom + margin,
    });
    this.children = this.children.filter((child) => child.active);
    if (!this.spawner.update(deltaMs, active, this.children.length)) return;
    const child = new Vampling(this.scene, this.place, this.spawnX(heroineX), this.y, null);
    this.children.push(child);
    emitSound(this.scene, 'spawn');
    this.onSpawn(child);
  }

  /** Beside her on the heroine's side when there is room, otherwise in front of her. */
  private spawnX(heroineX: number): number {
    const { width, height } = OBJECTS.vampling;
    const distance = OBJECTS.vampireMother.width / 2 + width / 2;
    const side = heroineX < this.x ? -1 : 1;
    const worldWidth = areaSize(this.area).width;
    for (const x of [this.x + side * distance, this.x - side * distance]) {
      const inside = x - width / 2 >= 0 && x + width / 2 <= worldWidth;
      if (inside && !overlapsTerrain(this.area, x, this.y, width, height)) return x;
    }
    return this.x;
  }
}

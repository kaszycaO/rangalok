import Phaser from 'phaser';
import { VAMPIRE } from '../config/gameplay';
import { boxAt, overlaps, type Box } from '../core/box';
import { Patrol } from '../core/patrol';
import { VampireBrain } from '../core/vampireBrain';
import { OBJECTS } from '../level/objects';
import { areaSize, overlapsTerrain, standsOnTerrain } from '../level/terrain';
import type { Area, Point, VampireObject } from '../level/types';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';
import { emitSound } from '../world/effects';

/** Where a walking vampire of this type may stand: on terrain, inside the area, not in a wall or an easel. */
export function walkable(area: Area, type: 'vampire' | 'hedgeVampire'): (x: number, y: number) => boolean {
  const easels = area.objects
    .filter((object) => object.type === 'easel')
    .map((easel) => boxAt(easel.x, easel.y, OBJECTS.easel.width, OBJECTS.easel.height));
  const { width, height } = OBJECTS[type];
  return (x, y) => {
    const box = boxAt(x, y, width, height);
    return (
      box.left >= 0 &&
      box.right <= areaSize(area).width &&
      standsOnTerrain(area, x, y, width) &&
      !overlapsTerrain(area, x, y, width, height) &&
      !easels.some((easel) => overlaps(easel, box))
    );
  };
}

/** Walks around its spot, then flies as a harmless bat to another landing point. */
export class Vampire extends Enemy {
  private readonly spots: Point[];
  private readonly canStand: (x: number, y: number) => boolean;
  private readonly brain: VampireBrain;
  private readonly patrol = new Patrol(VAMPIRE.walk, Math.random);
  private landed = 0;

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y, landingPoints }: VampireObject) {
    super(scene, place, 'vampire', x, y, id);
    this.canStand = walkable(place.area, 'vampire');
    this.patrol.start(x);
    this.spots = [{ x, y }, ...landingPoints];
    this.brain = new VampireBrain(this.spots.length, Math.random, () => emitSound(scene, 'bat'));
  }

  get isBat(): boolean {
    return this.brain.phase === 'flying';
  }

  override get hitbox(): Box {
    const { width, height } = VAMPIRE.bat;
    // The bat is drawn around the middle of its frame.
    return this.isBat ? boxAt(this.x, this.y - this.height / 2 + height / 2, width, height) : super.hitbox;
  }

  override get harmful(): boolean {
    return !this.isBat;
  }

  override scare(): void {
    this.brain.flee();
  }

  step({ deltaMs, heroineX, view }: EnemyContext): void {
    this.brain.update(deltaMs, overlaps(this.hitbox, view));
    const { phase, spot, target, flightProgress } = this.brain;
    if (spot !== this.landed) {
      this.landed = spot;
      this.patrol.start(this.spots[spot]!.x);
    }
    const { y } = this.spots[spot]!;
    let walking = false;
    if (phase === 'flying') {
      const to = this.spots[target]!;
      this.setPosition(
        Phaser.Math.Linear(this.patrol.x, to.x, flightProgress),
        Phaser.Math.Linear(y, to.y, flightProgress) - Math.sin(flightProgress * Math.PI) * VAMPIRE.flightArc,
      );
      this.setFlipX(to.x < this.patrol.x);
    } else {
      walking = phase === 'standing' && this.patrol.update(deltaMs, (x) => this.canStand(x, y));
      this.setPosition(this.patrol.x, y);
      this.setFlipX(walking ? this.patrol.direction < 0 : heroineX < this.x);
    }
    const animation = phase === 'flying' ? 'bat' : phase === 'warning' ? 'warning' : walking ? 'walk' : 'idle';
    this.animate(animation);
  }
}

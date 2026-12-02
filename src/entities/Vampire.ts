import Phaser from 'phaser';
import { VAMPIRE } from '../config/gameplay';
import { animationKey } from '../core/assets';
import { boxAt, overlaps, type Box } from '../core/box';
import { VampireBrain } from '../core/vampireBrain';
import type { Point, VampireObject } from '../level/types';
import { Enemy, type EnemyContext } from './Enemy';
import { emitSound } from '../world/effects';

/** Stands still, then flies as a harmless bat to another landing point. */
export class Vampire extends Enemy {
  private readonly spots: Point[];
  private readonly brain: VampireBrain;

  constructor(scene: Phaser.Scene, { id, x, y, landingPoints }: VampireObject) {
    super(scene, 'vampire', x, y, id);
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

  step({ deltaMs, heroineX, view }: EnemyContext): void {
    this.brain.update(deltaMs, overlaps(this.hitbox, view));
    const { phase, spot, target, flightProgress } = this.brain;
    const from = this.spots[spot]!;
    if (phase === 'flying') {
      const to = this.spots[target]!;
      this.setPosition(
        Phaser.Math.Linear(from.x, to.x, flightProgress),
        Phaser.Math.Linear(from.y, to.y, flightProgress) - Math.sin(flightProgress * Math.PI) * VAMPIRE.flightArc,
      );
      this.setFlipX(to.x < from.x);
    } else {
      this.setPosition(from.x, from.y);
      this.setFlipX(heroineX < this.x);
    }
    const animation = phase === 'flying' ? 'bat' : phase === 'warning' ? 'warning' : 'idle';
    this.play(animationKey('vampire', animation), true);
  }
}

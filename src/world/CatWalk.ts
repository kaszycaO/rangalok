import type Phaser from 'phaser';
import { CAT, CATS, TILE, type CatId } from '../config/gameplay';
import { Trail, type Spot } from '../core/cat';
import { Cat, type EnemyPrey } from '../entities/Cat';
import type { Enemy } from '../entities/Enemy';
import { overlapsTerrain, standsOnTerrain } from '../level/terrain';
import type { AreaWorld } from './AreaWorld';
import { crumbs, emitSound } from './effects';

/** Vampires no cat jumps at: bosses, and a Dybuk, which only the breath reaches. */
const SPARED: readonly string[] = ['boss', 'arena', 'dybuk'];
const SMALL: readonly string[] = ['vampling', 'batling'];

export interface CatWalkHooks {
  /** Kosma has a fury. */
  onFury(): void;
  /** The cats have found catnip. */
  onCatnip(): void;
}

/** Kosma and Roma in one area, behind the heroine. */
export class CatWalk {
  private readonly scene: Phaser.Scene;
  private readonly world: AreaWorld;
  private readonly hooks: CatWalkHooks;
  private readonly trail = new Trail();
  private readonly cats: Cat[];
  private readonly prey = new Map<Enemy, EnemyPrey>();

  constructor(scene: Phaser.Scene, world: AreaWorld, start: Spot, hooks: CatWalkHooks) {
    this.scene = scene;
    this.world = world;
    this.hooks = hooks;
    this.trail.start(start);
    this.cats = (Object.keys(CATS) as CatId[]).map((id) => new Cat(scene, id));
    for (const cat of this.cats) {
      cat.brain.start(start);
      cat.show(0);
    }
  }

  cat(id: CatId): Cat {
    return this.cats.find((one) => one.id === id)!;
  }

  /** Read by end-to-end tests. */
  get state(): { id: CatId; x: number; y: number; mood: string; dull: boolean; held: boolean }[] {
    return this.cats.map(({ id, held, brain: { x, y, mood, dullLeft } }) => ({ id, x, y, mood, dull: dullLeft > 0, held }));
  }

  /** A mini-boss is hers alone: the cats sit down inside the arena, at the wall she came from, and look. */
  waitAt({ left, right }: { left: number; right: number }, floor: number, heroineX: number): void {
    const fromLeft = heroineX < (left + right) / 2;
    this.cats.forEach(({ brain }, index) => {
      // Kosma nearer to the fight.
      const away = CAT.edge + (this.cats.length - 1 - index) * CAT.apart;
      brain.waitAt({ x: fromLeft ? left + away : right - away, y: floor, facing: fromLeft ? 1 : -1 });
    });
  }

  /** The fight is over: they walk after her again. */
  release(): void {
    for (const { brain } of this.cats) brain.release();
  }

  step(deltaMs: number, heroine: Spot, onGround: boolean): void {
    this.trail.add(heroine.x, heroine.y, onGround);
    const view = {
      deltaMs,
      heroineX: heroine.x,
      trail: this.trail,
      prey: this.lookAround(),
      catnip: this.world.freshCatnip,
      clear: (from: Spot, to: Spot) => this.clear(from, to),
      canStand: (x: number, y: number) => this.canStand(x, y),
    };
    for (const cat of this.cats) {
      if (cat.held) continue;
      const other = this.cats.find((one) => one !== cat);
      const { hit, fury, sniffed } = cat.brain.step(view, other?.brain.chased ?? null);
      for (const { enemy } of hit) this.strike(enemy);
      if (fury) this.hooks.onFury();
      // The first to come eats it; the other has just as much of it.
      if (sniffed && this.world.eatCatnip(sniffed)) this.hooks.onCatnip();
      cat.show(deltaMs);
    }
    this.trail.forget(Math.min(...this.cats.map(({ brain }) => brain.progress)));
  }

  destroy(): void {
    for (const cat of this.cats) cat.destroy();
  }

  /** The same object for the same vampire, so that a cat keeps after it while it moves. */
  private lookAround(): EnemyPrey[] {
    const enemies = this.world.enemies.filter((enemy) => enemy.visible && !SPARED.includes(enemy.enemyType));
    for (const enemy of this.prey.keys()) if (!enemies.includes(enemy)) this.prey.delete(enemy);
    return enemies.map((enemy) => {
      const known = this.prey.get(enemy) ?? { enemy, x: 0, y: 0, small: SMALL.includes(enemy.enemyType), dazed: false };
      this.prey.set(enemy, known);
      return Object.assign(known, { x: enemy.x, y: enemy.y, dazed: enemy.stunLeft > 0 });
    });
  }

  private strike(enemy: Enemy): void {
    // Beaten meanwhile, e.g. by her breath.
    if (!enemy.active) return;
    if (SMALL.includes(enemy.enemyType)) {
      this.world.defeat(enemy);
      return;
    }
    enemy.stunLeft = CAT.stunTime;
    crumbs(this.scene, enemy.x, enemy.y - 20);
    emitSound(this.scene, 'crunch');
  }

  /** Terrain and grey blocks both stop a cat. */
  private clear(from: Spot, to: Spot): boolean {
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (TILE / 2));
    for (let i = 0; i <= steps; i++) {
      const part = steps === 0 ? 0 : i / steps;
      if (this.world.solidAt(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part - CAT.body.height)) return false;
    }
    return true;
  }

  private canStand(x: number, y: number): boolean {
    const { area } = this.world;
    const { width, height } = CAT.body;
    const side = width / 2;
    return standsOnTerrain(area, x, y, width) && !overlapsTerrain(area, x, y, width, height) && ![-side, side].some((dx) => this.world.solidAt(x + dx, y - 2));
  }
}

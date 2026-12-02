import Phaser from 'phaser';
import { BOSS, HEROINE } from '../config/gameplay';
import { overlaps, boxAt, type Box } from '../core/box';
import type { Boss, BossHost } from '../entities/Boss';
import { Vampling } from '../entities/Vampling';
import type { AreaWorld } from './AreaWorld';
import { crumbs, emitSound } from './effects';

interface Folder {
  sprite: Phaser.GameObjects.Sprite;
  velocityX: number;
  velocityY: number;
}

export interface FightHooks {
  /** A flash has just gone off. */
  onFlash(): void;
  onAttack(): void;
}

/** What flies and walks around a boss. */
export class BossFight implements BossHost {
  readonly boss: Boss;
  private readonly scene: Phaser.Scene;
  private readonly world: AreaWorld;
  private readonly hooks: FightHooks;
  private folders: Folder[] = [];
  private helpers: Vampling[] = [];
  private heroine = { x: 0, y: 0 };

  constructor(scene: Phaser.Scene, world: AreaWorld, boss: Boss, hooks: FightHooks) {
    this.scene = scene;
    this.world = world;
    this.boss = boss;
    this.hooks = hooks;
    boss.host = this;
  }

  step(deltaMs: number, heroine: { x: number; y: number }): void {
    this.heroine = heroine;
    const seconds = deltaMs / 1000;
    for (const folder of [...this.folders]) {
      const { sprite } = folder;
      folder.velocityY += BOSS.folderGravity * seconds;
      sprite.x += folder.velocityX * seconds;
      sprite.y += folder.velocityY * seconds;
      sprite.rotation += seconds * 7 * Math.sign(folder.velocityX || 1);
      if (sprite.y >= this.boss.object.y - 4) this.drop(folder);
    }
  }

  touches(heroine: Box): boolean {
    return this.folders.some(({ sprite }) => overlaps(boxAt(sprite.x, sprite.y + 5, 10, 10), heroine));
  }

  /** The breath blows folders away. */
  blow(area: Box): void {
    for (const folder of [...this.folders]) if (overlaps(boxAt(folder.sprite.x, folder.sprite.y + 5, 10, 10), area)) this.drop(folder);
  }

  /** Nothing is left of the fight. */
  clear(): void {
    for (const folder of [...this.folders]) this.drop(folder);
    for (const helper of this.helpers) if (helper.active) this.world.defeat(helper);
    this.helpers = [];
  }

  onThrow(boss: Boss): void {
    const x = boss.x;
    const y = boss.y - 34;
    const time = BOSS.folderTime;
    const sprite = this.scene.add.sprite(x, y, 'folder').setDepth(2);
    const toY = this.heroine.y - HEROINE.body.height / 2;
    this.folders.push({
      sprite,
      velocityX: (this.heroine.x - x) / time,
      velocityY: (toY - y) / time - (BOSS.folderGravity * time) / 2,
    });
    emitSound(this.scene, 'page');
  }

  onSummon(boss: Boss): void {
    this.helpers = this.helpers.filter(({ active }) => active);
    if (this.helpers.length >= BOSS.helpers) return;
    // Towards the heroine, where there is always room.
    const x = boss.x + (this.heroine.x < boss.x ? -1 : 1) * BOSS.helperDistance;
    const { left, right } = boss.arena;
    this.helpers.push(this.world.spawnVampling(Phaser.Math.Clamp(x, left + BOSS.margin, right - BOSS.margin), boss.object.y));
    emitSound(this.scene, 'spawn');
  }

  onFlash(): void {
    this.hooks.onFlash();
  }

  onAttack(): void {
    this.hooks.onAttack();
  }

  private drop(folder: Folder): void {
    this.folders.splice(this.folders.indexOf(folder), 1);
    crumbs(this.scene, folder.sprite.x, folder.sprite.y - 6);
    folder.sprite.destroy();
  }
}

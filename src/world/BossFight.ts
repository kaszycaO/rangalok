import Phaser from 'phaser';
import { BOSS, HEROINE } from '../config/gameplay';
import { overlaps, boxAt, touchesCircle, type Box } from '../core/box';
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
  onBurst(): void;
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
  /** The burst: an outline of its reach that fills up, then a flash. */
  private readonly reach: Phaser.GameObjects.Arc;
  private readonly charge: Phaser.GameObjects.Arc;

  constructor(scene: Phaser.Scene, world: AreaWorld, boss: Boss, hooks: FightHooks) {
    this.scene = scene;
    this.world = world;
    this.boss = boss;
    this.hooks = hooks;
    boss.host = this;
    const { radius } = BOSS.burst;
    this.reach = scene.add.circle(0, 0, radius).setStrokeStyle(2, 0xff5a6e).setDepth(2).setVisible(false);
    this.charge = scene.add.circle(0, 0, radius, 0xe0122f, 0.35).setDepth(2).setVisible(false);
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
    this.showBurst();
  }

  private showBurst(): void {
    const { boss, reach, charge } = this;
    const bursting = boss.fighting && boss.move === 'burst';
    const shown = bursting || (boss.fighting && boss.move === 'burstWarning');
    for (const circle of [reach, charge]) circle.setVisible(shown).setPosition(boss.x, boss.object.y - BOSS.burst.height);
    if (!shown) return;
    charge.setScale(bursting ? 1 : Math.max(0.05, boss.progress)).setAlpha(bursting ? 1 - boss.progress * 0.6 : 0.8);
    charge.setFillStyle(bursting ? 0xff3b55 : 0xe0122f, bursting ? 0.7 : 0.35);
  }

  touches(heroine: Box): boolean {
    const { boss } = this;
    const { radius, height } = BOSS.burst;
    if (boss.fighting && boss.move === 'burst' && touchesCircle(heroine, boss.x, boss.object.y - height, radius)) return true;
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
    this.showBurst();
  }

  destroy(): void {
    for (const { sprite } of this.folders) sprite.destroy();
    this.folders = [];
    this.reach.destroy();
    this.charge.destroy();
  }

  onBurst(): void {
    emitSound(this.scene, 'slam');
    this.hooks.onBurst();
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
    const { left, right } = boss.arena;
    const places = BOSS.helperPlaces
      .map((offset) => boss.x + offset)
      .filter((x) => x > left + BOSS.margin && x < right - BOSS.margin && Math.abs(x - this.heroine.x) > BOSS.helperGap);
    const count = Math.min(BOSS.helpers, BOSS.maxHelpers - this.helpers.length);
    for (const x of places.slice(0, count)) this.helpers.push(this.world.spawnVampling(x, boss.object.y));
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

import Phaser from 'phaser';
import { BOSS, HEROINE } from '../config/gameplay';
import { overlaps, boxAt, touchesCircle, type Box } from '../core/box';
import type { Boss, BossHost } from '../entities/Boss';
import { Vampling } from '../entities/Vampling';
import type { AreaWorld } from './AreaWorld';
import { crumbs, emitSound } from './effects';

interface Folder {
  sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle;
  velocityX: number;
  velocityY: number;
  /** A brush sticks in the ground for a while; a joke carries its words. */
  kind: 'folder' | 'brush' | 'joke';
  label?: Phaser.GameObjects.Text;
}

/** A wave of a scream along the ground. */
interface Wave {
  shape: Phaser.GameObjects.Ellipse;
  direction: -1 | 1;
}

const WAVE = { speed: 150, width: 10, height: 12 } as const;
const STUCK_TIME = 2000;

export interface FightHooks {
  /** A flash has just gone off. */
  onFlash(): void;
  onAttack(): void;
  onBurst(): void;
  /** A joke to throw, for a boss that throws jokes. */
  joke?(): string;
}

/** What flies and walks around a boss. */
export class BossFight implements BossHost {
  readonly boss: Boss;
  private readonly scene: Phaser.Scene;
  private readonly world: AreaWorld;
  private readonly hooks: FightHooks;
  private folders: Folder[] = [];
  private waves: Wave[] = [];
  private stuck: Phaser.GameObjects.Sprite[] = [];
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
      folder.label?.setPosition(sprite.x, sprite.y - 10);
      if (sprite.y >= this.boss.object.y - 4) this.drop(folder, true);
    }
    const { left, right } = this.boss.arena;
    for (const wave of [...this.waves]) {
      wave.shape.x += wave.direction * WAVE.speed * seconds;
      if (wave.shape.x < left || wave.shape.x > right || !this.boss.fighting) {
        this.waves.splice(this.waves.indexOf(wave), 1);
        wave.shape.destroy();
      }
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
    const whip = boss.whip;
    if (whip && overlaps(whip, heroine)) return true;
    if (this.waves.some(({ shape }) => overlaps(boxAt(shape.x, boss.object.y, WAVE.width, WAVE.height), heroine))) return true;
    return this.folders.some(({ sprite }) => overlaps(boxAt(sprite.x, sprite.y + 5, 10, 10), heroine));
  }

  /** The breath blows folders away. */
  blow(area: Box): void {
    for (const folder of [...this.folders]) if (overlaps(boxAt(folder.sprite.x, folder.sprite.y + 5, 10, 10), area)) this.drop(folder);
  }

  /** Nothing is left of the fight. */
  clear(): void {
    for (const folder of [...this.folders]) this.drop(folder);
    for (const { shape } of this.waves) shape.destroy();
    this.waves = [];
    for (const brush of this.stuck) brush.destroy();
    this.stuck = [];
    for (const helper of this.helpers) if (helper.active) this.world.defeat(helper);
    this.helpers = [];
    this.showBurst();
  }

  destroy(): void {
    for (const { sprite, label } of this.folders) {
      sprite.destroy();
      label?.destroy();
    }
    this.folders = [];
    for (const { shape } of this.waves) shape.destroy();
    this.waves = [];
    for (const brush of this.stuck) brush.destroy();
    this.stuck = [];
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
    const kind = boss.bossId === 'ruti' ? 'joke' : boss.bossId === 'trytytka' ? 'brush' : 'folder';
    // Brushes fall in a fan around her: one can walk under the arc or between them.
    const spread = kind === 'brush' ? [-28, 0, 28][this.folders.length % 3]! : 0;
    const toX = this.heroine.x + spread;
    const toY = this.heroine.y - HEROINE.body.height / 2;
    const sprite =
      kind === 'joke'
        ? this.scene.add.rectangle(x, y, 10, 7, 0xe8d3a0).setStrokeStyle(1, 0x8a6a3a).setDepth(2)
        : this.scene.add.sprite(x, y, kind === 'brush' && this.scene.textures.exists('trytytka-brush') ? 'trytytka-brush' : 'folder').setDepth(2);
    const words = kind === 'joke' ? this.hooks.joke?.() : undefined;
    const label = words
      ? this.scene.add.text(x, y - 10, words, { fontFamily: 'system-ui, sans-serif', fontSize: '8px', color: '#ffd23f', stroke: '#3a0f35', strokeThickness: 2 }).setOrigin(0.5, 1).setDepth(3).setResolution(4)
      : undefined;
    this.folders.push({
      sprite,
      kind,
      label,
      velocityX: (toX - x) / time,
      velocityY: (toY - y) / time - (BOSS.folderGravity * time) / 2,
    });
    emitSound(this.scene, kind === 'joke' ? 'laugh' : 'page');
  }

  /** Two waves along the ground, one each way: jump over them. */
  onScream(boss: Boss): void {
    emitSound(this.scene, 'slam');
    for (const direction of [-1, 1] as const) {
      const shape = this.scene.add.ellipse(boss.x + direction * 14, boss.object.y - WAVE.height / 2, WAVE.width, WAVE.height, 0xc9b6ff, 0.75).setStrokeStyle(1, 0xffffff).setDepth(2);
      this.waves.push({ shape, direction });
    }
    this.hooks.onBurst();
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

  private drop(folder: Folder, landed = false): void {
    this.folders.splice(this.folders.indexOf(folder), 1);
    folder.label?.destroy();
    const { sprite } = folder;
    if (landed && folder.kind === 'brush' && sprite instanceof Phaser.GameObjects.Sprite) {
      // Stuck in the ground, harmless, for a while.
      sprite.setY(this.boss.object.y - 3).setRotation(Math.sign(folder.velocityX || 1) * 0.6);
      sprite.anims.stop();
      this.stuck.push(sprite);
      this.scene.time.delayedCall(STUCK_TIME, () => {
        this.stuck = this.stuck.filter((one) => one !== sprite);
        sprite.destroy();
      });
      return;
    }
    crumbs(this.scene, sprite.x, sprite.y - 6);
    sprite.destroy();
  }
}

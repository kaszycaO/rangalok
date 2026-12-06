import Phaser from 'phaser';
import { BOSS, CLERK_VAMPIRE, HEROINE, TILE } from '../config/gameplay';
import { boxAt, overlaps, type Box } from '../core/box';
import { Thrower } from '../core/thrower';
import { areaSize, isSolid } from '../level/terrain';
import type { Area, LevelObject } from '../level/types';
import { crumbs, emitSound } from '../world/effects';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';

interface Folder {
  sprite: Phaser.GameObjects.Sprite;
  velocityX: number;
  velocityY: number;
}

const folderBox = ({ x, y }: Phaser.GameObjects.Sprite): Box => boxAt(x, y + 5, 10, 10);

/** Urzędnik: stands and, after a gesture, throws a folder at the heroine like Izabela. */
export class ClerkVampire extends Enemy {
  private readonly area: Area;
  private readonly thrower = new Thrower(Math.random);
  private folders: Folder[] = [];

  constructor(scene: Phaser.Scene, place: EnemyPlace, { id, x, y }: LevelObject) {
    super(scene, place, 'clerkVampire', x, y, id);
    this.area = place.area;
    this.animate('idle');
  }

  override touches(heroine: Box): boolean {
    return this.folders.some(({ sprite }) => overlaps(folderBox(sprite), heroine));
  }

  override blow(area: Box): void {
    for (const folder of [...this.folders]) if (overlaps(folderBox(folder.sprite), area)) this.drop(folder);
  }

  step({ deltaMs, heroineX, heroineY }: EnemyContext): void {
    const { sight } = CLERK_VAMPIRE;
    const sees = Math.abs(heroineX - this.x) < sight.x && Math.abs(heroineY - this.y) < sight.y;
    if (this.thrower.update(deltaMs, sees)) this.throw(heroineX, heroineY);
    this.setFlipX(heroineX < this.x);
    this.animate(this.thrower.phase === 'warning' ? 'throw' : 'idle');
    this.fly(deltaMs / 1000);
  }

  private throw(heroineX: number, heroineY: number): void {
    const x = this.x;
    const y = this.y - CLERK_VAMPIRE.hand;
    const time = CLERK_VAMPIRE.folderTime;
    const toY = heroineY - HEROINE.body.height / 2;
    this.folders.push({
      sprite: this.scene.add.sprite(x, y, 'folder').setDepth(2),
      velocityX: (heroineX - x) / time,
      velocityY: (toY - y) / time - (BOSS.folderGravity * time) / 2,
    });
    emitSound(this.scene, 'page');
  }

  /** Its folders go with it when it is defeated, see destroy. */
  private fly(seconds: number): void {
    const bottom = areaSize(this.area).height;
    for (const folder of [...this.folders]) {
      const { sprite } = folder;
      folder.velocityY += BOSS.folderGravity * seconds;
      sprite.x += folder.velocityX * seconds;
      sprite.y += folder.velocityY * seconds;
      sprite.rotation += seconds * 7 * Math.sign(folder.velocityX || 1);
      const landed = isSolid(this.area, Math.floor(sprite.x / TILE), Math.floor((sprite.y + 8) / TILE));
      if (landed || sprite.y > bottom) this.drop(folder);
    }
  }

  private drop(folder: Folder): void {
    this.folders.splice(this.folders.indexOf(folder), 1);
    crumbs(this.scene, folder.sprite.x, folder.sprite.y - 6);
    folder.sprite.destroy();
  }

  override destroy(fromScene?: boolean): void {
    for (const { sprite } of this.folders) sprite.destroy();
    this.folders = [];
    super.destroy(fromScene);
  }
}

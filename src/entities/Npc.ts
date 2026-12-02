import Phaser from 'phaser';
import { animationKey } from '../core/assets';
import { coloredSprite, npcSprite } from '../level/objects';
import type { NpcObject } from '../level/types';

const MARK_HEIGHT = 34;

/** Someone a scene can move. */
export interface Actor {
  readonly sprite: Phaser.GameObjects.Sprite;
  present: boolean;
  regainColor?(): void;
}

/** Someone to talk to. A mark hangs above those with something new to say. */
export class Npc implements Actor {
  readonly object: NpcObject;
  readonly sprite: Phaser.GameObjects.Sprite;
  /** False once the character has left in a scene. */
  present = true;
  private readonly mark: Phaser.GameObjects.Sprite;

  constructor(scene: Phaser.Scene, object: NpcObject, colored: boolean) {
    this.object = object;
    const { x, y, characterId } = object;
    this.sprite = scene.add.sprite(x, y, npcSprite(characterId)).setOrigin(0.5, 1);
    this.dress(npcSprite(characterId));
    if (colored) this.regainColor();
    this.mark = scene.add.sprite(x, y - MARK_HEIGHT, 'mark').setOrigin(0.5, 1);
    this.mark.play(animationKey('mark', 'loop'));
  }

  step(heroineX: number, hasNews: boolean): void {
    this.sprite.setFlipX(heroineX < this.object.x);
    this.mark.setVisible(hasNews && this.sprite.visible);
  }

  regainColor(): void {
    const key = coloredSprite(npcSprite(this.object.characterId));
    if (this.sprite.scene.textures.exists(key)) this.dress(key);
  }

  private dress(key: string): void {
    const { anims } = this.sprite.scene;
    this.sprite.setTexture(key, 0);
    if (anims.exists(animationKey(key, 'idle'))) this.sprite.play(animationKey(key, 'idle'));
  }

  destroy(): void {
    this.sprite.destroy();
    this.mark.destroy();
  }
}

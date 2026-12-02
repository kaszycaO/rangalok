import Phaser from 'phaser';
import { animationKey } from '../core/assets';
import { npcSprite } from '../level/objects';
import type { NpcObject } from '../level/types';

const MARK_HEIGHT = 34;

/** Someone to talk to. A mark hangs above those with something new to say. */
export class Npc {
  readonly object: NpcObject;
  readonly sprite: Phaser.GameObjects.Sprite;
  /** False once the character has left in a scene. */
  present = true;
  private readonly mark: Phaser.GameObjects.Sprite;

  constructor(scene: Phaser.Scene, object: NpcObject) {
    this.object = object;
    const { x, y, characterId } = object;
    const key = npcSprite(characterId);
    this.sprite = scene.add.sprite(x, y, key).setOrigin(0.5, 1);
    const idle = animationKey(key, 'idle');
    if (scene.anims.exists(idle)) this.sprite.play(idle);
    this.mark = scene.add.sprite(x, y - MARK_HEIGHT, 'mark').setOrigin(0.5, 1);
    this.mark.play(animationKey('mark', 'loop'));
  }

  step(heroineX: number, hasNews: boolean): void {
    this.sprite.setFlipX(heroineX < this.object.x);
    this.mark.setVisible(hasNews && this.sprite.visible);
  }

  destroy(): void {
    this.sprite.destroy();
    this.mark.destroy();
  }
}

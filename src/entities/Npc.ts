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

  /** Which of the character's looks it wears, e.g. `mask`; see Character.looks. */
  look: string | undefined;
  private base: string;
  private colored = false;

  constructor(scene: Phaser.Scene, object: NpcObject, colored: boolean, look?: string) {
    this.object = object;
    const { x, y } = object;
    this.look = look;
    this.base = this.keyOf(scene, look);
    this.sprite = scene.add.sprite(x, y, this.base).setOrigin(0.5, 1);
    this.dress(this.base);
    if (colored) this.regainColor();
    this.mark = scene.add.sprite(x, y - MARK_HEIGHT, 'mark').setOrigin(0.5, 1);
    this.mark.play(animationKey('mark', 'loop'));
  }

  step(heroineX: number, hasNews: boolean): void {
    this.sprite.setFlipX(heroineX < this.object.x);
    this.mark.setVisible(hasNews && this.sprite.visible);
  }

  regainColor(): void {
    this.colored = true;
    const key = coloredSprite(this.base);
    if (this.sprite.scene.textures.exists(key)) this.dress(key);
  }

  /** Another look in the middle of a scene, e.g. when the mask falls. */
  wear(look: string | undefined): void {
    this.look = look;
    this.base = this.keyOf(this.sprite.scene, look);
    this.dress(this.base);
    if (this.colored) this.regainColor();
  }

  /** `npc-<character>-<look>` where it is drawn, else the plain sheet. */
  private keyOf(scene: Phaser.Scene, look: string | undefined): string {
    const plain = npcSprite(this.object.characterId);
    return look !== undefined && scene.textures.exists(`${plain}-${look}`) ? `${plain}-${look}` : plain;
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

import type Phaser from 'phaser';
import { animationKey } from '../core/assets';
import { coloredSprite, npcSprite } from '../level/objects';
import { PIGMENTS, pigmentBurst } from './effects';

const FRIENDS: readonly [id: string, offset: number][] = [['dadi', -44], ['chotu', 40], ['director', 80]];
const RESIDENTS: readonly [id: string, offset: number][] = [['resident-1', -84], ['resident-2', -122], ['resident-3', 118]];
const HOP_TIME = 260;

/** The festival of colours at the end of the chapter. */
export class Holi {
  private readonly scene: Phaser.Scene;
  private readonly dancers: Phaser.GameObjects.Sprite[] = [];

  /** `standing`: a character already there, who dances where they stand instead of coming twice. */
  constructor(scene: Phaser.Scene, x: number, y: number, grand: boolean, roomWidth: number, standing: (characterId: string) => Phaser.GameObjects.Sprite | undefined = () => undefined) {
    this.scene = scene;
    const guests = grand ? [...FRIENDS, ...RESIDENTS] : FRIENDS;
    for (const [id, offset] of guests) {
      const there = standing(id);
      if (there) {
        this.dancers.push(there);
        continue;
      }
      const wanted = coloredSprite(npcSprite(id));
      const key = scene.textures.exists(wanted) ? wanted : npcSprite(id);
      const to = Math.min(roomWidth - 16, Math.max(16, x + offset));
      const dancer = scene.add.sprite(to + Math.sign(offset) * 90, y, key).setOrigin(0.5, 1).setFlipX(offset > 0).setAlpha(0);
      if (scene.anims.exists(animationKey(key, 'idle'))) dancer.play(animationKey(key, 'idle'));
      scene.tweens.add({ targets: dancer, x: to, alpha: { value: 1, duration: 250 }, duration: 900 });
      this.dancers.push(dancer);
    }
  }

  /** Powder falls from above for the given time. */
  rain(view: { x: number; y: number; width: number; height: number }, time: number, density: number): void {
    const count = Math.round((time / 1000) * density);
    for (let index = 0; index < count; index++) {
      this.scene.time.delayedCall((index / count) * time, () => {
        const size = 2 + Math.floor(Math.random() * 3);
        const x = view.x + Math.random() * view.width;
        const speck = this.scene.add.rectangle(x, view.y - 4, size, size, PIGMENTS[index % PIGMENTS.length]).setDepth(4);
        this.scene.tweens.add({
          targets: speck,
          x: x + (Math.random() * 2 - 1) * 40,
          y: view.y + view.height,
          duration: 1400 + Math.random() * 900,
          onComplete: () => speck.destroy(),
        });
      });
    }
  }

  /** Everyone hops and turns to the beat, throwing powder. */
  dance(heroine: Phaser.GameObjects.Sprite, beats: number): void {
    [heroine, ...this.dancers].forEach((dancer, index) => {
      this.scene.tweens.add({
        targets: dancer,
        y: dancer.y - 10,
        duration: HOP_TIME,
        delay: (index % 2) * HOP_TIME,
        ease: 'Quad.easeOut',
        yoyo: true,
        repeat: beats - 1,
        onRepeat: () => {
          dancer.setFlipX(!dancer.flipX);
          if (Math.random() < 0.6) pigmentBurst(this.scene, dancer.x, dancer.y - 26);
        },
      });
    });
  }
}

export const DANCE_BEAT = HOP_TIME * 2;

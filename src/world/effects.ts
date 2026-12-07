import type Phaser from 'phaser';
import type { SoundKey } from '../config/sounds';
import { animationKey } from '../core/assets';

export const PIGMENTS = [0xe2246f, 0xffb31a, 0x19a39a, 0x7a3bb8, 0xfff1d6];

export const SOUND_EVENT = 'sound';

/** Lets anything in the scene make a sound without knowing the player. */
export const emitSound = (scene: Phaser.Scene, key: SoundKey): void => {
  scene.events.emit(SOUND_EVENT, key);
};

/** A defeated vampire bursts into a cloud of paint. */
export function pigmentBurst(scene: Phaser.Scene, x: number, y: number): void {
  for (let i = 0; i < 18; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 8 + Math.random() * 20;
    const size = 2 + Math.floor(Math.random() * 3);
    const speck = scene.add.rectangle(x, y, size, size, PIGMENTS[i % PIGMENTS.length]);
    scene.tweens.add({
      targets: speck,
      x: x + Math.cos(angle) * distance,
      y: y + Math.sin(angle) * distance,
      alpha: 0,
      duration: 350 + Math.random() * 250,
      ease: 'Quad.easeOut',
      onComplete: () => speck.destroy(),
    });
  }
}

/** Fangs snapping shut. */
export function snapFangs(scene: Phaser.Scene, x: number, y: number): void {
  const fangs = scene.add.sprite(x, y, 'bite').setDepth(3);
  fangs.once('animationcomplete', () => fangs.destroy());
  fangs.play(animationKey('bite', 'snap'));
}

export function crumbs(scene: Phaser.Scene, x: number, y: number): void {
  for (let i = 0; i < 6; i++) {
    const crumb = scene.add.rectangle(x, y, 1, 1, i % 2 ? 0xd9922e : 0xfff8e6).setDepth(3);
    scene.tweens.add({
      targets: crumb,
      x: x + (Math.random() * 2 - 1) * 10,
      y: { value: y + 16, ease: 'Quad.easeIn' },
      duration: 350 + Math.random() * 150,
      onComplete: () => crumb.destroy(),
    });
  }
}

/** Red comes from all around and gathers in one place. */
export function redRain(scene: Phaser.Scene, x: number, y: number, colors: readonly [number, number] = [0xe0122f, 0xff5a6e]): void {
  for (let i = 0; i < 60; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 60 + Math.random() * 90;
    const size = 2 + Math.floor(Math.random() * 3);
    const speck = scene.add.rectangle(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, size, size, i % 3 ? colors[0] : colors[1]).setDepth(3);
    scene.tweens.add({ targets: speck, x, y, delay: Math.random() * 400, duration: 700, ease: 'Quad.easeIn', onComplete: () => speck.destroy() });
  }
}

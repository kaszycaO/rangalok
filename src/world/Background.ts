import type Phaser from 'phaser';
import { backgroundTexture, type BackgroundKey, type BackgroundSpec } from '../core/assets';
import type { Cameras } from './cameras';

/** Layers behind an area. They fill the view and only their texture moves. */
export class Background {
  private readonly layers: { sprite: Phaser.GameObjects.TileSprite; parallax: number; anchor: 'top' | 'bottom' }[];

  constructor(scene: Phaser.Scene, cameras: Pick<Cameras, 'back' | 'sendBack'>, key: BackgroundKey, { color, layers }: BackgroundSpec) {
    cameras.back.setBackgroundColor(color);
    this.layers = layers.map(({ parallax, anchor }, index) => {
      const texture = backgroundTexture(key, index);
      const { height } = scene.textures.getFrame(texture);
      const sprite = scene.add.tileSprite(0, 0, 16, height, texture).setOrigin(0).setScrollFactor(0).setDepth(index - layers.length);
      cameras.sendBack(sprite);
      return { sprite, parallax, anchor };
    });
  }

  /** `climb` is how far the view is above the bottom of the area. */
  update(camera: Pick<Cameras, 'width' | 'height'>, scrollX: number, climb: number): void {
    for (const { sprite, parallax, anchor } of this.layers) {
      if (sprite.width !== camera.width) sprite.setSize(camera.width, sprite.height);
      sprite.tilePositionX = Math.round(scrollX * parallax);
      sprite.y = anchor === 'top' ? 0 : camera.height - sprite.height + Math.round(climb * parallax);
    }
  }

  /** The same place at another time of day. */
  tint(color: number): void {
    for (const { sprite } of this.layers) sprite.setTint(color);
  }

  destroy(): void {
    for (const { sprite } of this.layers) sprite.destroy();
  }
}

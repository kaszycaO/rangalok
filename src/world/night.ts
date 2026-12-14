import Phaser from 'phaser';
import { CANDLE, NIGHT } from '../config/gameplay';

const LIGHT_KEY = 'night-light';

/** A night level: dark everywhere but around the heroine and the lit candles. */
export class Night {
  private readonly cover: Phaser.GameObjects.RenderTexture;
  private readonly light: Phaser.GameObjects.Image;

  constructor(scene: Phaser.Scene, width: number, height: number) {
    if (!scene.textures.exists(LIGHT_KEY)) Night.makeLight(scene);
    this.cover = scene.add.renderTexture(0, 0, width, height).setOrigin(0, 0).setScrollFactor(0).setDepth(9);
    this.light = new Phaser.GameObjects.Image(scene, 0, 0, LIGHT_KEY);
  }

  /** A soft round light: full in the middle, gone at the edge. */
  private static makeLight(scene: Phaser.Scene): void {
    const size = 128;
    const canvas = scene.textures.createCanvas(LIGHT_KEY, size, size)!;
    const context = canvas.getContext();
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.6, 'rgba(255,255,255,0.9)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    canvas.refresh();
  }

  /** `scrollX/Y` is where the camera looks; lights are in world pixels. */
  draw(view: { scrollX: number; scrollY: number; width: number; height: number }, heroine: { x: number; y: number }, candles: readonly { x: number; y: number }[]): void {
    const { cover, light } = this;
    const { scrollX, scrollY, width, height } = view;
    // The screen may have been resized.
    if (cover.width !== width || cover.height !== height) cover.resize(width, height);
    cover.clear();
    cover.fill(0x07051a, NIGHT.darkness);
    const hole = (x: number, y: number, radius: number): void => {
      light.setScale((radius * 2 + NIGHT.edge) / 128);
      cover.erase(light, x - scrollX, y - scrollY);
    };
    hole(heroine.x, heroine.y, NIGHT.radius);
    for (const candle of candles) hole(candle.x, candle.y, CANDLE.radius);
    cover.render();
  }

  destroy(): void {
    this.cover.destroy();
    this.light.destroy();
  }
}

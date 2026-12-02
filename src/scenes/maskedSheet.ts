import type Phaser from 'phaser';
import { applyMask, FULL_COLOR } from '../core/colorMask';

/** A spritesheet whose colours can be taken away and given back. */
export class MaskedSheet {
  private readonly texture: Phaser.Textures.CanvasTexture;
  private readonly pixels: ImageData;
  private readonly mask: ImageData;

  constructor(textures: Phaser.Textures.TextureManager, key: string, sourceKey: string, maskKey: string, frameWidth: number, frameHeight: number) {
    this.pixels = read(textures, sourceKey);
    this.mask = read(textures, maskKey);
    const { width, height } = this.pixels;
    this.texture = textures.createCanvas(key, width, height)!;
    this.setStep(FULL_COLOR);
    textures.addSpriteSheet(key, this.texture, { frameWidth, frameHeight });
  }

  setStep(step: number): void {
    const { width, height } = this.pixels;
    const pixels = applyMask(this.pixels.data, this.mask.data, step);
    this.texture.context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
    this.texture.refresh();
  }
}

function read(textures: Phaser.Textures.TextureManager, key: string): ImageData {
  const image = textures.get(key).getSourceImage() as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.width, image.height);
}

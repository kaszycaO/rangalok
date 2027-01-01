import Phaser from 'phaser';
import { animationKey, backgroundTexture, maskSource, maskTexture, zonesTexture, type AssetManifest } from '../core/assets';
import { MaskedSheet } from './maskedSheet';

/** Loads everything listed in public/assets/manifest.json and registers its animations. */
export class BootScene extends Phaser.Scene {
  private readonly onReady: () => void;
  private readonly onProgress: (part: number) => void;
  private readonly masked: MaskedSheet[] = [];

  constructor(onReady: () => void, onProgress: (part: number) => void = () => undefined) {
    super('boot');
    this.onProgress = onProgress;
    this.onReady = onReady;
  }

  /** How much of her colours the heroine has. */
  setHeroineColor(step: number): void {
    for (const sheet of this.masked) sheet.setStep(step);
  }

  preload(): void {
    // The list itself comes first and alone: the bar starts with the pictures on it.
    this.load.on('progress', (part: number) => {
      if (this.load.totalToLoad > 1) this.onProgress(part);
    });
    this.load.setPath('assets/');
    this.load.json('asset-manifest', 'manifest.json');
    this.load.once('filecomplete-json-asset-manifest', (_key: string, _type: string, manifest: AssetManifest) => {
      for (const [key, { file, frameWidth, frameHeight, mask, zones }] of Object.entries(manifest.spritesheets)) {
        if (zones) this.load.image(zonesTexture(key), zones);
        if (mask) {
          this.load.image(maskSource(key), file);
          this.load.image(maskTexture(key), mask);
        } else {
          this.load.spritesheet(key, file, { frameWidth, frameHeight });
        }
      }
      for (const [key, { layers }] of Object.entries(manifest.backgrounds)) {
        layers.forEach(({ file }, index) => this.load.image(backgroundTexture(key, index), file));
      }
    });
  }

  create(): void {
    const manifest = this.cache.json.get('asset-manifest') as AssetManifest;
    for (const [key, { mask, frameWidth, frameHeight }] of Object.entries(manifest.spritesheets)) {
      if (mask) this.masked.push(new MaskedSheet(this.textures, key, maskSource(key), maskTexture(key), frameWidth, frameHeight));
    }
    for (const [sheet, { animations = {} }] of Object.entries(manifest.spritesheets)) {
      for (const [name, { frames, frameRate, repeat }] of Object.entries(animations)) {
        this.anims.create({
          key: animationKey(sheet, name),
          frames: this.anims.generateFrameNumbers(sheet, { frames }),
          frameRate,
          repeat: repeat ? -1 : 0,
        });
      }
    }
    this.onReady();
  }
}

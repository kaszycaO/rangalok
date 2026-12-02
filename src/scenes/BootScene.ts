import Phaser from 'phaser';
import { animationKey, backgroundTexture, type AssetManifest } from '../core/assets';

/** Loads everything listed in public/assets/manifest.json and registers its animations. */
export class BootScene extends Phaser.Scene {
  private readonly onReady: () => void;

  constructor(onReady: () => void) {
    super('boot');
    this.onReady = onReady;
  }

  preload(): void {
    this.load.setPath('assets/');
    this.load.json('asset-manifest', 'manifest.json');
    this.load.once('filecomplete-json-asset-manifest', (_key: string, _type: string, manifest: AssetManifest) => {
      for (const [key, { file, frameWidth, frameHeight }] of Object.entries(manifest.spritesheets)) {
        this.load.spritesheet(key, file, { frameWidth, frameHeight });
      }
      for (const [key, { layers }] of Object.entries(manifest.backgrounds)) {
        layers.forEach(({ file }, index) => this.load.image(backgroundTexture(key, index), file));
      }
    });
  }

  create(): void {
    const manifest = this.cache.json.get('asset-manifest') as AssetManifest;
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

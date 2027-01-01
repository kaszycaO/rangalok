import Phaser from 'phaser';
import { animationKey, backgroundTexture, maskSource, maskTexture, zonesTexture, type AssetManifest } from '../core/assets';
import { unpack } from '../core/pack';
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
    this.load.binary('pictures', 'pictures.pack');
    // The list and the pack of the pictures, in whichever order; without the pack they come one by one.
    let waiting = 2;
    const arrived = (): void => {
      if (--waiting === 0) this.loadPictures();
    };
    this.load.once('filecomplete-json-asset-manifest', arrived);
    this.load.once('filecomplete-binary-pictures', arrived);
    this.load.on('loaderror', ({ key }: { key: string }) => {
      if (key === 'pictures') arrived();
    });
  }

  private loadPictures(): void {
    const manifest = this.cache.json.get('asset-manifest') as AssetManifest;
    const data = this.cache.binary.get('pictures') as ArrayBuffer | undefined;
    const files = data ? unpack(data) : null;
    this.cache.binary.remove('pictures');
    // They are in memory already: the default way would ask for each of them once more before it decodes it.
    if (files) this.load.imageLoadType = 'HTMLImageElement';
    const made: string[] = [];
    const at = (file: string): string => {
      const bytes = files?.get(file);
      if (!bytes) return file;
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
      made.push(url);
      return url;
    };
    this.load.once('complete', () => made.forEach((url) => URL.revokeObjectURL(url)));
    for (const [key, { file, frameWidth, frameHeight, mask, zones }] of Object.entries(manifest.spritesheets)) {
      if (zones) this.load.image(zonesTexture(key), at(zones));
      if (mask) {
        this.load.image(maskSource(key), at(file));
        this.load.image(maskTexture(key), at(mask));
      } else {
        this.load.spritesheet(key, at(file), { frameWidth, frameHeight });
      }
    }
    for (const [key, { layers }] of Object.entries(manifest.backgrounds)) {
      layers.forEach(({ file }, index) => this.load.image(backgroundTexture(key, index), at(file)));
    }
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

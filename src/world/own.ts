import type Phaser from 'phaser';
import { ownBlockKey, ownTextureKey } from '../level/own';
import type { Level } from '../level/types';

async function picture(dataUrl: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  return image;
}

/**
 * Puts the level's own Tekstury and Klocki among the game's pictures before its world is built: tile maps need
 * them at once. A picture tested again from the editor may have changed, so it replaces the old one.
 */
export async function addOwnAssets(textures: Phaser.Textures.TextureManager, { own }: Pick<Level, 'own'>): Promise<void> {
  const all = [
    ...Object.entries(own?.textures ?? {}).map(([id, { image }]) => [ownTextureKey(id), image] as const),
    ...Object.entries(own?.blocks ?? {}).map(([id, { image }]) => [ownBlockKey(id), image] as const),
  ];
  await Promise.all(
    all.map(async ([key, image]) => {
      try {
        const loaded = await picture(image);
        if (textures.exists(key)) textures.remove(key);
        textures.addImage(key, loaded);
      } catch {
        console.warn(`Own picture not loaded: ${key}`);
      }
    }),
  );
}

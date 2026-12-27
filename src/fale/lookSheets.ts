/** The sheets of players' looks: the Manekin recoloured once per look (docs/Fale-multiplayer.md §2). */
import type Phaser from 'phaser';
import { animationKey, zonesTexture, type AssetManifest } from '../core/assets';
import { accessoryOf, DEFAULT_CLASS, type ClassId } from '../sim/classes';
import { colorsOf, readySheet, recolor, ZONES, type Look } from '../sim/looks';

export const MANEKIN = 'manekin';
const FRAME = 32;

const keyOf = (look: Look): string => `look:${ZONES.map((zone) => colorsOf(look)[zone]).join('')}`;

function pixelsOf(image: CanvasImageSource & { width: number; height: number }): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.width, image.height);
}

/** The sheet a look is drawn from in a scene, with its animations under the same names as the Manekin's. */
export function lookSheet(scene: Phaser.Scene, look: Look): string {
  if (look.kind === 'ready' && scene.textures.exists(readySheet(look.id))) return readySheet(look.id);
  const key = keyOf(look);
  if (scene.textures.exists(key)) return key;
  const source = pixelsOf(scene.textures.get(MANEKIN).getSourceImage() as HTMLImageElement);
  const zones = pixelsOf(scene.textures.get(zonesTexture(MANEKIN)).getSourceImage() as HTMLImageElement);
  const texture = scene.textures.createCanvas(key, source.width, source.height)!;
  texture.context.putImageData(new ImageData(new Uint8ClampedArray(recolor(source.data, zones.data, colorsOf(look))), source.width, source.height), 0, 0);
  texture.refresh();
  scene.textures.addSpriteSheet(key, texture, { frameWidth: FRAME, frameHeight: FRAME });
  const manifest = scene.cache.json.get('asset-manifest') as AssetManifest;
  for (const [name, { frames, frameRate, repeat }] of Object.entries(manifest.spritesheets[MANEKIN]?.animations ?? {})) {
    scene.anims.create({ key: animationKey(key, name), frames: scene.anims.generateFrameNumbers(key, { frames }), frameRate, repeat: repeat ? -1 : 0 });
  }
  return key;
}

/**
 * Lets go of the sheets of earlier Mecze that this one does not use: over an evening the other players' looks would
 * pile up until the page reloads. Called when a Mecz begins, once the sprites of the last one are gone.
 */
export function keepLookSheets(scene: Phaser.Scene, looks: readonly Look[]): void {
  const wanted = new Set(looks.map(keyOf));
  const manifest = scene.cache.json.get('asset-manifest') as AssetManifest;
  const names = Object.keys(manifest.spritesheets[MANEKIN]?.animations ?? {});
  for (const key of scene.textures.getTextureKeys()) {
    if (!key.startsWith('look:') || wanted.has(key)) continue;
    for (const name of names) scene.anims.remove(animationKey(key, name));
    scene.textures.remove(key);
  }
}

let images: Promise<{ source: ImageData; zones: ImageData }> | null = null;

function loadImage(file: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(file));
    image.src = `assets/${file}`;
  });
}

/** The Manekin and its zones for the menus, loaded once. */
function manekinImages(): Promise<{ source: ImageData; zones: ImageData }> {
  images ??= Promise.all([loadImage('sprites/manekin.png'), loadImage('sprites/manekin-zones.png')]).then(([source, zones]) => ({ source: pixelsOf(source), zones: pixelsOf(zones) }));
  return images;
}

const sheets = new Map<string, Promise<HTMLImageElement>>();
/** The sheet of an Akcesorium or of a ready character for the menus, loaded once. */
function sheetImage(sheet: string): Promise<HTMLImageElement> {
  const known = sheets.get(sheet) ?? loadImage(`sprites/${sheet}.png`);
  sheets.set(sheet, known);
  return known;
}

/** A look on the Manekin's frames: a ready character has a sheet of her own, the rest is the Manekin recoloured. */
async function lookImage(look: Look): Promise<CanvasImageSource> {
  if (look.kind === 'ready') return sheetImage(readySheet(look.id));
  const { source, zones } = await manekinImages();
  const sheet = document.createElement('canvas');
  sheet.width = source.width;
  sheet.height = source.height;
  sheet.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(recolor(source.data, zones.data, colorsOf(look))), source.width, source.height), 0, 0);
  return sheet;
}

/** Frames of the run (§2.1): the preview of a look in the menus. */
const RUN = [2, 3, 4, 5];

/**
 * A look for the menus: a canvas that runs while it is on the page, or stands when `still`. The sheet comes a moment
 * later; until then the canvas is empty. With a Klasa it holds its Akcesorium (§17.6).
 */
export function lookPreview(look: Look, { scale = 3, still = false, classId = DEFAULT_CLASS }: { scale?: number; still?: boolean; classId?: ClassId } = {}): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FRAME * scale;
  canvas.height = FRAME * scale;
  canvas.className = 'look-preview';
  const context = canvas.getContext('2d')!;
  context.imageSmoothingEnabled = false;
  const held = accessoryOf(classId);
  void Promise.all([lookImage(look), held === null ? null : sheetImage(held)]).then(([sheet, accessory]) => {
    let frame = 0;
    const draw = (): void => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      const left = (still ? 0 : RUN[frame % RUN.length]!) * FRAME;
      for (const layer of accessory ? [sheet, accessory] : [sheet]) context.drawImage(layer, left, 0, FRAME, FRAME, 0, 0, canvas.width, canvas.height);
      frame++;
    };
    draw();
    if (still) return;
    let shown = false;
    const timer = setInterval(() => {
      shown ||= canvas.isConnected;
      // Gone from the page, or never put there.
      if (!canvas.isConnected && (shown || frame > 50)) clearInterval(timer);
      else draw();
    }, 100);
  }, () => undefined);
  return canvas;
}

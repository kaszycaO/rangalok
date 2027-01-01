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

/** The looks recoloured lately, by their colours: a list drawn again recolours nothing anew. */
const recoloured = new Map<string, Promise<CanvasImageSource>>();
const RECOLOURED_KEPT = 24;

/** A look on the Manekin's frames: a ready character has a sheet of her own, the rest is the Manekin recoloured. */
function lookImage(look: Look): Promise<CanvasImageSource> {
  if (look.kind === 'ready') return sheetImage(readySheet(look.id));
  const key = keyOf(look);
  const made = recoloured.get(key) ?? recolouredImage(look);
  // The last used at the end; the first goes.
  recoloured.delete(key);
  recoloured.set(key, made);
  if (recoloured.size > RECOLOURED_KEPT) recoloured.delete(recoloured.keys().next().value!);
  // One that failed is tried again the next time.
  made.catch(() => recoloured.delete(key));
  return made;
}

async function recolouredImage(look: Look): Promise<CanvasImageSource> {
  const { source, zones } = await manekinImages();
  const sheet = document.createElement('canvas');
  sheet.width = source.width;
  sheet.height = source.height;
  sheet.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(recolor(source.data, zones.data, colorsOf(look))), source.width, source.height), 0, 0);
  return sheet;
}

/** Frames of the run (§2.1): the preview of a look in the menus. */
const RUN = [2, 3, 4, 5];

/** Every preview that runs, on one clock: they keep step, and a page with forty of them has one timer. */
const running = new Map<HTMLCanvasElement, { draw: (frame: number) => void; shown: boolean; age: number }>();
let runClock = 0;
let runFrame = 0;

function tick(): void {
  runFrame = (runFrame + 1) % RUN.length;
  for (const [canvas, one] of running) {
    one.shown ||= canvas.isConnected;
    one.age++;
    // Gone from the page, or never put there.
    if (!canvas.isConnected && (one.shown || one.age > 50)) running.delete(canvas);
    else if (canvas.isConnected) one.draw(RUN[runFrame]!);
  }
  if (running.size > 0) return;
  clearInterval(runClock);
  runClock = 0;
}

/**
 * A look for the menus: a canvas that runs while it is on the page, or stands when `still`. It is as large as a frame
 * of the sheet; the page shows it `scale` times as large, or as its styles say. The sheet comes a moment later; until
 * then the canvas is empty. With a Klasa it holds its Akcesorium (§17.6).
 */
export function lookPreview(look: Look, { scale = 3, still = false, classId = DEFAULT_CLASS }: { scale?: number; still?: boolean; classId?: ClassId } = {}): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FRAME;
  canvas.height = FRAME;
  canvas.className = 'look-preview';
  canvas.style.setProperty('--look', `${FRAME * scale}px`);
  const context = canvas.getContext('2d')!;
  const held = accessoryOf(classId);
  void Promise.all([lookImage(look), held === null ? null : sheetImage(held)]).then(([sheet, accessory]) => {
    const draw = (frame: number): void => {
      context.clearRect(0, 0, FRAME, FRAME);
      for (const layer of accessory ? [sheet, accessory] : [sheet]) context.drawImage(layer, frame * FRAME, 0, FRAME, FRAME, 0, 0, FRAME, FRAME);
    };
    draw(still ? 0 : RUN[runFrame]!);
    if (still) return;
    running.set(canvas, { draw, shown: false, age: 0 });
    runClock ||= window.setInterval(tick, 100);
  }, () => undefined);
  return canvas;
}

/**
 * Tabliczka: a decor with a short text written on a wooden board, read while running. The level keeps only the text;
 * the board is drawn around it here, in the game's pixel font, in colour or in the grey of a world without colours.
 */
import { greyOf, type Pixels } from './picture.ts';

/** The board on a post, standing on the ground. */
export const SIGN_POST_DECOR = 'sign-post';
/** The board alone, hanging where it is placed, e.g. over a door. */
export const SIGN_WALL_DECOR = 'sign-wall';

/** Whether a decor takes a text: either board, also the ones always in colour (`-color`). */
export const takesText = (decorId: string): boolean => [SIGN_POST_DECOR, SIGN_WALL_DECOR].some((sign) => decorId === sign || decorId === `${sign}-color`);
/** Whether the board stands on its post. */
export const onPost = (decorId: string): boolean => !decorId.startsWith(SIGN_WALL_DECOR);
/** Whether the board is in colour: the `-color` one is, whatever the world. */
export const signInColor = (decorId: string, worldInColor: boolean): boolean => worldInColor || decorId.endsWith('-color');

export const MAX_SIGN_LINES = 3;
export const MAX_SIGN_LINE = 24;

/** What is wrong with the text of a Tabliczka, or null. */
export function signProblem(text: unknown): string | null {
  if (typeof text !== 'string') return 'wymagany tekst';
  const lines = text.split('\n');
  if (lines.length > MAX_SIGN_LINES) return `najwyżej ${MAX_SIGN_LINES} linijki`;
  if (lines.some((line) => line.length > MAX_SIGN_LINE)) return `najwyżej ${MAX_SIGN_LINE} znaków w linijce`;
  return null;
}

/** One pixel of the Dymki's font (Jersey 10) is 43/800 of its size: its letters are drawn on that grid. */
const FONT_PIXEL = 43 / 800;
/** The font is drawn this many times larger, then read at the middle of each of its pixels. */
const SAMPLE = 8;
export const SIGN_FONT = `${SAMPLE / FONT_PIXEL}px "Jersey 10"`;
/** Rows of a line: accents reach 14 pixels above the baseline, tails 3 below. */
const ABOVE = 15;
const BELOW = 3;
/** From one baseline to the next, in pixels of the font. */
export const SIGN_LINE = 16;
/** Space between the letters and the edge of the board. */
const PAD_X = 3;
const PAD_Y = 2;
/** The smallest board, for a short or an empty text. */
const MIN_INNER = { width: 12, height: 6 };
/** The post under a standing board. */
export const POST_HEIGHT = 14;

type Rgb = readonly [number, number, number];
const OUTLINE: Rgb = [0x1b, 0x0b, 0x1e];
const WOOD: Record<'light' | 'face' | 'shade' | 'ink' | 'post' | 'postLight', Rgb> = {
  light: [0xdc, 0xae, 0x74],
  face: [0xc8, 0x97, 0x5c],
  shade: [0x9c, 0x6c, 0x3a],
  ink: [0x3a, 0x1f, 0x14],
  post: [0x7a, 0x4e, 0x2a],
  postLight: [0x94, 0x62, 0x3a],
};

/** Letters drawn in the font: one byte a pixel, set where there is ink. */
export interface Ink {
  width: number;
  height: number;
  data: Uint8Array;
}

/** The board with the letters on it, on its post when it stands: bottom centre is where it is placed. */
export function signPixels(ink: Ink, onPost: boolean, inColor: boolean): Pixels {
  const inner = { width: Math.max(MIN_INNER.width, ink.width + PAD_X * 2), height: Math.max(MIN_INNER.height, ink.height + PAD_Y * 2) };
  const boardWidth = inner.width + 4;
  const boardHeight = inner.height + 4;
  const width = boardWidth;
  const height = boardHeight + (onPost ? POST_HEIGHT : 0);
  const data = new Uint8ClampedArray(width * height * 4);
  const put = (x: number, y: number, rgb: Rgb): void => {
    const [r, g, b] = inColor ? rgb : greyOf(...rgb);
    const i = (y * width + x) * 4;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  };
  // The letters sit in the middle of the board.
  const inkX = 2 + Math.floor((inner.width - ink.width) / 2);
  const inkY = 2 + Math.floor((inner.height - ink.height) / 2);
  for (let y = 0; y < boardHeight; y++) {
    for (let x = 0; x < boardWidth; x++) {
      const ring = Math.min(x, y, boardWidth - 1 - x, boardHeight - 1 - y);
      const corner = (x === 0 || x === boardWidth - 1) && (y === 0 || y === boardHeight - 1);
      if (corner) continue;
      if (ring === 0) put(x, y, OUTLINE);
      else if (ring === 1) put(x, y, y === boardHeight - 2 || x === boardWidth - 2 ? WOOD.shade : WOOD.light);
      else {
        const ix = x - inkX;
        const iy = y - inkY;
        const inked = ix >= 0 && iy >= 0 && ix < ink.width && iy < ink.height && ink.data[iy * ink.width + ix] === 1;
        put(x, y, inked ? WOOD.ink : WOOD.face);
      }
    }
  }
  if (onPost) {
    const left = Math.floor(width / 2) - 2;
    for (let y = boardHeight; y < height; y++) {
      put(left, y, OUTLINE);
      put(left + 1, y, WOOD.postLight);
      put(left + 2, y, WOOD.post);
      put(left + 3, y, OUTLINE);
    }
  }
  return { width, height, data };
}

/** A short name of a sign's texture, the same for the same text and look in every level. */
export function signKey(text: string, decorId: string, inColor: boolean): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `sign-${hash.toString(36)}-${text.length.toString(36)}-${onPost(decorId) ? 'post' : 'wall'}${inColor ? '-color' : ''}`;
}

// ---- In the browser ----

/** The letters of the text in the font, one pixel of the font to one of the world, each line centred, cut to where there is ink. */
export async function signInk(text: string): Promise<Ink> {
  const lines = text.split('\n').slice(0, MAX_SIGN_LINES);
  const empty: Ink = { width: 0, height: 0, data: new Uint8Array(0) };
  if (lines.join('').trim() === '') return empty;
  await document.fonts.load(SIGN_FONT, text).catch(() => undefined);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.font = SIGN_FONT;
  // Every letter is a whole number of the font's pixels wide.
  const widths = lines.map((line) => Math.round(context.measureText(line).width / SAMPLE));
  const columns = Math.max(...widths) + 2;
  const rows = (lines.length - 1) * SIGN_LINE + ABOVE + BELOW;
  canvas.width = columns * SAMPLE;
  canvas.height = rows * SAMPLE;
  context.font = SIGN_FONT;
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#000';
  lines.forEach((line, index) => context.fillText(line, (1 + Math.floor((columns - 2 - widths[index]!) / 2)) * SAMPLE, (index * SIGN_LINE + ABOVE) * SAMPLE));
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const inked = (column: number, row: number): boolean => data[((row * SAMPLE + SAMPLE / 2) * canvas.width + column * SAMPLE + SAMPLE / 2) * 4 + 3]! >= 128;
  let top = rows;
  let bottom = -1;
  let left = columns;
  let right = -1;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (!inked(column, row)) continue;
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
      left = Math.min(left, column);
      right = Math.max(right, column);
    }
  }
  if (bottom < 0) return empty;
  const width = right - left + 1;
  const height = bottom - top + 1;
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) ink[y * width + x] = inked(left + x, top + y) ? 1 : 0;
  return { width, height, data: ink };
}

/** The Tabliczka drawn on a canvas, ready for the game or the editor. */
export async function signCanvas(text: string, decorId: string, inColor: boolean): Promise<HTMLCanvasElement> {
  const sign = signPixels(await signInk(text), onPost(decorId), inColor);
  const canvas = document.createElement('canvas');
  canvas.width = sign.width;
  canvas.height = sign.height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(sign.data), sign.width, sign.height), 0, 0);
  return canvas;
}

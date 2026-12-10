/**
 * Obraz z grafiką: a decor showing a picture uploaded in the editor. The level keeps only the small picture as a PNG
 * data URL; the frame is drawn around it here, in colour or in the grey of a world without colours.
 */

/** The decor placed by the catalog's "Obraz z grafiką"; without a picture it shows an empty frame. */
export const PICTURE_DECOR = 'frame';
/** The same frame always in colour, even in a world without colours. */
export const COLOR_PICTURE_DECOR = 'frame-color';

/** Whether a decor takes an uploaded picture. */
export const takesPicture = (decorId: string): boolean => decorId === PICTURE_DECOR || decorId === COLOR_PICTURE_DECOR;
/** Whether the picture of that decor is framed in colour: the coloured frame is, whatever the world. */
export const pictureInColor = (decorId: string, worldInColor: boolean): boolean => worldInColor || decorId === COLOR_PICTURE_DECOR;
/** Longest side of the picture inside the frame, in level pixels, to choose from. */
export const PICTURE_SIZES = [24, 32, 48, 64] as const;
export const DEFAULT_PICTURE_SIZE = 32;
/** Width of the frame on each side. */
export const FRAME = 4;
/** Longest accepted data URL: a 64 px picture with every pixel different stays well below it. */
export const MAX_PICTURE_URL = 120_000;
export const PICTURE_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

type Rgb = readonly [number, number, number];
const OUTLINE: Rgb = [0x1b, 0x0b, 0x1e];
/** Light top and left edge, middle, inner lip, shaded bottom and right edge: as the frame of decor-painting. */
const GOLD: Record<'light' | 'middle' | 'inner' | 'shade', Rgb> = {
  light: [0xd5, 0x9d, 0x33],
  middle: [0xb8, 0x87, 0x2c],
  inner: [0xa2, 0x77, 0x27],
  shade: [0x90, 0x69, 0x22],
};
const GREY: typeof GOLD = {
  light: [0x65, 0x61, 0x68],
  middle: [0x57, 0x54, 0x5a],
  inner: [0x4d, 0x4a, 0x4f],
  shade: [0x44, 0x42, 0x46],
};

/** The muted grey the drawn grey sheets use for a colour: lighter darks, darker lights, a little violet. */
export function greyOf(r: number, g: number, b: number): Rgb {
  const level = Math.round(0.72 * (0.299 * r + 0.587 * g + 0.114 * b) + 32);
  return [level, Math.max(0, level - 4), Math.min(255, level + 3)];
}

/** The picture in its frame; transparent pixels of the picture show the canvas of the frame. */
export function framePicture(picture: Pixels, inColor: boolean): Pixels {
  const width = picture.width + FRAME * 2;
  const height = picture.height + FRAME * 2;
  const data = new Uint8ClampedArray(width * height * 4);
  const colors = inColor ? GOLD : GREY;
  const canvas: Rgb = inColor ? [0xe8, 0xdc, 0xc4] : greyOf(0xe8, 0xdc, 0xc4);
  const put = (x: number, y: number, [r, g, b]: Rgb): void => {
    const i = (y * width + x) * 4;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = 255;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ring = Math.min(x, y, width - 1 - x, height - 1 - y);
      const corner = (x === 0 || x === width - 1) && (y === 0 || y === height - 1);
      if (corner) continue;
      if (ring === 0) put(x, y, OUTLINE);
      else if (ring === 1) put(x, y, x === width - 2 || y === height - 2 ? colors.shade : colors.light);
      else if (ring === 2) put(x, y, colors.middle);
      else if (ring === 3) put(x, y, colors.inner);
      else {
        const i = ((y - FRAME) * picture.width + (x - FRAME)) * 4;
        const alpha = picture.data[i + 3]! / 255;
        const mixed = [0, 1, 2].map((c) => Math.round(picture.data[i + c]! * alpha + canvas[c]! * (1 - alpha))) as unknown as Rgb;
        put(x, y, inColor ? mixed : greyOf(...mixed));
      }
    }
  }
  return { width, height, data };
}

/** Width and height of a picture of that size whose longest side is `longest`, at least one pixel each. */
export function fitPicture(width: number, height: number, longest: number): { width: number; height: number } {
  const scale = longest / Math.max(width, height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A short name of a picture's texture, the same for the same picture in every level. */
export function pictureKey(url: string, inColor: boolean): string {
  let hash = 5381;
  for (let i = 0; i < url.length; i++) hash = ((hash * 33) ^ url.charCodeAt(i)) >>> 0;
  return `picture-${hash.toString(36)}-${url.length.toString(36)}${inColor ? '-color' : ''}`;
}

// ---- In the browser ----

/** The framed picture drawn on a canvas, ready for the game or the editor. */
export async function framedCanvas(url: string, inColor: boolean): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const source = document.createElement('canvas');
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const context = source.getContext('2d')!;
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, source.width, source.height);
  const framed = framePicture({ width: source.width, height: source.height, data }, inColor);
  const canvas = document.createElement('canvas');
  canvas.width = framed.width;
  canvas.height = framed.height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(framed.data), framed.width, framed.height), 0, 0);
  return canvas;
}

/** An uploaded file made small: its longest side becomes `longest` pixels, as a PNG data URL. */
export async function shrinkUpload(file: Blob, longest: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const target = fitPicture(bitmap.width, bitmap.height, longest);
  // Halving step by step averages every pixel; one big step would skip most of them.
  let source: CanvasImageSource = bitmap;
  let { width, height } = bitmap;
  while (width / 2 >= target.width && height / 2 >= target.height) {
    width = Math.round(width / 2);
    height = Math.round(height / 2);
    source = drawn(source, width, height);
  }
  const canvas = drawn(source, target.width, target.height);
  bitmap.close();
  return canvas.toDataURL('image/png');
}

function drawn(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

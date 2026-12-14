import { describe, expect, it } from 'vitest';
import { fitPicture, FRAME, framePicture, greyOf, MAX_PICTURE_URL, mountOf, PAPER, pictureInColor, pictureKey, takesPicture } from '../src/level/picture';
import type { Level } from '../src/level/types';
import { validateLevel } from '../src/level/validate';
import { setStory } from '../src/editor/operations';

const red = (width: number, height: number) => ({
  width,
  height,
  data: new Uint8ClampedArray(Array.from({ length: width * height }, () => [200, 20, 20, 255]).flat()),
});
const pixel = ({ width, data }: { width: number; data: Uint8ClampedArray }, x: number, y: number): number[] =>
  [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

describe('Obraz z grafiką', () => {
  it('hangs the picture in a frame with cut corners', () => {
    const framed = framePicture(red(10, 6), true);
    expect([framed.width, framed.height]).toEqual([10 + FRAME * 2, 6 + FRAME * 2]);
    expect(pixel(framed, 0, 0)[3]).toBe(0);
    expect(pixel(framed, 1, 0)).toEqual([0x1b, 0x0b, 0x1e, 255]);
    expect(pixel(framed, FRAME, FRAME)).toEqual([200, 20, 20, 255]);
  });

  it('is grey in a world without colours, frame and picture alike', () => {
    const framed = framePicture(red(4, 4), false);
    expect(pixel(framed, FRAME, FRAME)).toEqual([...greyOf(200, 20, 20), 255]);
    expect(pixel(framed, 1, 1)).toEqual([0x65, 0x61, 0x68, 255]);
  });

  it('shows the canvas through transparent pixels', () => {
    const clear = { width: 2, height: 2, data: new Uint8ClampedArray(16) };
    expect(pixel(framePicture(clear, true), FRAME, FRAME)).toEqual([0xe8, 0xdc, 0xc4, 255]);
  });

  it('makes the longest side the chosen size', () => {
    expect(fitPicture(326, 276, 64)).toEqual({ width: 64, height: 54 });
    expect(fitPicture(10, 400, 32)).toEqual({ width: 1, height: 32 });
  });

  it('names the same picture the same way, apart in colour and grey', () => {
    const url = 'data:image/png;base64,AAAA';
    expect(pictureKey(url, false)).toBe(pictureKey(url, false));
    expect(pictureKey(url, true)).toBe(`${pictureKey(url, false)}-color`);
    expect(pictureKey('data:image/png;base64,AAAB', false)).not.toBe(pictureKey(url, false));
  });

  it('hangs in the grey frame and in the coloured one, which stays in colour in a grey world', () => {
    expect(takesPicture('frame')).toBe(true);
    expect(takesPicture('frame-color')).toBe(true);
    expect(takesPicture('painting')).toBe(false);
    expect(pictureInColor('frame', false)).toBe(false);
    expect(pictureInColor('frame', true)).toBe(true);
    expect(pictureInColor('frame-color', false)).toBe(true);
  });

  it('hangs in the frame that stays grey in a world in colour', () => {
    expect(takesPicture('frame-grey')).toBe(true);
    expect(mountOf('frame-grey')).toBe('frame');
    expect(pictureInColor('frame-grey', true)).toBe(false);
    expect(pictureInColor('frame-grey', false)).toBe(false);
  });
});

describe('Plakat', () => {
  it('puts the picture on a sheet of paper, taped at the top, with square corners', () => {
    const poster = framePicture(red(10, 6), true, 'poster');
    expect([poster.width, poster.height]).toEqual([10 + PAPER * 2, 6 + PAPER * 2]);
    expect(pixel(poster, 0, poster.height - 1)).toEqual([0x1b, 0x0b, 0x1e, 255]);
    expect(pixel(poster, PAPER, PAPER)).toEqual([200, 20, 20, 255]);
    expect(pixel(poster, 1, 1)).toEqual([0xf4, 0xec, 0xd8, 255]);
    expect(pixel(poster, Math.floor(poster.width / 2), 0)).toEqual([0xe2, 0xd6, 0x98, 255]);
  });

  it('is grey in a world without colours and shows the paper through transparent pixels', () => {
    expect(pixel(framePicture(red(4, 4), false, 'poster'), PAPER, PAPER)).toEqual([...greyOf(200, 20, 20), 255]);
    const clear = { width: 2, height: 2, data: new Uint8ClampedArray(16) };
    expect(pixel(framePicture(clear, true, 'poster'), PAPER, PAPER)).toEqual([0xf4, 0xec, 0xd8, 255]);
  });

  it('takes a picture like the frame, with a texture of its own', () => {
    expect(takesPicture('poster-picture')).toBe(true);
    expect(takesPicture('poster-picture-color')).toBe(true);
    expect(takesPicture('poster')).toBe(false);
    expect(mountOf('poster-picture')).toBe('poster');
    expect(mountOf('frame-color')).toBe('frame');
    expect(pictureInColor('poster-picture', false)).toBe(false);
    expect(pictureInColor('poster-picture-color', false)).toBe(true);
    const url = 'data:image/png;base64,AAAA';
    expect(pictureKey(url, true, 'poster')).not.toBe(pictureKey(url, true));
  });
});

describe('a decor with an uploaded picture', () => {
  const level = (image?: string): Level => ({
    formatVersion: 1,
    id: 'picture',
    name: 'Picture',
    main: {
      id: 'main',
      name: 'Main',
      terrain: Array.from({ length: 14 }, (_, row) => (row >= 12 ? '#' : '.').repeat(40)),
      objects: [
        { id: 'start', type: 'start', x: 24, y: 192 },
        { id: 'finish', type: 'finish', x: 600, y: 192 },
        { id: 'frame', type: 'decor', x: 100, y: 160, decorId: 'frame', ...(image === undefined ? {} : { image }) },
      ],
    },
    hiddenRooms: [],
  });
  const errorsOf = (image?: string): string[] => validateLevel(level(image)).errors.filter((error) => error.includes('image'));

  it('accepts a small PNG and no picture at all', () => {
    expect(errorsOf()).toEqual([]);
    expect(errorsOf('data:image/png;base64,iVBORw0KGgo=')).toEqual([]);
  });

  it('refuses anything else and pictures too big', () => {
    expect(errorsOf('https://example.com/a.png')).toHaveLength(1);
    expect(errorsOf('data:image/jpeg;base64,AAAA')).toHaveLength(1);
    expect(errorsOf(`data:image/png;base64,${'A'.repeat(MAX_PICTURE_URL)}`)).toHaveLength(1);
  });

  it('loses its picture when the editor removes it', () => {
    const removed = setStory(level('data:image/png;base64,AAAA'), 'main', 'frame', { image: '' });
    expect(removed.main.objects.find(({ id }) => id === 'frame')).not.toHaveProperty('image');
  });
});

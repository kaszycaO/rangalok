import { describe, expect, it } from 'vitest';
import { greyOf } from '../src/level/picture';
import { onPost, POST_HEIGHT, signInColor, signKey, signPixels, signProblem, takesText } from '../src/level/sign';
import type { Level } from '../src/level/types';
import { validateLevel } from '../src/level/validate';

const pixel = ({ width, data }: { width: number; data: Uint8ClampedArray }, x: number, y: number): number[] =>
  [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
/** A letter: a 3×5 block of ink. */
const letter = { width: 3, height: 5, data: new Uint8Array(15).fill(1) };
const INK = [0x3a, 0x1f, 0x14, 255];

describe('Tabliczka', () => {
  it('writes the letters in the middle of a wooden board with cut corners', () => {
    const sign = signPixels(letter, false, true);
    expect(sign.height).toBeGreaterThanOrEqual(letter.height + 4);
    expect(pixel(sign, 0, 0)[3]).toBe(0);
    expect(pixel(sign, 1, 0)).toEqual([0x1b, 0x0b, 0x1e, 255]);
    expect(pixel(sign, Math.floor(sign.width / 2), Math.floor(sign.height / 2))).toEqual(INK);
    expect(pixel(sign, 2, 2)).toEqual([0xc8, 0x97, 0x5c, 255]);
  });

  it('stands on a post when it is not on a wall', () => {
    const wall = signPixels(letter, false, true);
    const post = signPixels(letter, true, true);
    expect(post.height).toBe(wall.height + POST_HEIGHT);
    expect(pixel(post, 0, post.height - 1)[3]).toBe(0);
    expect(pixel(post, Math.floor(post.width / 2), post.height - 1)[3]).toBe(255);
  });

  it('is grey in a world without colours, letters and wood alike', () => {
    const sign = signPixels(letter, false, false);
    expect(pixel(sign, Math.floor(sign.width / 2), Math.floor(sign.height / 2))).toEqual([...greyOf(0x3a, 0x1f, 0x14), 255]);
  });

  it('grows with a longer text', () => {
    const long = { width: 60, height: 5, data: new Uint8Array(300) };
    expect(signPixels(long, false, true).width).toBeGreaterThan(signPixels(letter, false, true).width);
  });

  it('knows its boards: on a post, on a wall and the ones always in colour', () => {
    expect(['sign-post', 'sign-wall', 'sign-post-color', 'sign-wall-color'].every(takesText)).toBe(true);
    expect(takesText('frame')).toBe(false);
    expect(onPost('sign-post-color')).toBe(true);
    expect(onPost('sign-wall')).toBe(false);
    expect(signInColor('sign-wall', false)).toBe(false);
    expect(signInColor('sign-wall-color', false)).toBe(true);
    expect(signKey('ZAGINĄŁ', 'sign-wall', false)).not.toBe(signKey('ZAGINĄŁ', 'sign-post', false));
    expect(signKey('ZAGINĄŁ', 'sign-wall', true)).toBe(`${signKey('ZAGINĄŁ', 'sign-wall', false)}-color`);
  });

  it('takes up to three short lines', () => {
    expect(signProblem('ZAGINĄŁ\nKORYTARZ ASP')).toBeNull();
    expect(signProblem('a\nb\nc\nd')).toContain('3');
    expect(signProblem('x'.repeat(25))).toContain('24');
  });

  it('is checked in a level', () => {
    const level = (text: string): Level => ({
      formatVersion: 1,
      id: 'sign',
      name: 'Tabliczka',
      main: {
        id: 'main',
        name: 'Główna',
        terrain: Array.from({ length: 14 }, (_, row) => (row === 13 ? '#'.repeat(20) : '.'.repeat(20))),
        objects: [
          { id: 'start', type: 'start', x: 24, y: 208 },
          { id: 'end', type: 'finish', x: 280, y: 208 },
          { id: 'sign', type: 'decor', x: 100, y: 208, decorId: 'sign-post', text },
        ],
      },
      hiddenRooms: [],
    });
    expect(validateLevel(level('ZAGINĄŁ')).errors).toEqual([]);
    expect(validateLevel(level('a\nb\nc\nd')).errors.join()).toContain('text');
  });
});

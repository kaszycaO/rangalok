import { expect, it } from 'vitest';
import { pack, picturesOf, unpack } from '../src/core/pack';

const files = new Map([['sprites/a.png', new Uint8Array([1, 2, 3])], ['tła/ż.png', new Uint8Array([])], ['b.png', new Uint8Array([9])]]);
const bufferOf = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer as ArrayBuffer;

it('gives back every file it was made of', () => {
  const back = unpack(bufferOf(pack(files)))!;
  expect([...back].map(([path, bytes]) => [path, [...bytes]])).toEqual([...files].map(([path, bytes]) => [path, [...bytes]]));
});

it('is not read out of anything else, nor when its end is missing', () => {
  expect(unpack(bufferOf(new TextEncoder().encode('<!doctype html><title>404</title>')))).toBeNull();
  expect(unpack(new ArrayBuffer(0))).toBeNull();
  expect(unpack(bufferOf(pack(files).slice(0, -1)))).toBeNull();
});

it('lists masks, zones and layers, each file once', () => {
  const sheet = { frameWidth: 1, frameHeight: 1 };
  expect(
    picturesOf({
      spritesheets: { a: { ...sheet, file: 'a.png', mask: 'm.png' }, b: { ...sheet, file: 'a.png', zones: 'z.png' } },
      backgrounds: { main: { color: '#000', layers: [{ file: 'l.png', parallax: 0, anchor: 'top' }] } },
    }),
  ).toEqual(['a.png', 'm.png', 'z.png', 'l.png']);
});

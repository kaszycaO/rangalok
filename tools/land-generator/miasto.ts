import { Canvas } from './kit.ts';

/** Stare Miasto: a square and a hill of grey tenements, cellars running under all of it. */
export function miasto(): Canvas {
  const map = new Canvas({ id: 'stare-miasto', name: 'Stare Miasto', stage: 1, theme: 'city' }, 200, 55);
  map.ground(0, 39, 118).ground(118, 37, 6).ground(124, 35, 76);
  // The cellars: one long passage, its vaults lower between the rooms, and a Dziura in two places.
  map.carve(6, 45, 188, 6).wall(6, 45, 188, 6, 'wall-cellar');
  for (const c of [44, 92, 140]) map.fill(c, 45, 8, 2, 'wall-grey-brick');
  for (const c of [54, 148]) map.carve(c, 51, 4, 4);
  map.fill(66, 48, 12, 1, 'planks').fill(106, 48, 12, 1, 'planks').fill(160, 48, 10, 1, 'planks');
  for (const [c, top] of [[10, 39], [58, 39], [98, 39], [152, 35], [188, 35]] as const) map.shaft(c, top, 51, 4, 'wall-cellar');

  map.house({ c: 18, w: 32, base: 39, floors: [32, 25, 18], wall: 'wall-grey', roof: 'roof-grey', window: 'window-grey' });
  map.house({ c: 66, w: 30, base: 39, floors: [31, 24], wall: 'wall-grey-brick', roof: 'roof-grey', window: 'window-grey' });
  map.house({ c: 128, w: 22, base: 35, floors: [28, 21, 14], wall: 'wall-grey', roof: 'roof-grey', window: 'window-grey' });
  map.house({ c: 160, w: 27, base: 35, floors: [27, 19, 12], wall: 'wall-grey-brick', roof: 'roof-grey', window: 'window-grey' });
  // The town hall tower over the square, narrow, with a balcony at every floor.
  map.wall(105, 11, 10, 28, 'wall-brick').climb(105, 39, 10, 10, 'planks', 4).fill(103, 10, 22, 1, 'roof-red').carve(105, 10, 4, 1);
  // Balconies, washing lines and planks from roof to roof.
  map.steps(52, 30, 4, 4, 0, 3, 'cloth-teal').steps(52, 20, 4, 4, 1, 3, 'planks');
  map.steps(97, 25, 2, 4, 0, 3, 'planks').steps(118, 24, 3, 4, 1, 3, 'cloth-red');
  map.steps(151, 21, 3, 3, 0, 2, 'cloth-purple').steps(151, 13, 3, 3, 0, 2, 'planks').steps(190, 24, 2, 4, 3, 3, 'planks');
  map.fill(0, 27, 8, 1, 'roof-grey').steps(13, 27, 1, 1, 0, 3, 'planks').steps(3, 36, 3, 3, -3, 3, 'planks');
  map.fill(28, 12, 14, 1, 'roof-grey').steps(23, 15, 1, 1, 0, 4, 'planks');

  map.fill(74, 18, 6, 1, 'cloth-red').fill(140, 8, 5, 1, 'roof-red');
  map.hard([77, 17], [142, 7]);
  map.place('start', [64, 38]).spread('start', 4).spread('statue', 9).spread('chest', 38);
  map.decor('kiosk', [54, 38], [126, 34]).decor('lamp', [15, 38], [50, 38], [64, 38], [121, 36], [157, 34], [196, 34]);
  map.strew('bench', 6, 1, 2, [30, 40]).strew('bicycle', 5, 1, 2, [30, 40]);
  map.string(50, 28, 4).string(150, 27, 2).string(114, 30, 3);
  map.dangle('lamp-hung', 14, 48, 1).dangle('bulb', 16, 32, 0, [40, 50]).dangle('bulb', 10, 32).dangle('bunting', 10, 16, 1, [0, 38]).dangle('hanging-pot', 8, 32, 1, [0, 38]).dangle('banner', 6, 64, 1).dangle('cobweb', 8, 16, 1, [40, 50]);
  map.hang('painting', 10).hang('clock', 4).hang('shelf', 8, 1, 2).hang('sconce', 8, 0, 2, 2, [40, 52]);
  map.strew('half-mask', 5).strew('barrel', 10, 1, 2, [40, 52]).strew('books', 8).strew('flowerpot', 12, 0, 2, [0, 40]).strew('pigeons', 10, 1, 2, [0, 40]).strew('cat', 4).strew('sacks', 5, 1, 2, [40, 52]).strew('fern', 8);
  return map;
}

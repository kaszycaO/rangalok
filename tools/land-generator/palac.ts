import { Canvas } from './kit.ts';

/** Pałac: courtyards between towers of marble, terraces rising to the great hall in the middle, kitchens below. */
export function palac(): Canvas {
  const map = new Canvas({ id: 'palac', name: 'Pałac', stage: 4, theme: 'rangmahal', natives: ['specialVampire', 'lightVampire'] }, 200, 55);
  const ground = 'ground-rangmahal';
  map.ground(0, 44, 200, ground);
  // Terraces up to the great hall.
  map.ground(66, 41, 68, ground).ground(72, 38, 56, ground);
  // Kitchens under all of it.
  map.carve(6, 47, 188, 5).wall(6, 47, 188, 5, 'wall-sandstone');
  map.carve(76, 42, 48, 5).wall(76, 42, 48, 5, 'wall-sandstone').fill(82, 47, 10, 1, 'planks').fill(108, 47, 10, 1, 'planks');
  map.steps(78, 49, 1, 1, 0, 3, 'planks').steps(94, 49, 1, 1, 0, 3, 'planks').steps(104, 49, 1, 1, 0, 3, 'planks').steps(119, 49, 1, 1, 0, 3, 'planks');
  for (const c of [34, 98, 160]) map.carve(c, 52, 4, 3);
  for (const c of [8, 56, 139, 187]) map.shaft(c, 44, 52, 4, 'wall-sandstone');

  map.house({ c: 16, w: 30, base: 44, floors: [36, 28, 20, 12], wall: 'wall-plaster-pink', floor: 'wall-marble', roof: 'roof-red' });
  map.house({ c: 76, w: 48, base: 38, floors: [30, 22, 13], wall: 'wall-marble', floor: 'wall-marble', roof: 'roof-teal' });
  map.house({ c: 152, w: 32, base: 44, floors: [36, 27, 19, 11], wall: 'wall-plaster-pink', floor: 'wall-marble', roof: 'roof-red' });
  const stair = (c: number, bottom: number, top: number): void => {
    map.carve(c, top, 5, 1).climb(c, bottom, top, 5, 'planks', 2);
  };
  stair(106, 38, 30);
  stair(90, 30, 22);
  // Bridges between the towers and the hall, and the small towers in the courtyards.
  map.steps(47, 27, 2, 4, 0, 3, 'cloth-purple').steps(67, 27, 2, 4, 0, 3, 'cloth-purple').steps(47, 13, 7, 4, 0, 3, 'cloth-red').steps(125, 27, 2, 4, 0, 3, 'cloth-purple').steps(147, 27, 1, 4, 0, 3, 'cloth-purple').steps(125, 13, 7, 4, 0, 3, 'cloth-teal');
  map.wall(57, 20, 8, 24, 'wall-sandstone').climb(56, 44, 20, 10, 'planks', 4).fill(55, 20, 12, 1, 'roof-teal').carve(56, 20, 4, 1);
  map.wall(136, 20, 8, 24, 'wall-sandstone').climb(135, 41, 20, 10, 'planks', 4).fill(134, 20, 12, 1, 'roof-teal').carve(141, 20, 4, 1);
  map.steps(47, 20, 2, 4, 0, 3, 'planks').steps(68, 21, 2, 4, 0, 3, 'planks').steps(125, 21, 2, 5, 0, 3, 'planks').steps(147, 19, 1, 1, 0, 4, 'planks');
  map.steps(12, 33, 1, 1, 0, 3, 'planks').fill(2, 32, 9, 1, 'roof-teal').steps(3, 41, 3, 3, -3, 3, 'planks').steps(186, 33, 1, 1, 0, 3, 'planks').fill(189, 32, 9, 1, 'roof-teal').steps(194, 41, 3, -3, -3, 3, 'planks');
  map.fill(96, 5, 8, 1, 'roof-red').fill(28, 4, 6, 1, 'roof-red').fill(165, 3, 6, 1, 'roof-red');
  map.hard([100, 4], [31, 3], [168, 2]);

  map.place('start', [52, 43]).spread('start', 4).spread('statue', 9).spread('chest', 42);
  map.decor('rangoli-done', [62, 43], [147, 43]);
  map.strew('diyas', 10).strew('urn', 8).strew('marigolds', 7).strew('fountain', 3, 2, 3, [38, 45]).strew('statue', 4, 1, 4);
  map.string(48, 32, 2).string(66, 32, 2).string(126, 32, 2).string(145, 32, 2);
  map.dangle('curtain', 10, 64, 1).dangle('banner', 10, 64, 1).dangle('chandelier', 12, 48, 1).dangle('drape', 12, 32, 1).dangle('toran', 14, 16, 1).dangle('lantern-long', 12, 48).dangle('lantern-pink', 10, 48).dangle('birdcage', 4, 48);
  map.hang('tapestry', 10, 1, 3).hang('sconce', 14, 0, 2).hang('shelf', 6, 1, 2, 2, [44, 52]);
  map.strew('vase', 12).strew('candles', 12).strew('basket', 6, 1, 2, [44, 52]).strew('barrel', 6, 1, 2, [44, 52]).strew('fern', 6).strew('flowerpot', 8, 0).strew('cat', 3);
  return map;
}

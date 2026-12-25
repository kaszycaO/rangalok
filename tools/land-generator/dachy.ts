import { Canvas } from './kit.ts';

/** Dachy bazaru: houses with rooms and roofs over a street of stalls, gaps between them down to nothing. */
export function dachy(): Canvas {
  const map = new Canvas({ id: 'dachy', name: 'Dachy bazaru', stage: 1, theme: 'bazar' }, 200, 55);
  const street = 48;
  map.ground(0, street, 200);
  for (const [c, w] of [[46, 4], [98, 5], [151, 4]] as const) map.carve(c, street, w, 7);

  const house = (c: number, w: number, floors: number[], wall: string, roof: string): Canvas => map.house({ c, w, base: street, floors, wall, roof });
  house(6, 34, [41, 34, 27], 'wall-plaster-yellow', 'roof-red');
  house(56, 36, [40, 32, 24, 17], 'wall-plaster-pink', 'roof-teal');
  house(110, 34, [41, 34, 26], 'wall-sandstone', 'roof-red');
  house(160, 34, [40, 32, 24, 16], 'wall-plaster-blue', 'roof-teal');

  // Awnings and planks between the houses, at every height: the loops.
  map.steps(42, 38, 3, 4, 0, 3, 'cloth-red');
  map.steps(41, 27, 4, 4, -1, 3, 'cloth-teal');
  map.steps(94, 36, 4, 4, 1, 3, 'cloth-purple');
  map.steps(93, 20, 5, 4, 1, 3, 'cloth-red');
  map.steps(146, 37, 4, 4, 0, 3, 'cloth-teal');
  map.steps(145, 24, 4, 4, -1, 3, 'cloth-purple');
  // Towers over the roofs.
  map.fill(18, 21, 12, 1, 'roof-teal').steps(12, 24, 1, 1, 0, 4, 'planks');
  map.fill(120, 20, 14, 1, 'roof-teal').steps(114, 23, 1, 1, 0, 4, 'planks');
  map.fill(68, 11, 12, 1, 'roof-red').steps(62, 14, 1, 1, 0, 4, 'planks');
  map.fill(172, 10, 12, 1, 'roof-red').steps(166, 13, 1, 1, 0, 4, 'planks');

  // Up there only with a Podskok.
  map.fill(98, 11, 4, 1, 'cloth-teal').fill(148, 13, 4, 1, 'cloth-red');
  map.hard([100, 10], [150, 12]);

  map.place('start', [20, 47], [74, 47], [128, 47], [178, 47], [30, 26]);
  map.place('statue', [28, 47], [84, 47], [134, 47], [186, 47], [22, 33], [74, 23], [126, 25], [176, 31], [178, 23]);
  map.chests(
    [3, 47], [14, 47], [36, 40], [30, 40], [12, 33], [30, 33], [10, 26], [24, 20], [42, 47], [43, 37],
    [62, 47], [66, 39], [82, 39], [60, 31], [80, 31], [66, 23], [82, 16], [62, 16], [74, 10], [95, 47],
    [106, 47], [120, 47], [120, 40], [136, 40], [114, 33], [130, 33], [121, 25], [127, 19], [147, 47], [156, 47],
    [168, 47], [172, 39], [188, 39], [166, 31], [190, 23], [168, 15], [183, 15], [178, 9], [197, 47],
  );
  map.decor('stall-red', [10, 47], [70, 47], [142, 47]).decor('stall-teal', [38, 47], [104, 47], [164, 47]);
  map.decor('marigolds', [16, 40], [70, 31], [124, 33], [180, 31]).decor('diyas', [26, 26], [78, 16], [130, 25], [182, 15]);
  map.decor('pots', [32, 47], [90, 47], [138, 47], [192, 47]).decor('spices', [22, 47], [80, 47], [132, 47]);
  // Strings of lanterns over the streets, lanterns under every floor and awning.
  map.string(40, 43, 4).string(91, 42, 5).string(144, 43, 4).string(40, 33, 4).string(144, 31, 4).string(91, 27, 5);
  map.dangle('lantern-long', 14, 48).dangle('lantern-pink', 12, 48).dangle('lantern-teal', 12, 48).dangle('bunting', 14, 16, 1).dangle('toran', 10, 16, 1).dangle('hanging-pot', 8, 32, 1);
  map.hang('tapestry', 8, 1, 3).hang('shelf', 8, 1, 2).hang('sconce', 8, 0, 2);
  map.strew('sacks', 8).strew('barrel', 8).strew('basket', 10).strew('flowerpot', 12, 0).strew('cat', 4).strew('charpai', 4, 1).strew('marigolds', 6).strew('diyas', 8).strew('pigeons', 6, 1, 2, [0, 28]);
  return map;
}

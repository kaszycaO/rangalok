import { Canvas } from './kit.ts';

/** Ghaty: two banks of stone stairs down to a river crossed on boats, tunnels under the stairs, chhatri over them. */
export function ghaty(): Canvas {
  const map = new Canvas({ id: 'ghaty', name: 'Ghaty', stage: 2, theme: 'ghaty', natives: ['waterVampire'] }, 200, 55);
  const stone = 'ground-ghaty';
  const vault = 'wall-sandstone';
  map.ground(0, 27, 26, stone);
  for (let at = 0; at < 6; at++) map.ground(26 + at * 9, 30 + at * 3, 9, stone);
  map.ground(80, 48, 7, stone).ground(113, 48, 7, stone);
  for (let at = 0; at < 7; at++) map.ground(120 + at * 7, 45 - at * 3, 7, stone);
  map.ground(169, 25, 31, stone);
  // The river: open to the bottom, boats and posts a jump apart.
  map.wall(87, 50, 26, 5, 'water');
  map.fill(90, 48, 7, 1, 'planks').fill(99, 47, 6, 1, 'planks').fill(107, 48, 5, 1, 'planks');
  map.fill(101, 44, 2, 1, 'planks').fill(105, 42, 4, 1, 'planks').fill(94, 43, 4, 1, 'planks');

  // Under the stairs: two storeys of vaults on the left, one long hall on the right, both open to the river.
  map.carve(8, 48, 72, 4).carve(80, 49, 4, 3).carve(8, 38, 34, 5).wall(8, 38, 34, 14, 'wall-sandstone').wall(42, 48, 38, 4, 'wall-sandstone');
  map.shaft(8, 27, 43, 4, vault).shaft(20, 43, 52, 4, vault).shaft(37, 33, 43, 4, vault).shaft(55, 39, 52, 4, vault).shaft(80, 48, 52, 4, vault);
  map.carve(114, 49, 78, 4).wall(114, 49, 78, 4, vault).shaft(114, 48, 53, 4, vault);
  map.carve(149, 38, 43, 5).wall(149, 38, 43, 5, vault).shaft(186, 25, 43, 4, vault).shaft(168, 43, 53, 4, vault).shaft(149, 33, 43, 4, vault);
  map.carve(140, 53, 4, 2).carve(32, 52, 4, 3);

  // Temples on both banks and chhatri on posts over the stairs.
  map.house({ c: 14, w: 22, base: 27, floors: [19, 12], wall: 'wall-sandstone', roof: 'roof-red' });
  map.house({ c: 164, w: 21, base: 25, floors: [18, 11], wall: 'wall-plaster-pink', roof: 'roof-teal' });
  const chhatri = (c: number, r: number, w: number, down: number): void => {
    map.wall(c + 1, r + 1, 1, down, 'wall-sandstone').wall(c + w - 2, r + 1, 1, down, 'wall-sandstone').fill(c, r, w, 1, 'roof-red');
  };
  chhatri(42, 27, 9, 8);
  chhatri(56, 32, 9, 9);
  chhatri(70, 37, 8, 8);
  chhatri(120, 36, 8, 8);
  chhatri(132, 30, 9, 8);
  chhatri(146, 25, 9, 8);
  map.steps(37, 28, 1, 1, 0, 3, 'planks').steps(52, 29, 1, 1, 0, 3, 'planks').steps(66, 35, 1, 1, 0, 3, 'planks').steps(80, 35, 1, 1, 0, 3, 'planks');
  map.steps(129, 33, 1, 1, 0, 2, 'planks').steps(142, 28, 1, 1, 0, 3, 'planks').steps(157, 22, 1, 1, 0, 5, 'planks');
  // The rope bridge from bank to bank, high over the river.
  map.steps(84, 33, 9, 4, 0, 3, 'cloth-purple').steps(54, 24, 2, 4, 1, 3, 'cloth-teal').steps(96, 30, 1, 1, 0, 7, 'roof-teal');
  map.steps(76, 41, 3, 4, 1, 3, 'planks').steps(112, 42, 2, 4, -1, 3, 'planks');

  map.fill(97, 24, 6, 1, 'cloth-red').fill(48, 18, 5, 1, 'cloth-red');
  map.hard([100, 23], [50, 17]);
  map.place('start', [75, 44]).spread('start', 4).spread('statue', 9).spread('chest', 38);
  map.decor('boat', [93, 47], [102, 46]).decor('chhatri', [24, 11], [174, 10]);
  map.dangle('lantern-long', 14, 48).dangle('lantern-pink', 10, 48).dangle('toran', 18, 16, 1).dangle('bunting', 8, 16, 1).dangle('hanging-pot', 8, 32, 1).dangle('ivy', 6, 48, 1).dangle('birdcage', 5, 48);
  map.hang('tapestry', 8, 1, 3).hang('sconce', 14, 0, 2).hang('shelf', 5, 1, 2);
  map.strew('basket', 8).strew('candles', 10).strew('flowerpot', 8, 0).strew('pigeons', 8, 1, 2, [0, 46]).strew('sacks', 6).strew('vase', 6).strew('cat', 3);
  map.strew('diyas', 10).strew('parasol', 5, 1, 4, [0, 48]).strew('marigolds', 8).strew('urn', 6).strew('pots', 5);
  return map;
}

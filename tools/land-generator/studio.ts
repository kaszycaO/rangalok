import { Canvas } from './kit.ts';

/** Studio filmowe: three halls with sets inside, scaffolds and catwalks under the ceilings, stores underneath. */
export function studio(): Canvas {
  const map = new Canvas({ id: 'studio', name: 'Studio filmowe', stage: 3, theme: 'interior', natives: ['lightVampire'] }, 200, 55);
  const floor = 42;
  map.ground(0, floor, 200, 'ground-interior');
  // The halls: walls with doorways on the ground and at the catwalks, one long roof broken by hatches.
  map.fill(0, 8, 200, 2, 'roof-grey').wall(0, 10, 200, 32, 'wall-grey');
  for (const c of [64, 134]) map.fill(c, 10, 3, 32, 'wall-brick').carve(c, 37, 3, 5).carve(c, 23, 3, 5).carve(c, 12, 3, 4);
  // Catwalks at two heights, with gaps to drop through.
  for (const [c, w] of [[4, 20], [28, 36], [67, 22], [94, 40], [137, 24], [166, 30]] as const) map.fill(c, 28, w, 1, 'planks');
  for (const [c, w] of [[10, 26], [41, 23], [67, 34], [106, 28], [137, 36], [178, 18]] as const) map.fill(c, 16, w, 1, 'planks');
  // Scaffolds: the ways up.
  const scaffold = (c: number, bottom: number, top: number, w = 7): void => {
    map.wall(c, top, 1, bottom - top, 'planks').wall(c + w - 1, top, 1, bottom - top, 'planks').carve(c, top, w, 1).climb(c, bottom, top, w, 'planks', 3);
  };
  scaffold(23, floor, 28);
  scaffold(52, floor, 28);
  scaffold(88, floor, 28);
  scaffold(124, floor, 28);
  scaffold(160, floor, 28);
  scaffold(188, floor, 28);
  scaffold(35, 28, 16);
  scaffold(12, 28, 16);
  scaffold(100, 28, 16);
  scaffold(72, 28, 16);
  scaffold(172, 28, 16);
  scaffold(142, 28, 16);
  // Sets: a palace, a street, a stair to nowhere.
  map.wall(31, 33, 18, 9, 'wall-plaster-pink').fill(30, 35, 20, 1, 'cloth-red').steps(28, 39, 1, 1, 0, 2, 'planks').steps(27, 38, 1, 1, 0, 3, 'planks').wall(36, 37, 1, 2, 'window-lit').wall(43, 37, 1, 2, 'window-lit');
  map.wall(99, 34, 20, 8, 'wall-plaster-blue').fill(98, 36, 10, 1, 'roof-teal').fill(112, 34, 9, 1, 'roof-red').fill(108, 39, 4, 1, 'planks').wall(103, 38, 1, 2, 'window-lit').wall(115, 37, 1, 2, 'window-lit');
  map.fill(142, 39, 14, 1, 'wall-marble').fill(145, 36, 11, 1, 'wall-marble').fill(148, 33, 8, 1, 'wall-marble');
  map.wall(172, 34, 14, 8, 'wall-sandstone').fill(171, 35, 15, 1, 'cloth-purple').fill(168, 39, 3, 1, 'planks');
  // Boxes hung halfway between the catwalks.
  map.fill(46, 22, 9, 1, 'cloth-teal').fill(82, 22, 10, 1, 'cloth-purple').fill(116, 22, 9, 1, 'cloth-teal').fill(153, 22, 10, 1, 'cloth-red');
  map.steps(42, 25, 1, 1, 0, 3, 'planks').steps(56, 19, 1, 1, 0, 3, 'planks').steps(92, 25, 1, 1, 0, 2, 'planks').steps(112, 25, 1, 1, 0, 3, 'planks').steps(126, 19, 1, 1, 0, 3, 'planks').steps(149, 25, 1, 1, 0, 3, 'planks').steps(164, 19, 1, 1, 0, 3, 'planks');
  // The stores: rooms under the halls, two Dziury between them.
  map.carve(6, 46, 188, 5).wall(6, 46, 188, 5, 'wall-cellar');
  for (const c of [60, 130]) map.carve(c, 51, 4, 4);
  for (const c of [36, 80, 106, 152]) map.fill(c, 46, 6, 2, 'wall-grey-brick');
  for (const c of [14, 68, 118, 164, 184]) map.shaft(c, floor, 51, 4, 'wall-cellar');
  // Over the roof.
  for (const c of [30, 112, 180]) map.carve(c, 8, 5, 2).climb(c, 16, 8, 5, 'planks', 2);

  map.fill(70, 3, 5, 1, 'cloth-red').fill(150, 3, 5, 1, 'cloth-red');
  map.hard([72, 2], [152, 2]);
  map.place('start', [75, 41]).spread('start', 4).spread('statue', 9).spread('chest', 40);
  map.strew('spotlight', 8, 1, 4, [26, 43]).strew('film-camera', 6, 1, 3).strew('director-chair', 5).strew('scaffold', 4, 2, 4, [40, 52]).strew('clapper', 5);
  map.dangle('curtain', 10, 64, 1).dangle('lamp-hung', 18, 48, 1, [0, 41]).dangle('cables', 18, 24, 1).dangle('bulb', 16, 32, 0, [42, 52]).dangle('drape', 8, 32, 1, [28, 41]).dangle('cobweb', 6, 16, 1, [42, 52]);
  map.hang('poster', 14, 1, 3).hang('clock', 4).hang('shelf', 10, 1, 2);
  map.strew('reels', 12).strew('books', 6).strew('barrel', 8, 1, 2, [44, 52]).strew('sacks', 5, 1, 2, [44, 52]).strew('vase', 5).strew('fern', 8).strew('cat', 3);
  return map;
}

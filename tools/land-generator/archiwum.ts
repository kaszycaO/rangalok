import { Canvas } from './kit.ts';

/** Archiwum: a mine of paper. Corridors cut in grey brick at five depths, wells of shelves joining them. */
export function archiwum(): Canvas {
  const map = new Canvas({ id: 'archiwum', name: 'Archiwum', stage: 4, theme: 'interior', natives: ['specialVampire', 'clerkVampire'] }, 200, 55);
  map.fill(0, 0, 200, 55, 'wall-grey-brick');
  const room = (c: number, floor: number, w: number, h: number, wall = 'wall-cellar'): void => {
    map.carve(c, floor - h, w, h).wall(c, floor - h, w, h, wall);
  };
  // Corridors, from the top: each ends in a well at both ends.
  room(4, 12, 60, 7);
  room(78, 12, 46, 8);
  room(138, 12, 58, 7);
  room(4, 22, 84, 6);
  room(100, 22, 96, 6);
  room(4, 32, 50, 6);
  room(64, 32, 72, 7);
  room(148, 32, 48, 6);
  room(4, 42, 90, 6);
  room(106, 42, 90, 6);
  room(4, 51, 192, 5);
  // The great reading room in the middle, over two depths.
  room(84, 42, 34, 17, 'wall-grey');
  map.fill(64, 32, 20, 1, 'planks').fill(118, 32, 18, 1, 'planks').fill(94, 36, 14, 1, 'planks').steps(86, 39, 1, 1, 0, 5, 'planks').steps(111, 39, 1, 1, 0, 5, 'planks').steps(86, 33, 1, 1, 0, 5, 'planks').steps(111, 33, 1, 1, 0, 5, 'planks').steps(93, 30, 2, 11, 0, 4, 'planks');
  const wells: [number, number, number][] = [
    [8, 12, 22], [56, 12, 22], [82, 12, 22], [116, 12, 22], [142, 12, 22], [188, 12, 22],
    [28, 22, 32], [68, 22, 32], [128, 22, 32], [166, 22, 32],
    [8, 32, 42], [46, 32, 42], [152, 32, 42], [188, 32, 42],
    [26, 42, 51], [74, 42, 51], [122, 42, 51], [170, 42, 51],
  ];
  for (const [c, top, bottom] of wells) map.shaft(c, top, bottom, 4, 'wall-cellar');
  // The top corridors joined over the wells.
  room(64, 12, 14, 4);
  room(124, 12, 14, 4);
  room(54, 32, 10, 4);
  room(136, 32, 12, 4);
  for (const c of [52, 98, 146]) map.carve(c, 51, 4, 4);
  // Shelves to stand on along the longer walks.
  for (const [c, r] of [[20, 9], [36, 9], [94, 8], [156, 9], [172, 9], [40, 19], [110, 19], [152, 19], [178, 19], [16, 39], [60, 39], [134, 39], [178, 39], [14, 48], [40, 48], [62, 48], [110, 48], [134, 48], [158, 48], [184, 48]] as const) map.fill(c, r, 6, 1, 'planks');

  map.hard([97, 7]);
  map.place('start', [100, 41]).spread('start', 4).spread('statue', 9).spread('chest', 42);
  map.strew('paper-tower', 12, 1, 4).strew('papers', 14).strew('desk', 8, 2);
  map.strew('bookcase', 16, 1, 4).dangle('lamp-hung', 20, 48, 1).dangle('bulb', 24, 32).dangle('cobweb', 16, 16, 1).dangle('cables', 10, 24, 1);
  map.hang('frame-grey', 10, 1).hang('shelf', 16, 1, 2).hang('clock', 6).hang('sconce', 8, 0, 2);
  map.strew('books', 20).strew('barrel', 6).strew('candles', 10).strew('fern', 6).strew('cat', 3);
  return map;
}

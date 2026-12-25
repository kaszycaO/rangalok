import { Canvas } from './kit.ts';

/** Ogrody pałacowe: a hedge maze with two storeys of walks between pools, pergolas and a hanging garden over it. */
export function ogrody(): Canvas {
  const map = new Canvas({ id: 'ogrody', name: 'Ogrody pałacowe', stage: 2, theme: 'ogrody', natives: ['hedgeVampire'] }, 200, 55);
  const lawn = 49;
  map.ground(0, lawn, 200, 'ground-ogrody');
  for (const c of [40, 88, 134, 172]) map.carve(c, lawn, 4, 6).wall(c, lawn + 2, 4, 4, 'water');

  /** A block of the maze: hedges for floors, broken where one climbs, and hedge posts that leave a passage above. */
  const maze = (c: number, w: number, floors: number[], flip: boolean): void => {
    floors.forEach((row, index) => {
      const under = floors[index - 1] ?? lawn;
      map.fill(c, row, w, 2, 'hedge');
      const left = (index % 2 === 0) !== flip;
      const gap = left ? c + 4 : c + w - 9;
      map.carve(gap, row, 5, 2).climb(gap, under, row + 1, 5, 'planks', 2);
      // Another way, in the middle of the longer walks.
      if (w > 34 && index % 2 === 1) map.carve(c + Math.floor(w / 2), row, 5, 2).climb(c + Math.floor(w / 2), under, row + 1, 5, 'planks', 2);
      // Stumps to jump over: the walk is never a straight run.
      for (let at = c + 14 + (index % 3) * 3; at < c + w - 14; at += 13) if (!map.isSolid(at, row - 2)) map.fill(at, row - 2, 2, 2, 'hedge');
    });
  };
  maze(4, 34, [41, 33], false);
  maze(48, 38, [41, 33, 25], true);
  maze(96, 36, [41, 32], false);
  maze(142, 28, [41, 33, 25], true);
  maze(178, 21, [41], false);

  // Pergolas between the blocks.
  map.steps(38, 38, 3, 3, 0, 2, 'planks').steps(39, 30, 2, 5, -1, 3, 'planks').steps(87, 37, 2, 5, 0, 3, 'planks').steps(87, 29, 2, 5, 1, 3, 'planks');
  map.steps(133, 36, 2, 5, 0, 3, 'planks').steps(133, 30, 2, 5, -1, 3, 'planks').steps(170, 37, 2, 4, 1, 3, 'planks').steps(171, 28, 3, 5, 2, 3, 'planks');
  // The hanging garden: long beds on posts over the maze.
  const bed = (c: number, r: number, w: number): void => {
    map.fill(c, r, w, 1, 'ground-ogrody').wall(c + 2, r + 1, 1, 5, 'planks').wall(c + w - 3, r + 1, 1, 5, 'planks');
  };
  bed(10, 24, 20);
  bed(100, 23, 26);
  bed(58, 17, 18);
  bed(148, 17, 18);
  bed(182, 25, 14);
  map.steps(5, 30, 2, 2, -3, 3, 'planks').steps(32, 23, 3, 5, 0, 3, 'cloth-teal').steps(50, 23, 2, 4, -3, 3, 'planks');
  map.steps(97, 29, 1, 3, 0, 3, 'planks').steps(95, 26, 1, 1, 0, 3, 'planks').steps(78, 18, 4, 5, 1, 3, 'cloth-purple');
  map.steps(128, 23, 3, 5, 0, 3, 'cloth-teal').steps(144, 22, 1, 1, 0, 3, 'planks').steps(145, 19, 1, 1, 0, 2, 'planks').steps(167, 20, 1, 1, 0, 3, 'planks').steps(172, 22, 2, 5, 1, 3, 'planks');

  map.fill(38, 14, 5, 1, 'cloth-red').fill(110, 13, 5, 1, 'cloth-red');
  map.steps(45, 17, 2, 4, 0, 3, 'cloth-red');
  map.hard([112, 12]);
  map.place('start', [94, 48]).spread('start', 4).spread('statue', 9).spread('chest', 38);
  map.decor('fountain', [20, 48], [66, 48], [156, 48]);
  map.dangle('ivy', 24, 48, 1).dangle('hanging-pot', 14, 32, 1).dangle('toran', 12, 16, 1).dangle('lantern-long', 10, 48).dangle('lantern-teal', 8, 48).dangle('birdcage', 6, 48);
  map.strew('bush', 14).strew('flowerpot', 14, 0).strew('fern', 10).strew('pigeons', 6).strew('basket', 4).strew('cat', 3).strew('candles', 6).strew('vase', 6);
  map.strew('topiary', 9, 1, 3).strew('urn', 8).strew('marigolds', 8).strew('bench-color', 5);
  return map;
}

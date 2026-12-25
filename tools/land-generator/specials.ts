import { Canvas } from './kit.ts';

/** Nocny targ: one street of five stalls under lanterns, a roof to sit on, the Bramy at its end. */
export function targ(): Canvas {
  const map = new Canvas({ id: 'nocny-targ', name: 'Nocny targ', stage: 'market', theme: 'bazar' }, 74, 22);
  map.ground(0, 17, 74).fill(0, 0, 1, 22).fill(73, 0, 1, 22);
  map.wall(12, 8, 38, 9, 'wall-plaster-blue');
  for (let c = 15; c < 48; c += 6) map.wall(c, 10, 1, 2, 'window-lit');
  map.fill(10, 7, 18, 1, 'roof-teal').fill(34, 7, 18, 1, 'roof-red').steps(4, 14, 3, 2, -3, 3, 'planks').steps(56, 14, 3, -2, -3, 3, 'planks');
  map.place('start', [6, 16]).place('gate', [61, 16], [67, 16]);
  map.stall('safed', 10, 16).stall('dadi', 17, 16).stall('hulia', 26, 16).stall('sovereign', 35, 16).stall('artist', 44, 16);
  map.decor('stall-red', [15, 16], [33, 16]).decor('stall-teal', [24, 16], [42, 16]);
  map.decor('diyas', [64, 16], [13, 6], [47, 6]).decor('marigolds', [20, 6], [40, 6]).decor('pots', [53, 16]);
  map.dangle('lantern-long', 4, 48).dangle('lantern-pink', 4, 48).dangle('lantern-teal', 3, 48).dangle('bunting', 5, 16, 1).string(52, 9, 5);
  map.strew('basket', 3).strew('sacks', 2).strew('flowerpot', 4, 0).strew('cat', 1);
  return map;
}

/** Sala Tronowa: closed, flat, ledges at three heights to get over whatever runs along the floor. */
export function tron(): Canvas {
  const map = new Canvas({ id: 'sala-tronowa', name: 'Sala Tronowa', stage: 'throne', theme: 'tron' }, 62, 24);
  map.ground(0, 20, 62).fill(0, 0, 1, 24).fill(61, 0, 1, 24).fill(0, 0, 62, 1);
  map.wall(1, 4, 60, 16, 'wall-marble');
  for (let c = 6; c < 58; c += 8) map.wall(c, 6, 2, 3, 'window-grey');
  for (const c of [7, 48]) map.fill(c, 17, 7, 1, 'cloth-purple');
  for (const c of [15, 40]) map.fill(c, 14, 7, 1, 'cloth-purple');
  map.fill(26, 11, 10, 1, 'cloth-red');
  map.place('start', [9, 19]).place('throne', [46, 19]);
  map.decor('throne', [52, 19]).decor('paper-tower', [3, 19], [58, 19]).decor('papers', [30, 19]);
  map.dangle('drape', 12, 32, 1, [0, 1]).dangle('chandelier', 4, 48, 1, [0, 1]).dangle('toran', 5, 16, 1, [8, 18]);
  map.hang('tapestry', 5, 1, 3, 4).hang('sconce', 6, 0, 2, 3).strew('candles', 5).strew('vase', 4);
  return map;
}

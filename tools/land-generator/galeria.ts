import { Canvas } from './kit.ts';

/** Galeria sztuki: marble halls around two open wells, exhibits hung in the air, a depot below and terraces above. */
export function galeria(): Canvas {
  const map = new Canvas({ id: 'galeria-sztuki', name: 'Galeria', stage: 3, theme: 'interior', natives: ['clerkVampire'] }, 200, 55);
  const base = 49;
  map.ground(0, base, 200, 'ground-interior').wall(4, 1, 192, 48, 'wall-marble');
  for (const c of [62, 130]) map.carve(c, base, 4, 6);
  // Three wings of three floors; the wells between them are crossed on plinths and frames.
  const wing = (c: number, w: number, floors: number[], roof: string): void => {
    map.house({ c, w, base, floors, wall: 'wall-plaster-yellow', floor: 'wall-marble', roof, window: 'window-grey' });
  };
  wing(4, 50, [41, 32, 23, 14], 'roof-grey');
  wing(76, 44, [40, 30, 21], 'roof-teal');
  wing(142, 52, [41, 33, 24, 15], 'roof-grey');
  // More stairs farther in, never one right over another: a jump needs the room above.
  const stair = (c: number, bottom: number, top: number): void => {
    map.carve(c, top, 5, 1).climb(c, bottom, top, 5, 'planks', 2);
  };
  stair(36, 49, 41);
  stair(18, 41, 32);
  stair(36, 32, 23);
  stair(102, 49, 40);
  stair(90, 40, 30);
  stair(176, 49, 41);
  stair(156, 41, 33);
  stair(176, 33, 24);
  // The wells: frames to stand on, at every floor.
  map.steps(55, 41, 5, 4, 0, 3, 'wall-sandstone').steps(56, 31, 5, 4, 0, 3, 'planks').steps(55, 22, 5, 4, 0, 3, 'wall-sandstone');
  map.steps(121, 40, 5, 4, 0, 3, 'wall-sandstone').steps(122, 31, 5, 4, 0, 3, 'planks').steps(121, 22, 5, 4, 0, 3, 'wall-sandstone');
  map.steps(56, 46, 2, 12, 0, 4, 'planks').steps(58, 37, 1, 1, 0, 3, 'planks').steps(66, 34, 1, 1, 0, 3, 'planks').steps(124, 46, 2, 12, 0, 4, 'planks').steps(134, 37, 1, 1, 0, 3, 'planks').steps(126, 34, 1, 1, 0, 3, 'planks');
  // Terraces over the middle wing, up to the dome.
  map.fill(88, 14, 20, 1, 'roof-red').steps(82, 18, 1, 1, 0, 4, 'planks').steps(85, 16, 1, 1, 0, 2, 'planks').steps(110, 17, 1, 1, 0, 4, 'planks');
  map.steps(55, 14, 7, 5, 0, 3, 'cloth-purple').steps(109, 13, 6, 5, 0, 3, 'cloth-teal');
  map.fill(94, 6, 8, 1, 'roof-red').fill(22, 5, 6, 1, 'roof-red');
  map.hard([98, 5], [25, 4]);

  map.place('start', [70, 48]).spread('start', 4).spread('statue', 9).spread('chest', 40);
  map.strew('statue', 7, 1, 4).hang('frame-grey', 12, 1).hang('frame', 9, 1).hang('painting', 12).strew('bench', 7).strew('urn', 6).strew('desk', 3, 2);
  map.dangle('chandelier', 14, 48, 1).dangle('lamp-hung', 12, 48, 1).dangle('drape', 12, 32, 1).dangle('bulb', 10, 32);
  map.hang('tapestry', 6, 1, 3).hang('sconce', 12, 0, 2).hang('clock', 3);
  map.strew('vase', 12).strew('fern', 12).strew('flowerpot', 8, 0).strew('books', 5).strew('cat', 3).strew('candles', 6);
  return map;
}

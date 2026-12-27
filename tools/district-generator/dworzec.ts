import { DistrictCanvas } from './kit.ts';

const W = 172;
/** Floors, by the row one stands on: the roofs of the wagons, the platforms, and the passage under them. */
const ROOFS = 26;
const GROUND = 40;
const UNDER = 54;

/**
 * Dworzec: a night express at the platform. One runs through its wagons or over their roofs; between the wagons one
 * climbs from one way to the other. A Hala at one end and a Nastawnia at the other open on both levels, and a passage
 * under the tracks joins them.
 */
export function dworzec(): DistrictCanvas {
  const map = new DistrictCanvas({ id: 'dworzec', name: 'Dworzec', theme: 'rangmahal' }, W, UNDER + 2);
  map.ground(0, GROUND, W, 'wall-grey-brick');

  // The Hala and the Nastawnia.
  map.fill(0, 17, 49, GROUND - 17, 'wall-brick').fill(146, 19, 26, GROUND - 19, 'wall-brick');
  map.room(13, GROUND, 34, 21, 'wall-plaster-yellow').room(148, GROUND, 11, 19, 'wall-plaster-blue');
  map.room(3, UNDER, 73, 11, 'bath-tiles').room(78, UNDER, 91, 11, 'wall-cellar');
  map.room(3, GROUND, 8, 5, 'bath-tiles').shaft(3, GROUND, UNDER, 4, 'bath-tiles');
  map.room(161, GROUND, 8, 5, 'wall-cellar').shaft(165, GROUND, UNDER, 4, 'wall-cellar');
  map.fill(0, 17, 49, 1, 'roof-teal').fill(146, 19, 26, 1, 'roof-red').fill(7, GROUND, 40, 1, 'wall-marble').fill(148, GROUND, 17, 1, 'planks').fill(49, GROUND, 97, 1, 'wall-grey').fill(3, UNDER, 73, 1, 'wall-marble');

  // The train: two wagons with an upper floor, and the engine.
  const wagon = (c: number, w: number, body: string, inside: string): void => {
    map.fill(c, ROOFS, w, GROUND - ROOFS, body).fill(c, ROOFS, w, 1, 'roof-grey').room(c + 2, GROUND, w - 4, 12, inside).fill(c, GROUND, w, 1, 'planks');
  };
  wagon(58, 27, 'upholstery', 'wallpaper-rose');
  wagon(91, 27, 'roof-teal', 'wallpaper-ochre');
  wagon(124, 14, 'drawers', 'wall-grey');
  map.fill(134, 24, 2, 2, 'roof-grey').fill(133, 23, 4, 1, 'roof-red');

  // The doors: from both ends of every wagon, of the Hala and the Nastawnia on both levels, and of the passage.
  map.door(47, GROUND, 'wall-brick').door(47, ROOFS, 'wall-brick').door(146, GROUND, 'wall-brick').door(146, ROOFS, 'wall-brick');
  map.door(58, GROUND, 'wallpaper-rose').door(83, GROUND, 'wallpaper-rose').door(91, GROUND, 'wallpaper-ochre').door(116, GROUND, 'wallpaper-ochre').door(124, GROUND, 'wall-grey').door(136, GROUND, 'wall-grey');
  map.door(11, GROUND, 'bath-tiles').door(159, GROUND, 'wall-cellar').door(76, UNDER, 'wall-cellar');

  /** A way up: ledges only 2 wide. */
  const steps = (...spots: [number, number][]): void => {
    for (const [c, r] of spots) map.fill(c, r, 2, 1, 'planks');
  };
  // Hala: galleries round it, up to the door over the platform.
  map.fill(39, ROOFS, 8, 1, 'planks').fill(13, ROOFS, 4, 1, 'planks').fill(13, 34, 12, 1, 'wall-marble').fill(31, 34, 9, 1, 'wall-marble').fill(20, 28, 16, 1, 'wall-marble');
  steps([27, 37], [17, 31], [37, 31]);
  // Peron: a canopy in front of the Hala, ledges between the wagons, awnings over the roofs.
  map.fill(49, ROOFS, 4, 1, 'cloth-red').fill(143, ROOFS, 3, 1, 'planks');
  steps([55, 37], [52, 34], [55, 31], [54, 28], [52, 23], [49, 20]);
  steps([85, 37], [89, 34], [85, 31], [88, 28], [118, 37], [122, 34], [118, 31], [121, 28], [138, 37], [141, 34], [138, 31], [140, 28], [141, 23], [144, 21]);
  map.fill(64, 20, 14, 1, 'roof-teal').fill(95, 20, 14, 1, 'roof-teal').fill(82, 17, 10, 1, 'cloth-purple');
  steps([61, 23], [79, 20], [93, 23], [110, 23]);
  // The upper floors of the wagons, the cab of the engine.
  map.fill(65, 34, 13, 1, 'planks').fill(98, 34, 13, 1, 'planks');
  steps([62, 37], [79, 37], [95, 37], [112, 37]);
  // Nastawnia: up to the door over the engine.
  map.fill(148, ROOFS, 4, 1, 'planks').fill(153, 34, 6, 1, 'planks');
  steps([150, 37], [150, 31], [154, 29]);
  // The passage and the luggage store.
  for (const c of [12, 32, 53]) map.fill(c, 48, 11, 1, 'wall-marble');
  for (const c of [84, 104, 126, 147]) map.fill(c, 48, 10, 1, 'planks');
  steps([24, 51], [44, 51], [65, 51], [95, 51], [115, 51], [123, 51], [144, 51]);

  // Windows, posts, wheels.
  for (const c of [15, 21, 28, 35, 43]) map.wall(c, 21, 2, 4, 'window-stained');
  for (const c of [61, 66, 71, 76, 80]) map.wall(c, 30, 2, 2, 'window-night').wall(c, 36, 2, 2, 'window-night');
  for (const c of [94, 99, 104, 109, 113]) map.wall(c, 30, 2, 2, 'window-lit').wall(c, 36, 2, 2, 'window-lit');
  for (const c of [127, 133]) map.wall(c, 30, 2, 3, 'window-lit');
  for (const c of [149, 153, 157]) map.wall(c, 22, 1, 3, 'window-lit');
  for (const c of [50, 66, 76, 97, 107]) map.wall(c, c === 50 ? 27 : 21, 1, c === 50 ? 13 : 5, 'wall-grey');

  // Who stands where.
  map.spot('start', [22, 39], [24, 39], [26, 39], [28, 39], [30, 39], [32, 39]);
  map.station('dadi', 15, 39).station('hulia', 18, 39).station('sovereign', 36, 39).station('artist', 104, 39).station('stanislaw', 71, 39);
  map.zone('hala', 'Hala dworca', 27, 39).zone('peron', 'Peron', 53, 39).zone('restauracyjny', 'Wagon restauracyjny', 73, 39).zone('sypialny', 'Wagon sypialny', 106, 39).zone('parowoz', 'Parowóz', 130, 39);
  map.zone('nastawnia', 'Nastawnia', 154, 39).zone('przejscie', 'Przejście podziemne', 40, 53).zone('bagaze', 'Skład bagaży', 118, 53);
  map.entry(14, 39).entry(44, 39).entry(28, 27).entry(14, 25).entry(51, 39).entry(87, 39).entry(120, 39).entry(63, 39).entry(114, 39).entry(157, 39).entry(5, 53).entry(167, 53);
  map.spot('motherSpot', [40, 39], [72, 25], [60, 53], [105, 25]);
  map.spot('hook', [34, 39], [36, 33], [74, 33], [102, 33], [80, 25], [130, 25], [38, 53], [110, 53]);
  map.bossArena(27, 39, 30, 5);
  map.spot('landing', [20, 33], [35, 33], [28, 27], [71, 19], [102, 19], [87, 16], [71, 33], [104, 33], [37, 47], [109, 47]);

  dress(map);
  return map;
}

/** Ozdoby, place by place: first the big ones by hand, then the small ones over what is left. */
function dress(map: DistrictCanvas): void {
  // Hala
  map.decor('kiosk', [41, 39]).decor('bench-color', [21, 39], [31, 39]);
  map.hung('chandelier', 48, [18, 20], [28, 20], [38, 20]);
  map.within(13, 46).hang('clock', 2, 1, 2, 2, [22, 38]).hang('poster', 4, 1, 3, 2, [22, 39]).hang('sconce', 6, 0, 2, 2, [22, 39]).dangle('bunting', 5, 16, 1, [26, 34]).strew('flowerpot', 5, 0, 2, [26, 40]).strew('sacks', 2, 1, 2, [34, 40]).strew('pigeons', 3, 1, 1, [26, 34]).strew('cat', 1, 1, 2, [34, 40]);
  // Peron
  map.decor('lamp-color', [57, 39]).string(110, 18, 5);
  map.within(49, 145).dangle('lantern', 6, 32, 0, [17, 20], 6).dangle('bunting', 6, 16, 1, [17, 20]).strew('pigeons', 7, 1, 1, [17, 26]).strew('sacks', 4, 1, 2, [26, 26]).strew('basket', 4, 1, 1, [20, 40]).strew('flowerpot', 4, 0, 2, [17, 40]);
  // The wagons
  map.decor('table-for-two', [66, 39], [76, 39]).decor('piano', [71, 33]).decor('charpai', [99, 39], [108, 39], [101, 33], [107, 33]);
  map.within(60, 82).dangle('lamp-hung', 3, 48, 1, [27, 27], 6).hang('painting-color', 3, 1, 2, 1, [29, 38]).strew('vase', 3, 1, 2, [34, 40]).strew('candles', 3, 1, 2, [34, 40]).dangle('drape', 2, 32, 1, [34, 34], 5);
  map.within(93, 115).dangle('lantern-pink', 3, 48, 0, [27, 27], 6).hang('shelf', 3, 1, 2, 1, [29, 38]).strew('books', 3, 1, 1, [34, 40]).strew('cat', 1, 1, 1, [34, 40]).strew('candles', 1, 1, 2, [34, 40]);
  map.within(126, 135).strew('barrel', 2, 1, 2).strew('sacks', 1, 1, 2).dangle('bulb', 2, 32, 0, [27, 27]);
  // Nastawnia
  map.within(148, 158).dangle('bulb', 2, 32, 0, [20, 20]).strew('desk', 1, 1, 2, [34, 34]).strew('papers', 2, 1, 2, [34, 40]).hang('clock', 1, 1, 2, 2, [22, 38]).hang('shelf', 2, 1, 2, 2, [22, 38]);
  // The passage, the luggage store
  map.within(3, 75).dangle('bulb', 6, 32, 0, [42, 42], 9).hang('poster', 6, 1, 3, 1, [44, 53]).strew('bench-color', 4, 1, 2, [54, 54]).strew('papers', 3, 1, 2, [48, 54]).strew('flowerpot', 3, 0, 2, [48, 48]).strew('bicycle', 1, 2, 3, [54, 54]).strew('cat', 1, 1, 2, [48, 54]);
  map.within(78, 168).dangle('bulb', 5, 32, 0, [42, 42], 12).dangle('cobweb', 6, 16, 1, [42, 48]).strew('sacks', 8, 1, 2, [48, 54]).strew('barrel', 7, 1, 2, [48, 54]).strew('basket', 6, 1, 1, [48, 54]).strew('carton', 6, 1, 2, [48, 54]);
  map.within();
}

import { DistrictCanvas } from './kit.ts';

const W = 152;
/** Floors, by the row one stands on: the edge of the well, two terraces, its bottom, and what lies under it. */
const TOP = 23;
const UPPER = 32;
const LOWER = 41;
const BOTTOM = 50;
const DEEP = 64;

/** The same place on the other side of the well. */
const mirror = (c: number, w = 1): number => W - c - w;

/**
 * Studnia schodkowa: an Indian stepwell, a V of terraces open to the sky with the way down on both sides and awnings
 * across. Everything else is inside its walls: a Świątynia and a Herbaciarnia on the edge, halls behind the terraces,
 * cisterns below. Each hall opens on the well and into a shaft, so both sides are rings that meet at the bottom.
 */
export function studnia(): DistrictCanvas {
  const map = new DistrictCanvas({ id: 'studnia', name: 'Studnia schodkowa', theme: 'ghaty' }, W, DEEP + 2);
  const both = (paint: (at: (c: number, w?: number) => number) => void): void => {
    paint((c) => c);
    paint(mirror);
  };

  // The V, and a house on each edge.
  map.ground(0, BOTTOM, W, 'wall-sandstone');
  both((at) => {
    map.fill(at(0, 26), TOP, 26, BOTTOM - TOP, 'wall-sandstone').fill(at(26, 16), UPPER, 16, BOTTOM - UPPER, 'wall-sandstone').fill(at(42, 16), LOWER, 16, BOTTOM - LOWER, 'wall-sandstone');
    map.fill(at(0, 24), 8, 24, TOP - 8, 'wall-sandstone');
  });

  // The halls behind the terraces.
  map.room(3, TOP, 19, 12, 'wall-plaster-yellow').room(mirror(3, 19), TOP, 19, 12, 'wall-plaster-pink');
  map.room(13, BOTTOM, 27, 15, 'wall-plaster-blue').room(40, BOTTOM, 16, 6, 'wall-plaster-blue');
  map.room(mirror(13, 11), LOWER, 11, 15, 'wall-cellar').room(mirror(24, 16), LOWER, 16, 6, 'wall-cellar');
  map.room(mirror(13, 43), BOTTOM, 43, 6, 'wall-marble');
  map.room(3, DEEP, 72, 11, 'wall-cellar').room(77, DEEP, 72, 11, 'wall-grey-brick');
  // The shafts, each open into the room it leads to and shut at its other end, with floor before the door.
  map.room(3, LOWER, 8, 5, 'wall-plaster-yellow').shaft(3, TOP, LOWER, 4, 'wall-plaster-yellow');
  map.room(mirror(3, 8), LOWER, 8, 5, 'wall-plaster-pink').shaft(mirror(3, 4), TOP, LOWER, 4, 'wall-plaster-pink');
  map.room(3, BOTTOM, 8, 5, 'wall-cellar').shaft(3, BOTTOM, DEEP, 4, 'wall-cellar');
  map.room(mirror(3, 8), BOTTOM, 8, 5, 'wall-grey-brick').shaft(mirror(3, 4), BOTTOM, DEEP, 4, 'wall-grey-brick');

  // Floors seen from their side: pale edges on the terraces, so the steps read as steps.
  both((at) => {
    map.fill(at(0, 24), 8, 24, 1, 'roof-red').fill(at(24, 2), TOP, 2, 1, 'wall-marble').fill(at(26, 16), UPPER, 16, 1, 'wall-marble').fill(at(42, 16), LOWER, 16, 1, 'wall-marble');
    map.fill(at(7, 15), TOP, 15, 1, 'planks');
  });
  map.fill(58, BOTTOM, 36, 1, 'wall-marble').fill(7, BOTTOM, 49, 1, 'planks').fill(mirror(7, 49), BOTTOM, 49, 1, 'enamel').fill(mirror(9, 31), LOWER, 31, 1, 'drawers');

  // The doors.
  map.door(22, TOP, 'wall-plaster-yellow').door(mirror(22, 2), TOP, 'wall-plaster-pink');
  map.door(40, LOWER, 'wall-plaster-blue').door(mirror(40, 2), LOWER, 'wall-cellar');
  map.door(56, BOTTOM, 'wall-plaster-blue').door(mirror(56, 2), BOTTOM, 'wall-marble');
  map.door(11, LOWER, 'wall-plaster-blue').door(mirror(11, 2), LOWER, 'wall-cellar');
  map.door(11, BOTTOM, 'wall-plaster-blue').door(mirror(11, 2), BOTTOM, 'wall-marble');
  map.door(75, DEEP, 'wall-cellar');

  /** A way up: ledges only 2 wide. */
  const steps = (...spots: [number, number][]): void => {
    for (const [c, r] of spots) map.fill(c, r, 2, 1, 'planks');
  };
  // The well: down both sides, up to the roofs of the houses, and across it on awnings.
  both((at) => {
    for (const [c, r] of [[64, 47], [61, 44], [48, 38], [45, 35], [32, 29], [29, 26], [56, 38], [68, 32], [27, 20], [30, 17], [27, 14], [24, 11]] as const) map.fill(at(c, 2), r, 2, 1, 'planks');
    map.fill(at(60, 12), 35, 12, 1, at(0) === 0 ? 'cloth-red' : 'cloth-teal');
    map.fill(at(36, 9), 26, 9, 1, at(0) === 0 ? 'cloth-teal' : 'cloth-purple');
  });
  map.fill(72, 29, 8, 1, 'roof-teal');
  // Świątynia, Herbaciarnia
  map.fill(10, 17, 8, 1, 'wall-marble').fill(mirror(9, 10), 17, 10, 1, 'cloth-red');
  steps([19, 20], [mirror(19, 2), 20]);
  // Galeria: a balcony at each door of the terraces, a walk between them.
  map.fill(13, LOWER, 6, 1, 'planks').fill(32, LOWER, 8, 1, 'planks').fill(20, 44, 9, 1, 'wall-marble');
  steps([17, 47], [30, 47]);
  // Skarbiec
  map.fill(mirror(14, 7), 35, 7, 1, 'planks');
  steps([mirror(22, 2), 38]);
  // Cysterna, Krypta
  for (const c of [14, 33, 53]) map.fill(c, 58, 10, 1, 'wall-marble');
  for (const c of [90, 110, 128]) map.fill(c, 58, 10, 1, 'planks');
  steps([26, 61], [46, 61], [65, 61], [86, 61], [103, 61], [123, 61]);

  // Water: at the bottom of the well, in the Łaźnia and the Cysterna.
  map.wall(66, BOTTOM - 1, 20, 1, 'water');
  for (const c of [102, 116, 130]) map.wall(c, BOTTOM - 2, 8, 2, 'water');
  for (const c of [12, 31, 51]) map.wall(c, DEEP - 2, 14, 2, 'water');
  // Niches in the risers of the terraces, windows of the houses, pillars.
  both((at) => {
    for (const c of [8, 13, 18]) map.wall(at(c, 1), 13, 1, 3, 'window-stained');
    for (const c of [15, 25, 37]) if (at(0) === 0) map.wall(c, 37, 1, 3, 'window-lit');
    map.wall(at(62, 1), 36, 1, 14, 'wall-marble').wall(at(70, 1), 36, 1, 14, 'wall-marble').wall(at(73, 1), 30, 1, 20, 'roof-teal');
    map.wall(at(37, 1), 27, 1, 5, 'wall-marble').wall(at(43, 1), 27, 1, 14, 'wall-marble');
  });

  // Who stands where.
  map.spot('start', [70, 49], [72, 49], [74, 49], [76, 49], [78, 49], [80, 49]);
  map.station('dadi', 59, 49).station('hulia', 66, 49).station('sovereign', 86, 49).station('artist', 12, 22).station('stanislaw', mirror(12), 22);
  map.zone('studnia', 'Dno studni', 76, 49).zone('swiatynia', 'Świątynia', 14, 22).zone('herbaciarnia', 'Herbaciarnia', mirror(14), 22).zone('galeria', 'Krużganek', 24, 49).zone('skarbiec', 'Skarbiec', mirror(16), 40);
  map.zone('laznia', 'Łaźnia', mirror(30), 49).zone('cysterna', 'Cysterna', 38, 63).zone('krypta', 'Krypta', 113, 63);
  map.entry(44, 40).entry(mirror(44), 40).entry(28, 31).entry(mirror(28), 31).entry(5, 22).entry(mirror(5), 22).entry(38, 49).entry(mirror(38), 40).entry(mirror(15), 49).entry(5, 63).entry(mirror(5), 63);
  map.spot('motherSpot', [90, 49], [76, 28], [44, 63], [mirror(26), 40]);
  map.spot('hook', [62, 49], [51, 40], [mirror(51), 40], [35, 31], [24, 43], [mirror(20), 49], [60, 63], [98, 63]);
  map.bossArena(76, 49, 24, 8);
  map.spot('landing', [65, 34], [86, 34], [40, 25], [mirror(40), 25], [24, 43], [14, 16], [mirror(14), 16], [mirror(16), 34], [38, 57], [115, 57]);

  dress(map);
  return map;
}

/** Ozdoby, place by place: first the big ones by hand, then the small ones over what is left. */
function dress(map: DistrictCanvas): void {
  // The well
  map.decor('chhatri', [76, 28], [40, 25], [mirror(40), 25]).decor('statue', [53, 40], [mirror(53), 40]).decor('parasol', [38, 31], [mirror(38), 31]);
  map.string(46, 27, 5).string(mirror(46, 20), 27, 5);
  map.within(26, 125).dangle('lantern', 6, 32, 0, [26, 35]).dangle('bunting', 6, 16, 1, [26, 35]).dangle('toran', 2, 16, 1, [29, 29]);
  map.strew('marigolds', 8, 1, 1, [32, 50]).strew('diyas', 6, 1, 1, [32, 50]).strew('flowerpot', 6, 0, 2, [32, 41]).strew('pigeons', 6, 1, 1, [23, 35]).strew('pots', 3, 1, 2, [41, 50]);
  for (const c of [12, mirror(12)]) map.decor('chhatri', [c - 5, 7], [c + 5, 7]).decor('pigeons', [c, 7]);
  // Świątynia
  map.decor('shrine', [13, 16]);
  map.within(3, 21).dangle('lamp-hung', 2, 48, 1, [10, 11], 8).hang('tapestry', 2, 1, 3, 2, [12, 22]).hang('sconce', 4, 0, 2, 2, [12, 22]).strew('candles', 3, 1, 2, [17, 23]).strew('marigolds', 3, 1, 1, [17, 23]).strew('diyas', 2, 1, 1, [17, 23]);
  // Herbaciarnia
  map.decor('stall-red', [mirror(17), 22]);
  map.within(mirror(21), mirror(3)).dangle('lantern-pink', 2, 48, 1, [10, 11], 8).hang('shelf', 3, 1, 2, 2, [12, 22]).hang('menu-board', 1, 1, 3, 2, [12, 22]).strew('spices', 2, 1, 2, [17, 23]).strew('pots', 2, 1, 2, [17, 23]).strew('cat', 1, 1, 2, [17, 23]);
  // Krużganek
  map.within(13, 55).dangle('chandelier', 3, 48, 1, [34, 34], 7).dangle('hanging-pot', 4, 32, 1, [41, 44]).hang('tapestry', 3, 1, 3, 2, [36, 49]).hang('painting-color', 4, 1, 2, 2, [36, 49]).hang('sconce', 5, 0, 2, 2, [36, 49]);
  map.strew('vase', 5, 1, 2, [41, 50]).strew('bench-color', 2, 1, 2, [50, 50]).strew('flowerpot', 4, 0, 2, [41, 50]);
  // Skarbiec
  map.within(mirror(39), mirror(13)).dangle('lantern-long', 3, 48, 0, [25, 25], 5).dangle('cobweb', 3, 16, 1, [34, 36]).hang('sconce', 4, 0, 2, 2, [27, 40]).hang('banner', 2, 1, 4, 1, [27, 40]).strew('urn', 4, 1, 2, [35, 41]).strew('vase', 3, 1, 2, [35, 41]).strew('sacks', 3, 1, 2, [41, 41]).strew('basket', 3, 1, 1, [35, 41]);
  // Łaźnia
  map.within(mirror(55), mirror(13)).dangle('lantern-teal', 5, 48, 0, [43, 43], 7).hang('sconce', 4, 0, 2, 2, [44, 49]).strew('urn', 4, 1, 2, [50, 50]).strew('fern', 4, 1, 2, [50, 50]).strew('diyas', 3, 1, 1, [50, 50]);
  // Cysterna, Krypta
  map.within(3, 74).dangle('bulb', 5, 32, 0, [52, 52], 10).dangle('ivy', 5, 48, 1, [58, 58], 5).strew('pots', 5, 1, 2, [58, 64]).strew('fern', 4, 1, 2, [58, 64]).strew('candles', 4, 1, 2, [58, 64]).hang('sconce', 4, 0, 2, 2, [54, 62]);
  map.within(77, 148).dangle('cobweb', 7, 16, 1, [52, 58]).dangle('lantern', 4, 32, 0, [52, 52], 10).strew('candles', 7, 1, 2, [58, 64]).strew('urn', 6, 1, 2, [58, 64]).hang('sconce', 5, 0, 2, 2, [54, 62]);
  map.within();
}

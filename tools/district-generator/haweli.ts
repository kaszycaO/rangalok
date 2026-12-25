import { DistrictCanvas } from './kit.ts';

/** Floors, by the row one stands on: the roof, the first floor, the ground, the cellars. */
const ROOF = 18;
const FIRST = 31;
const GROUND = 45;
const CELLAR = 56;

/**
 * Haweli: a rich house cut open, a Strefa in every room. Sień in the middle leads everywhere: its stairs to the first
 * floor, its doors to the Kuchnia and the Oranżeria. Every room has a second way out, so the doors close into rings.
 */
export function haweli(): DistrictCanvas {
  const map = new DistrictCanvas({ id: 'haweli', name: 'Haweli', theme: 'bazar' }, 124, 58);
  map.fill(0, 6, 38, 52, 'wall-brick').fill(38, ROOF, 86, 40, 'wall-brick').fill(121, 15, 3, 3, 'wall-brick');

  // The rooms.
  map.room(13, GROUND, 23, 12, 'wall-plaster-yellow').room(38, GROUND, 42, 12, 'wall-sandstone').room(82, GROUND, 33, 25);
  map.room(9, FIRST, 27, 11, 'wall-plaster-blue').room(38, FIRST, 11, 11, 'wall-sandstone').room(51, FIRST, 29, 11, 'wall-plaster-pink');
  map.room(3, ROOF, 33, 10, 'wall-plaster-yellow');
  map.room(3, CELLAR, 56, 9, 'wall-cellar').room(61, CELLAR, 60, 9, 'wall-plaster-blue');
  // Closets with the ways between the floors, each belonging to the room it leads to. Floor before every door: a Zryw
  // over a gap breaks only half of it.
  map.fill(111, 39, 4, 6, 'wall-marble').room(113, GROUND, 4, 5, 'wall-plaster-blue').room(3, GROUND, 8, 5, 'wall-cellar').shaft(3, GROUND, CELLAR, 4, 'wall-cellar');
  map.room(117, GROUND, 4, 5, 'wall-plaster-blue').shaft(117, GROUND, CELLAR, 4, 'wall-plaster-blue');
  map.room(3, FIRST, 4, 11, 'wall-plaster-yellow').shaft(3, ROOF, FIRST, 4, 'wall-plaster-yellow');
  map.room(117, FIRST, 4, 11, 'wall-sandstone').shaft(117, ROOF, FIRST, 4, 'wall-sandstone');
  // The stairs of the Sień.
  map.shaft(41, FIRST, GROUND, 4, 'wall-sandstone');

  // Floors of their own under every room, seen from its side.
  map.fill(7, GROUND, 29, 1, 'planks').fill(38, GROUND, 42, 1, 'wall-marble').fill(82, GROUND, 29, 1, 'hedge').fill(111, GROUND, 6, 1, 'wall-marble');
  map.fill(9, FIRST, 27, 1, 'planks').fill(38, FIRST, 3, 1, 'planks').fill(45, FIRST, 4, 1, 'planks').fill(51, FIRST, 29, 1, 'wall-marble');
  map.fill(7, ROOF, 29, 1, 'planks').fill(38, ROOF, 79, 1, 'roof-red').fill(0, 6, 38, 1, 'roof-red').fill(121, 15, 3, 1, 'roof-red');
  map.fill(61, CELLAR, 60, 1, 'wall-marble');

  // The doors.
  map.door(36, GROUND, 'wall-sandstone').door(80, GROUND, 'wall-sandstone');
  map.door(36, FIRST, 'wall-sandstone').door(49, FIRST, 'wall-sandstone').door(80, FIRST, 'wall-sandstone');
  map.door(11, GROUND, 'wall-cellar').door(111, GROUND, 'wall-plaster-blue').door(59, CELLAR, 'wall-cellar');
  map.door(7, FIRST, 'wall-plaster-yellow').door(115, FIRST, 'wall-sandstone').door(36, ROOF, 'wall-sandstone');

  // Sień: two galleries over the marble.
  map.fill(47, 42, 6, 1, 'planks').fill(55, 39, 9, 1, 'cloth-red').fill(67, 42, 6, 1, 'planks').fill(74, 39, 5, 1, 'planks').fill(66, 36, 6, 1, 'planks').fill(47, 36, 6, 1, 'planks');
  // Kuchnia: shelves and awnings.
  map.fill(14, 42, 5, 1, 'planks').fill(21, 39, 7, 1, 'cloth-teal').fill(29, 42, 5, 1, 'planks').fill(29, 36, 6, 1, 'planks').fill(14, 36, 6, 1, 'planks');
  // Biblioteka: two storeys of shelves to climb.
  map.fill(11, 28, 5, 1, 'planks').fill(18, 25, 9, 1, 'planks').fill(29, 28, 5, 1, 'planks');
  // Sala balowa: boxes at both sides, one over the middle.
  map.fill(52, 28, 5, 1, 'cloth-purple').fill(59, 25, 13, 1, 'cloth-red').fill(74, 28, 5, 1, 'cloth-purple');
  // Oranżeria: galleries at the doors of the first floor, ledges of green between them and the ground.
  map.fill(82, FIRST, 8, 1, 'planks').fill(107, FIRST, 8, 1, 'planks');
  map.fill(86, 42, 6, 1, 'hedge').fill(82, 39, 5, 1, 'hedge').fill(90, 37, 5, 1, 'planks').fill(84, 34, 4, 1, 'planks');
  map.fill(105, 42, 6, 1, 'hedge').fill(111, 39, 4, 1, 'hedge').fill(102, 37, 5, 1, 'planks').fill(109, 34, 4, 1, 'planks');
  map.fill(94, 33, 9, 1, 'roof-teal').fill(93, 28, 4, 1, 'hedge').fill(100, 28, 4, 1, 'hedge').fill(96, 25, 5, 1, 'planks');
  // Piwnica: racks for the barrels.
  map.fill(12, 53, 7, 1, 'planks').fill(22, 51, 7, 1, 'planks').fill(33, 53, 8, 1, 'planks').fill(44, 51, 8, 1, 'planks');
  // Łaźnia: basins between marble edges.
  for (const c of [66, 82, 98]) {
    map.wall(c + 2, 54, 8, 2, 'water').fill(c, 55, 2, 1, 'wall-marble').fill(c + 10, 55, 2, 1, 'wall-marble').fill(c + 3, 52, 6, 1, 'wall-marble');
  }
  // Pracownia: planks for the big canvases.
  map.fill(10, 15, 6, 1, 'planks').fill(18, 12, 8, 1, 'planks').fill(28, 15, 6, 1, 'planks');
  // Taras: awnings, a pavilion in the middle, the way over the Pracownia's roof.
  map.fill(42, 15, 5, 1, 'cloth-teal').fill(38, 12, 5, 1, 'planks').fill(41, 9, 4, 1, 'planks');
  map.fill(52, 15, 5, 1, 'cloth-purple').fill(60, 12, 12, 1, 'roof-teal').fill(75, 15, 5, 1, 'cloth-red').fill(63, 9, 6, 1, 'roof-red');
  map.fill(86, 15, 6, 1, 'cloth-teal').fill(94, 12, 8, 1, 'cloth-red').fill(105, 15, 6, 1, 'cloth-purple').fill(119, 15, 2, 1, 'planks');

  // Windows.
  for (const c of [50, 60, 70, 77]) map.wall(c, 34, 1, 2, 'window-lit');
  for (const c of [13, 24, 33]) map.wall(c, 22, 1, 2, 'window-lit');
  for (const c of [54, 58, 65, 72, 76]) map.wall(c, 21, 1, 3, 'window-lit');
  for (const c of [8, 16, 23, 30]) map.wall(c, 9, 2, 2, 'window');
  // The iron of the glasshouse, the posts of the pavilion.
  for (const c of [82, 90, 98, 106, 114]) map.wall(c, 20, 1, c === 114 ? 19 : 25, 'roof-teal');
  map.wall(82, 20, 33, 1, 'roof-teal');
  for (const c of [61, 70]) map.wall(c, 13, 1, 5, 'wall-sandstone');
  for (const c of [64, 67]) map.wall(c, 10, 1, 2, 'wall-sandstone');

  // Who stands where.
  map.spot('start', [57, 44], [59, 44], [61, 44], [63, 44]);
  map.station('dadi', 47, 44).station('hulia', 52, 44).station('sovereign', 68, 44).station('artist', 20, 17);
  map.zone('sien', 'Sień', 55, 44).zone('kuchnia', 'Kuchnia', 20, 44).zone('biblioteka', 'Biblioteka', 22, 30).zone('sala', 'Sala balowa', 65, 30).zone('oranzeria', 'Oranżeria', 98, 44);
  map.zone('piwnica', 'Piwnica', 30, 55).zone('laznia', 'Łaźnia', 80, 55).zone('pracownia', 'Pracownia', 25, 17).zone('taras', 'Taras', 82, 17);
  map.entry(47, 30).entry(78, 44).entry(76, 38).entry(34, 44).entry(34, 30).entry(52, 30).entry(84, 44).entry(113, 30).entry(5, 55).entry(119, 55).entry(5, 17).entry(113, 17);
  map.spot('motherSpot', [75, 44], [98, 32], [48, 55], [98, 17]);
  map.spot('hook', [54, 44], [16, 44], [30, 30], [66, 30], [103, 44], [38, 55], [91, 55], [50, 17]);
  map.bossArena(60, 44, 20, 8);
  map.spot('landing', [59, 38], [23, 38], [22, 24], [63, 24], [98, 32], [25, 50], [80, 55], [22, 11], [66, 11], [98, 11]);

  dress(map);
  return map;
}

/** Ozdoby, room by room: first the big ones by hand, then the small ones over what is left. */
function dress(map: DistrictCanvas): void {
  // Sień
  map.decor('statue', [39, 44]).decor('rangoli-done', [60, 44]);
  map.hung('chandelier', 48, [49, 34], [59, 34], [69, 34]).hung('lantern-long', 48, [54, 34], [64, 34], [76, 34], [43, 22]);
  map.within(38, 79).dangle('toran', 3, 16, 1, [34, 40]).hang('tapestry', 2, 1, 3, 2, [36, 40]).hang('sconce', 5, 0, 2, 2, [33, 44]).hang('painting-color', 3, 1, 2, 2, [33, 44]);
  map.strew('vase', 4, 1, 2, [36, 45]).strew('marigolds', 4, 1, 1, [36, 45]).strew('candles', 3, 1, 2, [36, 45]).strew('cat', 1, 1, 2, [36, 45]);
  map.within(38, 48).hang('sconce', 1, 0, 2, 2, [21, 30]).strew('flowerpot', 1, 0, 2, [31, 31]);
  // Kuchnia
  map.decor('stall-teal', [25, 44]);
  map.within(13, 35).dangle('hanging-pot', 3, 32, 1, [32, 42]).dangle('lamp-hung', 2, 48, 1, [32, 33], 8).dangle('bunting', 2, 16, 1, [34, 42]).hang('shelf', 5, 1, 2, 2, [33, 44]).hang('clock', 1, 1, 2, 2, [33, 44]);
  map.strew('spices', 4, 1, 2, [36, 45]).strew('pots', 4, 1, 2, [36, 45]).strew('sacks', 3, 1, 2, [36, 45]).strew('basket', 4, 1, 1, [36, 45]).strew('barrel', 2, 1, 2, [45, 45]);
  // Biblioteka
  map.decor('bookcase', [18, 30], [22, 30], [26, 30]).decor('desk', [22, 24]);
  map.hung('lamp-hung', 48, [11, 22], [17, 22], [31, 22]);
  map.within(9, 35).hang('shelf', 5, 1, 2, 1, [20, 30]).hang('clock', 1, 1, 2, 2, [20, 30]).hang('painting-color', 2, 1, 2, 2, [20, 30]);
  map.strew('books', 6, 1, 1, [25, 31]).strew('papers', 3, 1, 2, [25, 31]).strew('fern', 2, 1, 2, [25, 31]).strew('candles', 2, 1, 2, [25, 31]).strew('cat', 1, 1, 1, [25, 31]);
  // Sala balowa
  map.within(51, 79).dangle('chandelier', 4, 48, 1, [19, 20], 6).dangle('drape', 3, 32, 1, [25, 28], 5).hang('banner', 4, 1, 4, 1, [20, 30]).hang('sconce', 5, 0, 2, 2, [20, 30]).hang('tapestry', 2, 1, 3, 1, [20, 30]);
  map.strew('vase', 4, 1, 2, [25, 31]).strew('candles', 4, 1, 2, [25, 31]).strew('half-mask', 3, 1, 1, [25, 31]).strew('urn', 3, 1, 2, [31, 31]);
  // Oranżeria
  map.decor('fountain', [98, 44]);
  map.within(82, 114).strew('topiary', 6, 1, 3, [28, 45]).dangle('ivy', 8, 48, 1, [18, 40]).dangle('birdcage', 4, 48, 0, [18, 34]).dangle('hanging-pot', 6, 32, 1, [18, 42]);
  map.strew('bush', 7, 1, 2, [25, 45]).strew('fern', 7, 1, 2, [25, 45]).strew('flowerpot', 7, 0, 2, [25, 45]).strew('bench-color', 2, 1, 2, [31, 45]);
  // Piwnica
  map.hung('bulb', 32, [10, 48], [20, 48], [31, 48], [42, 48], [54, 48]);
  map.within(3, 58).dangle('cobweb', 6, 16, 1, [46, 54]).hang('sconce', 4, 0, 2, 2, [47, 55]).strew('barrel', 11, 1, 2, [51, 56]).strew('sacks', 5, 1, 2, [51, 56]).strew('candles', 3, 1, 2, [51, 56]).strew('basket', 4, 1, 1, [51, 56]);
  // Łaźnia
  map.hung('lantern-teal', 48, [64, 48], [80, 48], [96, 48], [112, 48]).hung('lantern-pink', 48, [72, 48], [88, 48], [104, 48]).decor('urn', [67, 53], [76, 53], [83, 53], [92, 53], [99, 53], [108, 53]).decor('marigolds', [63, 55], [79, 55], [95, 55], [112, 55]);
  map.within(61, 120).hang('tapestry', 4, 1, 3, 1, [47, 55]).hang('sconce', 5, 0, 2, 2, [47, 55]).strew('diyas', 3, 1, 1, [52, 53]).strew('vase', 3, 1, 2, [52, 53]);
  // Pracownia
  map.decor('scaffold', [26, 17]);
  map.within(3, 35).hang('painting-color', 6, 1, 2, 1, [8, 17]).hang('poster', 3, 1, 3, 1, [8, 17]).dangle('bulb', 5, 32, 0, [7, 8], 5).strew('pots', 3, 1, 2, [12, 18]).strew('vase', 2, 1, 2, [12, 18]).strew('books', 2, 1, 1, [12, 18]).strew('cat', 1, 1, 1, [12, 18]).strew('spotlight', 1, 1, 4, [18, 18]);
  // Taras
  map.decor('chhatri', [15, 5], [28, 5], [66, 8]).decor('parasol', [58, 17], [83, 17], [103, 17]).decor('charpai', [85, 17], [106, 17]);
  map.string(46, 9, 3).string(72, 9, 5).string(102, 10, 4);
  map.within(38, 120).dangle('lantern', 6, 32, 0, [9, 16]).dangle('bunting', 5, 16, 1, [9, 16]).strew('flowerpot', 8, 0, 2, [9, 18]).strew('marigolds', 6, 1, 1, [9, 18]).strew('pigeons', 6, 1, 1, [9, 18]).strew('topiary', 4, 1, 3, [18, 18]).strew('diyas', 4, 1, 1, [9, 18]);
  map.within(0, 36).strew('pigeons', 2, 1, 1, [6, 6]).strew('flowerpot', 3, 0, 2, [6, 6]);
  map.within();
}

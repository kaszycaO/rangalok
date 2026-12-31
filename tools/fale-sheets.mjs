// Draws the sheets of the ready characters of Fale (docs/Fale-multiplayer.md §2.2) from their sprites of the story, on
// the Manekin's 12 frames: idle 0-1, run 2-5, jump 6, fall 7, stomp 8, breath 9, down 10-11. The people of the story
// only stand, so the other frames are made of the standing one: the body leans and bobs, the legs go apart, an arm
// comes forward. Writes sprites/fale-<id>.png and their entries in the manifest.
//
//   node tools/fale-sheets.mjs [--preview file.png]
import { readFileSync, writeFileSync } from 'node:fs';
import { READY_IDS as ALL_IDS } from '../src/sim/looks.ts';
import { decode, draw, encode, fill, image } from './png.mjs';

const ASSETS = new URL('../public/assets/', import.meta.url);
const F = 32;
const manifestFile = new URL('manifest.json', ASSETS);
const load = (name) => decode(readFileSync(new URL(`sprites/${name}.png`, ASSETS)));

/**
 * Where each stands in the story. `legs`: the first row of the legs, counted in the frame. `size`: the side of a frame
 * there; `at`: the corner of the 32x32 cut out of it. `half`: a boss twice the size of a player. `wide`: no room
 * in the frame for an arm held out. `whole`: has all the
 * frames of its own already.
 */
const SOURCES = {
  dadi: { file: 'npc-dadi' },
  chotu: { file: 'npc-chotu-color' },
  wolodia: { file: 'npc-wolodia' },
  ruti: { file: 'npc-ruti' },
  hulia: { file: 'npc-hulia' },
  artist: { file: 'npc-artist' },
  safed: { file: 'npc-safed' },
  piedmont: { file: 'npc-piedmont' },
  pianisty: { file: 'npc-pianisty-color' },
  priest: { file: 'npc-priest' },
  bazaarLomdi: { file: 'heroine', whole: true },
  trytytka: { file: 'boss-trytytka-mask', size: 48, at: [7, 15] },
  trytytkaBare: { file: 'trytytka', whole: true },
  izabela: { file: 'npc-izabela-color' },
  vladimir: { file: 'boss-vladimir', size: 48, at: [8, 16], wide: true },
  sovereign: { file: 'npc-sovereign' },
  collector: { file: 'boss-collector', size: 64, half: true, wide: true },
  commander: { file: 'boss-commander', size: 64, half: true, wide: true },
};
/** The skins have sheets of their own already: tools/skins.mjs. */
const READY_IDS = ALL_IDS.filter((id) => id in SOURCES);

const at = (img, x, y) => (x < 0 || y < 0 || x >= img.width || y >= img.height ? [0, 0, 0, 0] : [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)]);
const put = (img, x, y, color) => {
  if (x >= 0 && y >= 0 && x < img.width && y < img.height && color[3] > 0) img.data.set(color, (y * img.width + x) * 4);
};
const light = ([r, g, b]) => r * 0.3 + g * 0.6 + b * 0.1;
const isInk = (color) => color[3] > 0 && light(color) < 38;

/** A frame of 64x64 at half its size: of every 2x2 the colour that is there most; at the edge the outline wins. */
function halved(img) {
  const out = image(F, F);
  for (let y = 0; y < F; y++) {
    for (let x = 0; x < F; x++) {
      const four = [at(img, 2 * x, 2 * y), at(img, 2 * x + 1, 2 * y), at(img, 2 * x, 2 * y + 1), at(img, 2 * x + 1, 2 * y + 1)];
      const seen = four.filter((color) => color[3] > 0);
      if (seen.length < 2) continue;
      const ink = seen.find(isInk);
      if (seen.length < 4 && ink) {
        put(out, x, y, ink);
        continue;
      }
      // The red of the eyes is one pixel in four.
      const count = (color) => seen.filter((other) => other.join() === color.join()).length * (color[0] > 190 && color[1] < 90 && y < 12 ? 4 : 1);
      put(out, x, y, seen.sort((a, b) => count(b) - count(a) || light(b) - light(a))[0]);
    }
  }
  return out;
}

/** One standing frame, 32x32. */
function standing({ file, size = F, at: [left, top] = [0, 0], half = false }, frame) {
  const sheet = load(file);
  const one = image(size, size);
  draw(one, sheet, 0, 0, frame * size, 0, size, size);
  if (half) return halved(one);
  const out = image(F, F);
  draw(out, one, 0, 0, left, top, F, F);
  return out;
}

/** The first row of the legs: over it the hem is wider than the feet. */
function legsOf(img) {
  const width = (y) => Array.from({ length: F }, (_, x) => x).filter((x) => at(img, x, y)[3] > 0).length;
  let row = 30;
  while (row > 26 && width(row - 1) <= width(30) + 2) row--;
  return row;
}

/**
 * Draws a pose: `body` and each leg by how far it moves [columns, rows], `lean` columns forward at the head, `arm` the
 * row a hand is held out at.
 */
function pose(img, { body = [0, 0], back = [0, 0], front = [0, 0], lean = 0, arm = null }) {
  const out = image(F, F);
  const legs = legsOf(img);
  const columns = Array.from({ length: F }, (_, x) => x).filter((x) => at(img, x, 30)[3] > 0);
  const middle = (columns[0] + columns.at(-1) + 1) / 2;
  for (const [side, [dx, dy]] of [[(x) => x < middle, back], [(x) => x >= middle, front]]) {
    for (let y = legs; y < F; y++) for (let x = 0; x < F; x++) if (side(x)) put(out, x + dx, y + dy, at(img, x, y));
    // The thigh of a leg that goes lower than the body.
    for (let y = legs + dy - 1; y >= legs - 2; y--) for (let x = 0; x < F; x++) if (side(x)) put(out, x + dx, y, at(img, x, legs));
  }
  for (let y = 0; y < legs; y++) {
    const forward = Math.round(lean * Math.max(0, 1 - y / 20));
    for (let x = 0; x < F; x++) put(out, x + body[0] + forward, y + body[1], at(img, x, y));
  }
  if (arm !== null) {
    // The sleeve has the colour there is most of on the body, the hand that of the face.
    const edge = Math.max(...Array.from({ length: F }, (_, x) => x).filter((x) => at(img, x, 21)[3] > 0)) - 1;
    const sleeve = mostOf(img, [10, 22], [18, 24]);
    const skin = mostOf(img, [12, 22], [7, 14]);
    const ink = [42, 20, 38, 255];
    const y = arm + body[1];
    const x0 = Math.min(edge - 1, 22);
    for (let x = x0; x < x0 + 7; x++) {
      put(out, x, y - 1, ink);
      put(out, x, y + 2, ink);
      for (const row of [y, y + 1]) put(out, x, row, x < x0 + 4 ? sleeve : skin);
    }
    for (const row of [y, y + 1]) put(out, x0 + 7, row, ink);
  }
  return out;
}

/** The colour there is most of between these columns and rows, the outline aside. */
function mostOf(img, [left, right], [top, bottom]) {
  const counts = new Map();
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const color = at(img, x, y);
      if (color[3] > 0 && light(color) > 25) counts.set(color.join(), (counts.get(color.join()) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
}

function sheetOf(source) {
  if (source.whole) return load(source.file);
  const one = standing(source, 0);
  const two = source.half ? pose(one, { body: [0, 1] }) : standing(source, 1);
  const arm = (row) => (source.wide ? null : row);
  const frames = [
    one,
    two,
    pose(one, { lean: 1, back: [-3, -2], front: [2, 0] }),
    pose(one, { lean: 1, body: [0, 1], back: [0, -1], front: [0, 0] }),
    pose(one, { lean: 1, back: [-2, 0], front: [3, -2] }),
    pose(one, { lean: 1, body: [0, 1], back: [0, 0], front: [0, -1] }),
    pose(one, { back: [-2, -2], front: [2, -1], arm: arm(16) }),
    pose(one, { back: [-3, -1], front: [3, 0], arm: arm(15) }),
    pose(one, { back: [1, 0], front: [-1, 0], arm: arm(15) }),
    pose(one, { lean: 2, arm: arm(19) }),
    pose(one, { lean: -1, body: [0, 2], back: [-2, 0], front: [2, 0] }),
    pose(one, { lean: 1, body: [0, 3], back: [-2, 0], front: [2, 0] }),
  ];
  const sheet = image(12 * F, F);
  frames.forEach((frame, index) => draw(sheet, frame, index * F, 0));
  return sheet;
}

let text = readFileSync(manifestFile, 'utf8');
const { animations } = JSON.parse(text).spritesheets.manekin;
const sheets = READY_IDS.map((id) => [id, sheetOf(SOURCES[id])]);
for (const [id, sheet] of sheets) {
  writeFileSync(new URL(`sprites/fale-${id}.png`, ASSETS), encode(sheet));
  if (text.includes(`"fale-${id}":`)) continue;
  const entry = `    "fale-${id}": ${JSON.stringify({ file: `sprites/fale-${id}.png`, frameWidth: F, frameHeight: F, animations })},\n`;
  text = text.replace(/^ {4}"manekin":/m, (line) => entry + line);
}
JSON.parse(text);
writeFileSync(manifestFile, text);
console.log(`zapisano ${sheets.length} arkuszy`);

const preview = process.argv.indexOf('--preview');
if (preview > 0) {
  const all = image(12 * 34, sheets.length * 34);
  fill(all, '#6a5a80');
  sheets.forEach(([, sheet], row) => { for (let frame = 0; frame < 12; frame++) draw(all, sheet, frame * 34, row * 34, frame * F, 0, F, F); });
  const big = image(all.width * 4, all.height * 4);
  draw(big, all, 0, 0, 0, 0, all.width, all.height, 4);
  writeFileSync(process.argv[preview + 1], encode(big));
}

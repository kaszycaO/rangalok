// Draws the Skiny of the Sklep of Multiplayer (docs/Fale-multiplayer.md §20): each on the Manekin's 12 frames (idle 0-1,
// run 2-5, jump 6, fall 7, stomp 8, breath 9, down 10-11), with arms, legs, hair and capes of its own in every one.
// Writes sprites/fale-<id>.png and their entries in the manifest.
//
//   node tools/skins.mjs [--preview file.png]
import { readFileSync, writeFileSync } from 'node:fs';
import { draw, encode, fill, image } from './png.mjs';

const ASSETS = new URL('../public/assets/', import.meta.url);
const F = 32;
const INK = '#1b0b1e';

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const hex = (channels) => `#${channels.map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, part) => hex(rgb(a).map((value, k) => value + (rgb(b)[k] - value) * part));
/** Light, plain, dark, darkest: lights go to yellow, shadows to violet, as in the rest of the game. */
const ramp = (color, light = 0.28, dark = 0.3) => [mix(color, '#fff3d0', light), color, mix(color, '#2a1038', dark), mix(color, '#1b0b1e', dark * 1.9)];

class Frame {
  constructor() {
    this.img = image(F, F);
  }
  set(x, y, color, alpha = 255) {
    if (x < 0 || y < 0 || x >= F || y >= F) return;
    this.img.data.set([...rgb(color), alpha], (y * F + x) * 4);
  }
  has(x, y) {
    return x >= 0 && y >= 0 && x < F && y < F && this.img.data[(y * F + x) * 4 + 3] > 0;
  }
  rect(color, x, y, w, h) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color);
  }
  /** A part with a volume: lit from the front and above. */
  block([light, plain, dark], x, y, w, h) {
    this.rect(plain, x, y, w, h);
    this.rect(dark, x, y, 1, h);
    if (h > 3) this.rect(dark, x, y + h - 1, w, 1);
    if (w > 2) this.rect(light, x + w - 2, y, 1, Math.max(1, h - 2));
  }
  /** Rows of letters from (x, y); a dot leaves what is there. */
  rows(rows, colors, x, y) {
    rows.forEach((row, j) => [...row].forEach((letter, i) => {
      if (letter === '.') return;
      if (!colors[letter]) throw new Error(`no colour for "${letter}"`);
      this.set(x + i, y + j, colors[letter]);
    }));
  }
  outline() {
    const edge = [];
    for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) if (!this.has(x, y) && (this.has(x - 1, y) || this.has(x + 1, y) || this.has(x, y - 1) || this.has(x, y + 1))) edge.push([x, y]);
    for (const [x, y] of edge) this.set(x, y, INK);
  }
  /** Light round a figure: only where nothing is drawn. */
  glow(x, y, color, alpha) {
    if (!this.has(x, y)) this.set(x, y, color, alpha);
  }
}

/** `left` is the leg behind. `arm`, `back`: where each hand is. `sway`: how far hair and capes fly behind her. */
const POSES = [
  { bob: 0, left: [0, 0], right: [0, 0], arm: 'rest', back: 'rest', sway: 0 },
  { bob: 1, left: [0, 0], right: [0, 0], arm: 'rest', back: 'rest', sway: 0 },
  { bob: 0, left: [-3, -1], right: [3, 0], arm: 'behind', back: 'ahead', sway: 2 },
  { bob: 1, left: [0, 0], right: [0, -2], arm: 'rest', back: 'rest', sway: 1 },
  { bob: 0, left: [3, 0], right: [-3, -1], arm: 'ahead', back: 'behind', sway: 2 },
  { bob: 1, left: [0, -2], right: [0, 0], arm: 'rest', back: 'rest', sway: 1 },
  { bob: 0, left: [-1, -2], right: [2, -3], arm: 'up', back: 'behind', sway: 1 },
  { bob: 0, left: [-3, -1], right: [3, -1], arm: 'up', back: 'behind', sway: -1 },
  { bob: 0, left: [0, -3], right: [0, -3], arm: 'up', back: 'behind', sway: -1, stakes: true },
  { bob: 0, left: [0, 0], right: [0, 0], arm: 'ahead', back: 'rest', sway: 1, face: 'breath' },
  { bob: 0, left: [-1, 0], right: [1, 0], arm: 'up', back: 'behind', sway: 0, face: 'down' },
  { bob: 1, left: [-2, 0], right: [2, 0], arm: 'up', back: 'behind', sway: -1, face: 'down' },
].map((pose, frame) => ({ ...pose, frame }));

/** Legs, the one behind in shadow. */
function legs(f, pose, trousers, shoes, { boots = 0 } = {}) {
  for (const [[dx, dy], x, behind] of [[pose.left, 12, true], [pose.right, 17, false]]) {
    const cloth = behind ? [trousers[1], trousers[2], trousers[3]] : trousers;
    const leather = behind ? [shoes[1], shoes[2], shoes[3]] : shoes;
    f.block(cloth, x + dx, 22, 4, 7 + dy);
    if (pose.stakes) f.rect('#d9b07a', x + 1 + dx, 29, 2, 3);
    f.block(leather, x + dx, 28 + dy - boots, 4, 3 + boots);
    f.rect(leather[1], x + 4 + dx, 29 + dy, 1, 2);
  }
}

/** The arm behind her body; draw it first. */
function backArm(f, pose, sleeve, hand) {
  const y = pose.bob;
  const [, , dark, darkest] = sleeve;
  if (pose.back === 'ahead') return f.rect(dark, 20, 18 + y, 3, 3), f.rect(hand[2], 23, 19 + y, 2, 2);
  if (pose.back === 'behind') return f.rect(dark, 8, 17 + y, 3, 3), f.rect(darkest, 7, 18 + y, 2, 3), f.rect(hand[2], 6, 20 + y, 2, 2);
  f.rect(dark, 9, 17 + y, 2, 5);
  f.rect(hand[2], 9, 22 + y, 2, 2);
}

/** The arm in front. Returns where its hand is. */
function frontArm(f, pose, sleeve, hand) {
  const y = pose.bob;
  if (pose.arm === 'behind') {
    f.block(sleeve, 17, 17 + y, 3, 4);
    f.rect(sleeve[2], 15, 20 + y, 3, 2);
    f.rect(hand[1], 13, 20 + y, 2, 2);
    return [13, 20 + y];
  }
  if (pose.arm === 'up') {
    f.block(sleeve, 20, 16 + y, 3, 3);
    f.rect(sleeve[1], 22, 14 + y, 2, 3);
    f.rect(hand[1], 23, 12 + y, 2, 2);
    f.set(24, 12 + y, hand[0]);
    return [23, 12 + y];
  }
  if (pose.arm === 'ahead') {
    f.block(sleeve, 20, 17 + y, 3, 3);
    f.rect(sleeve[1], 22, 18 + y, 2, 2);
    f.rect(hand[1], 24, 18 + y, 2, 2);
    f.set(25, 18 + y, hand[0]);
    return [24, 18 + y];
  }
  f.block(sleeve, 20, 17 + y, 3, 4);
  f.rect(hand[1], 22, 20 + y, 2, 2);
  f.set(23, 20 + y, hand[0]);
  return [22, 20 + y];
}

/** The head without hair, turned a little to the right. */
function face(f, pose, skin, { eye = '#3a2418', brow = '#2a1420', mouth = '#a8485a', lash = INK, white = '#ffffff', blush = null, stern = false, ear = true } = {}) {
  const y = pose.bob;
  const [light, plain, dark] = skin;
  const down = pose.face === 'down';
  f.rect(dark, 14, 15 + y, 5, 2);
  f.rect(plain, 11, 6 + y, 11, 9);
  f.rect(plain, 12, 15 + y, 9, 1);
  f.rect(dark, 11, 7 + y, 1, 7);
  f.rect(dark, 12, 15 + y, 7, 1);
  f.rect(light, 17, 7 + y, 3, 1);
  f.rect(light, 21, 11 + y, 1, 2);
  if (ear) f.rows(['ps', 'ds', '.d'], { p: light, s: plain, d: dark }, 10, 10 + y);
  for (const x of [14, 19]) {
    if (down) {
      for (const [dx, dy] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) f.set(x + dx, 9 + y + dy, INK);
      continue;
    }
    f.rect(brow, x, (stern && x === 14 ? 8 : 7) + y, 3, 1);
    if (stern) f.set(x === 14 ? 14 : 21, 7 + y, brow);
    f.rect(lash, x, 9 + y, 3, 1);
    f.rect(white, x, 10 + y, 3, 2);
    f.rect(eye, x + 1, 10 + y, 2, 2);
    f.set(x + 2, 11 + y, mix(eye, INK, 0.55));
    f.set(x + 1, 10 + y, mix(eye, '#ffffff', 0.45));
  }
  f.set(18, 12 + y, dark);
  if (blush && !down) f.set(13, 13 + y, blush), f.set(21, 13 + y, blush);
  if (pose.face === 'breath') f.rect('#5a1420', 18, 13 + y, 3, 2), f.rect(mouth, 18, 14 + y, 2, 1);
  else f.rect(mouth, 16, 14 + y, 3, 1);
}

/** Big round eyes, white all round: of those drawn after a cartoon. */
function roundEyes(f, pose, places, { iris, size = 4 }) {
  for (const [x, top] of places) {
    const row = top + pose.bob;
    f.rect('#ffffff', x, row, size, size);
    f.rect('#d8d4e4', x, row + size - 1, size, 1);
    if (pose.face === 'down') {
      f.rows(['k.k', '.k.', 'k.k'], { k: INK }, x + Math.floor((size - 3) / 2), row + Math.floor((size - 3) / 2));
      continue;
    }
    f.rect(iris, x + size - 2, row + 1, 2, 2);
    if (iris !== INK) f.set(x + size - 1, row + 2, INK);
  }
}

/** A cape from the shoulders, flying with `sway`. */
function cape(f, pose, [light, plain, dark, darkest], { long = 27, wide = 0 } = {}) {
  const y = pose.bob;
  for (let row = 16; row <= long; row++) {
    const part = (row - 16) / (long - 16);
    const fly = Math.round(part * pose.sway * 1.7);
    const left = 9 - wide - Math.round(part * 2) - fly;
    const right = 21 - Math.max(0, fly);
    f.rect(plain, left, row + y, right - left, 1);
    f.set(left, row + y, light);
    f.set(left + 2, row + y, dark);
    f.set(left + 5, row + y, darkest);
    if (row === long) f.rect(dark, left, row + y, right - left, 1);
  }
}

const GLOVE = ramp('#f4f1ea', 0.5, 0.2);
/** A bulb of garlic, three pixels wide: the sign of everybody here. */
const garlic = (f, x, y) => f.rows(['.g.', 'www', 'wvw'], { g: '#7fb04a', w: '#fff8e6', v: '#c79bc4' }, x, y);

const SKINS = {
  // ---- Rzadkie ----
  marian(f, pose) {
    const y = pose.bob;
    const [red, blue, skin, hair] = [ramp('#d3202f'), ramp('#2f57b8'), ramp('#f0b48a'), ramp('#5a3018')];
    backArm(f, pose, red, GLOVE);
    legs(f, pose, blue, ramp('#7a4424'));
    f.block(red, 10, 16 + y, 12, 6);
    f.block(blue, 10, 20 + y, 12, 6);
    f.rect(blue[1], 12, 17 + y, 2, 4), f.rect(blue[0], 18, 17 + y, 2, 4);
    f.set(13, 20 + y, '#ffd84a'), f.set(18, 20 + y, '#ffd84a');
    f.rect(blue[2], 14, 22 + y, 4, 1);
    face(f, pose, skin, { eye: '#2a66d8', brow: hair[2], ear: true });
    f.rows(['hj', 'hj', 'hh', 'h.'], { h: hair[1], j: hair[2] }, 9, 7 + y);
    // The nose, then the moustache under it.
    f.rows(['.ll.', 'spls', '.ss.'], { l: skin[0], p: skin[0], s: skin[1] }, 17, 10 + y);
    f.rect(skin[2], 18, 13 + y, 3, 1);
    f.rows(['.hhhhhhh.', 'hjhhjhhjh'], { h: hair[1], j: hair[2] }, 14, 13 + y);
    if (pose.face === 'breath') f.rect('#5a1420', 17, 15 + y, 3, 1);
    f.rows([
      '....rRRRRr.....',
      '..rrRRRRRRr....',
      '.rrrRwwwRRRr...',
      '.drrrwvwrRRr...',
      '.ddrrwwwrrrrr..',
      '..dddddddddddd.',
      '......dDDDDDDDD',
    ], { r: red[1], R: red[0], d: red[2], D: red[3], w: '#fff8e6', v: '#c79bc4' }, 9, 0 + y);
    frontArm(f, pose, red, GLOVE);
  },
  portier(f, pose) {
    const y = pose.bob;
    const [robe, skin, hair, red] = [ramp('#2c2840', 0.2), ramp('#f0c8a4'), ramp('#2a1c22', 0.22), ramp('#a81f30')];
    cape(f, pose, robe, { long: 26 });
    backArm(f, pose, robe, skin);
    legs(f, pose, ramp('#5a5868'), ramp('#2a1c22'));
    f.block(ramp('#8a8898'), 11, 16 + y, 10, 8);
    f.rect('#fff8e6', 15, 16 + y, 4, 3);
    f.rect(red[1], 16, 18 + y, 2, 5), f.set(16, 20 + y, '#ffc933'), f.set(17, 22 + y, '#ffc933');
    f.block(robe, 9, 16 + y, 4, 11), f.block(robe, 19, 16 + y, 3, 11);
    f.rect(red[2], 13, 17 + y, 1, 10), f.rect(red[1], 18, 19 + y, 1, 8);
    // The keys of the doorman.
    f.rows(['gg.', 'g.g', 'gg.', 'g..', 'gG.'], { g: '#ffc933', G: '#c98f33' }, 13, 22 + y);
    face(f, pose, skin, { eye: '#3f9a4a', brow: hair[1], blush: '#e8a08a' });
    if (pose.face !== 'down') {
      for (const x of [13, 18]) f.rows(['.kkk.', 'k...k', 'k...k', '.kkk.'], { k: '#2a2030' }, x, 9 + y);
      f.set(14, 10 + y, '#ffffff'), f.set(19, 10 + y, '#ffffff');
    }
    f.rows([
      '....h..hh..h....',
      '..hhHhhHHhhHh...',
      '.hhHHHhHHHHhhh..',
      'hhhHHhhhHHhhHhh.',
      '.jhhhhhhhhhhhhh.',
      'jjhhjhhjhhzhjhh.',
      '.jhj..j..z..jh..',
      'jjh......zz..j..',
      '.jj.......z.....',
      'jj..............',
    ], { h: hair[1], H: hair[0], j: hair[2], z: '#d8543a' }, 7, 0 + y);
    f.rows(['rryyrryyrr', 'RRyyRRyyRR'], { r: red[1], R: red[2], y: '#ffc933' }, 11, 15 + y);
    f.rows(['rr', 'yy', 'rr', 'yy'], { r: red[1], y: '#ffc933' }, 11 - Math.max(0, pose.sway), 17 + y);
    const [hx, hy] = frontArm(f, pose, robe, skin);
    f.set(hx + 2, hy, '#a8703c'), f.set(hx + 3, hy - 1, '#a8703c'), f.set(hx + 4, hy - 2, pose.face === 'breath' ? '#fff1a0' : '#d9a86a');
  },
  sroda(f, pose) {
    const y = pose.bob;
    const [black, skin, hair, white] = [ramp('#2a2638', 0.22), ramp('#eadcd8', 0.5, 0.2), ramp('#231a2a', 0.24), GLOVE];
    backArm(f, pose, black, skin);
    legs(f, pose, ramp('#3a3448'), ramp('#1d1722', 0.3), { boots: 1 });
    f.block(black, 11, 16 + y, 10, 5);
    f.block(black, 10, 20 + y, 12, 3);
    f.block(black, 9, 23 + y, 14, 3);
    for (let x = 11; x < 22; x += 3) f.rect(black[0], x, 22 + y, 1, 3);
    f.rect(white[2], 9, 25 + y, 14, 1);
    f.set(17, 19 + y, white[1]), f.set(17, 21 + y, white[1]);
    face(f, pose, skin, { eye: '#4a3a4a', brow: hair[1], mouth: '#6a3048', lash: '#120a18', ear: false });
    if (pose.face !== 'down') f.rect(mix(skin[2], '#6a4a78', 0.4), 14, 12 + y, 3, 1), f.rect(mix(skin[2], '#6a4a78', 0.4), 19, 12 + y, 3, 1);
    f.rows(['wwwwwwwwww', '.www..wwww', '..w....ww.'], { w: white[1] }, 11, 16 + y);
    f.rows([
      '....hhhhhhhh...',
      '..hhHHHhhHHhh..',
      '.hhHHhhjhhHHhh.',
      'hhhHhhhjhhhHhhh',
      'hhhhhhhjhhhhhhh',
      'jhhhhhjhhhhhhhh',
      'jhhjhhjhhjhhjhh',
      'jhj.j..j..j..jh',
      'jh...........jh',
      'jh............h',
      'jh............h',
      'jh............h',
      'jh............h',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 9, 1 + y);
    // Two braids, tied at the ends.
    const drift = Math.sign(pose.sway);
    for (const [x, reach] of [[9, 11], [22, 10]]) for (let row = 0; row < reach; row++) {
      const at = x - (row > 4 ? drift : 0) - (row > 8 ? drift : 0);
      const tie = row === reach - 2;
      f.rect(tie ? '#8a86a0' : row % 3 === 2 ? hair[3] : hair[1], at, 14 + row + y, 2, 1);
      if (!tie && row % 3 === 0) f.set(at + 1, 14 + row + y, hair[0]);
    }
    frontArm(f, pose, black, skin);
  },
  indyk(f, pose) {
    const y = pose.bob;
    const [leather, shirt, skin, hat, hair] = [ramp('#8a5430'), ramp('#d9c49a'), ramp('#d99a6c'), ramp('#7a4a2a'), ramp('#4a2c1c')];
    backArm(f, pose, leather, skin);
    legs(f, pose, ramp('#a08a5e'), ramp('#4a2c1c'), { boots: 1 });
    f.block(shirt, 11, 16 + y, 10, 7);
    f.rect(skin[2], 15, 16 + y, 3, 2);
    f.block(leather, 9, 16 + y, 5, 8), f.block(leather, 18, 16 + y, 4, 8);
    f.rect(leather[3], 14, 17 + y, 1, 6);
    // The strap of the bag, the belt and the whip on it.
    for (let row = 0; row < 7; row++) f.set(19 - row, 17 + row + y, '#4a3020');
    f.rect('#3a2418', 10, 23 + y, 12, 2), f.rect('#ffc933', 16, 23 + y, 2, 2);
    f.rows(['.cc.', 'c..c', 'cCCc', '.cc.'], { c: '#c98f4a', C: '#8a5a2a' }, 19, 22 + y);
    f.block(ramp('#a8824a'), 8, 21 + y, 4, 4);
    face(f, pose, skin, { eye: '#5a3a20', brow: hair[1], stern: true });
    for (const [x, row] of [[13, 13], [15, 13], [19, 13], [21, 13], [14, 14], [20, 14], [13, 14]]) f.set(x, row + y, mix(skin[1], hair[1], 0.4));
    f.rows(['hj', 'hj', 'hh', '.h'], { h: hair[1], j: hair[2] }, 10, 7 + y);
    f.rows([
      '......HHHhHHHh......',
      '.....hHHHhhHHHh.....',
      '.....hhHHhhhHHh.....',
      '.....hhhhhhhhhh.....',
      '.....bbbbbbbbbbb....',
      'HHhhhbbbbbbbbbbbhhHH',
      '.dhhhhhhhhhhhhhhhhd.',
      '....DDDDDDDDDDDD....',
    ], { h: hat[1], H: hat[0], d: hat[2], D: mix(skin[2], hat[3], 0.55), b: '#2a1a18' }, 7, 0 + y);
    frontArm(f, pose, leather, skin);
  },
  naruciak(f, pose) {
    const y = pose.bob;
    const [orange, navy, skin, hair, blue] = [ramp('#ff8a1f'), ramp('#2a2c4a', 0.2), ramp('#f4c090'), ramp('#ffcf33', 0.45, 0.32), ramp('#3a62b0')];
    backArm(f, pose, orange, skin);
    legs(f, pose, orange, blue);
    f.block(orange, 10, 16 + y, 12, 9);
    f.block(navy, 10, 16 + y, 12, 3);
    f.rect(navy[1], 15, 19 + y, 3, 6), f.rect('#fff8e6', 16, 19 + y, 1, 6);
    f.rect('#fff8e6', 11, 15 + y, 10, 1);
    f.rows(['.cc.', 'c..c', 'c.cc', '.c..'], { c: '#d3202f' }, 11, 20 + y);
    face(f, pose, skin, { eye: '#2f8fe0', brow: hair[2], mouth: '#b04a4a' });
    if (pose.face !== 'down') for (const [x, row] of [[12, 12], [13, 13], [12, 14], [21, 12], [21, 14]]) f.set(x, row + y, mix(skin[2], '#7a3a20', 0.45));
    const s = Math.max(0, pose.sway);
    // The ends of the headband.
    f.rows(['nN', 'n.', 'N.'], { n: navy[1], N: navy[2] }, 7 - s, 8 + y);
    f.rows([
      '......h....h....h...',
      '..h..hHh..hHh..hh...',
      '..hh.hHhhhHHhhhHh.h.',
      'h.hHhhHHhhHHhhHHhhh.',
      'hhhHHhHHHhHHhHHhhh..',
      '.jhhHhhHhhhHhhHhhhh.',
      'jjhhhhhhhhhhhhhhhh..',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 6, -1 + y);
    f.rows([
      'nnnnMMMMMMMnn',
      'NNNNMwwwvwMNN',
      '.jh.mmmmmmm..',
      'jh...........',
      '.j...........',
    ], { n: navy[0], N: navy[1], M: '#dfe6f0', m: '#8a94aa', w: '#fff8e6', v: '#7a86a0', h: hair[1], j: hair[2] }, 10, 6 + y);
    frontArm(f, pose, orange, skin);
  },
  // ---- Epickie ----
  eman(f, pose) {
    const y = pose.bob;
    const [green, jacket, white, skin, hair] = [ramp('#3f7a4a'), ramp('#b8824a'), GLOVE, ramp('#eab88c'), ramp('#4a2a1e', 0.3)];
    cape(f, pose, green, { long: 26, wide: 1 });
    backArm(f, pose, jacket, skin);
    legs(f, pose, white, ramp('#6a3a20'), { boots: 3 });
    f.block(white, 11, 16 + y, 10, 8);
    f.rect(jacket[1], 10, 16 + y, 3, 5), f.rect(jacket[2], 10, 16 + y, 1, 5), f.rect(jacket[1], 18, 16 + y, 4, 5), f.rect(jacket[0], 20, 16 + y, 1, 4);
    // The straps of the gear.
    for (const [x, row, w, h] of [[14, 17, 1, 7], [17, 17, 1, 7], [13, 20, 6, 1], [11, 23, 10, 1]]) f.rect('#6a3a20', x, row + y, w, h);
    f.rect(jacket[2], 11, 24 + y, 10, 1);
    f.set(15, 23 + y, '#c9d3e0'), f.set(16, 23 + y, '#c9d3e0');
    // The blades at the side.
    f.block(ramp('#9aa6b8'), 8, 23 + y, 3, 5);
    f.rect(green[1], 10, 15 + y, 12, 2), f.rect(green[0], 14, 15 + y, 7, 1), f.set(16, 17 + y, '#ffc933');
    face(f, pose, skin, { eye: '#2fa08a', brow: hair[2], stern: true });
    const s = Math.max(0, pose.sway);
    f.rows([
      '.....hhhHhhh......',
      '...hhHHHhHHHhh....',
      '..hhHHhhhHHHHhh...',
      '.hhHHhhhhhHHhHhh..',
      '.hhhhhhjhhhhhhhhh.',
      'hhhhhjhhhjhhhjhhh.',
      'jhhhj.jhh.jhh.jhh.',
      'jhhj..jh...jh..jh.',
      'jhh....j....j...h.',
      'jhj.............j.',
      '.hj...............',
      'jhh...............',
      'jhhj..............',
      'hjhh..............',
      '.jh...............',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 7, 0 + y);
    if (s > 0) f.rows(['hh', 'jh', '.j'], { h: hair[1], j: hair[2] }, 6 - s + 1, 11 + y);
    frontArm(f, pose, jacket, skin);
    // The wings of the Zwiadowcy, with garlic between them.
    f.rows(['w...b', 'wwgbb', '.wwb.', '..w..'], { w: '#fff8e6', b: '#6aa0e0', g: '#c79bc4' }, 8 - s, 19 + y);
  },
  chalwa(f, pose) {
    const y = pose.bob;
    const [white, blue, red, skin, hair] = [GLOVE, ramp('#2f5ac8'), ramp('#e0284a'), ramp('#f8d0ac'), ramp('#ffd24a', 0.5, 0.28)];
    // The long tails, nearly to the ground.
    for (const [x, way] of [[6, 1], [24, 0.5]]) for (let row = 0; row < 20; row++) {
      const at = x - Math.round((row / 19) * pose.sway * 2 * way) + (row > 14 ? 1 : 0);
      f.rect(hair[1], at, 7 + row + y, row < 16 ? 3 : 2, 1);
      f.set(at, 7 + row + y, hair[2]);
      if (row % 5 < 3) f.set(at + 1, 7 + row + y, hair[0]);
    }
    backArm(f, pose, white, white);
    legs(f, pose, skin, red, { boots: 3 });
    f.block(white, 11, 16 + y, 10, 6);
    f.block(blue, 10, 21 + y, 12, 2), f.block(blue, 9, 22 + y, 14, 3);
    for (let x = 11; x < 23; x += 3) f.rect(blue[2], x, 22 + y, 1, 3);
    f.rect(white[1], 10, 21 + y, 12, 1);
    f.rows(['bbbbbbbbbb', 'wbbb..bbbw', '.wbb..bbw.'], { b: blue[1], w: '#ffffff' }, 11, 16 + y);
    f.rows(['rr.rr', 'RrgrR', 'r...r'], { r: red[1], R: red[0], g: '#ffd84a' }, 14, 18 + y);
    face(f, pose, skin, { eye: '#2f7ae0', brow: hair[2], mouth: '#d8485a', blush: '#f8a0a0', ear: false });
    f.rows([
      '.hHHh.......hHHh..',
      'hHHhhj.....hHHhhj.',
      'hhhrhj.....hhhrhj.',
      '.jhhhhhhHHhhhhjj..',
      '..hhhHHhhHHHhhh...',
      '.hhhHHhhhhHHHhhh..',
      '.hhhhhhhghhhhhhh..',
      '.hhhhggGrGgghhhh..',
      '.hhh.h...h..hhhh..',
      '.hh.h.....h..hhh..',
      '.hj...........hh..',
      '.hj...........hh..',
      '.hj............h..',
      '.hj............h..',
      '..h...............',
    ], { h: hair[1], H: hair[0], j: hair[2], r: '#e0284a', g: '#e8a020', G: '#fff1a0' }, 7, 0 + y);
    const [hx, hy] = frontArm(f, pose, [white[0], skin[1], skin[2], skin[3]], white);
    // A bar of chałwa on a stick, in place of a wand.
    f.rect('#c98f4a', hx + 1, hy - 2, 1, 2), f.rows(['.g.', 'gGg', '.g.'], { g: '#e8b85a', G: '#fff1c0' }, hx, hy - 5);
  },
  gerard(f, pose) {
    const y = pose.bob;
    const [leather, steel, skin, hair, dark] = [ramp('#4a3a3a', 0.24), ramp('#a8b0c0'), ramp('#dcb494'), ramp('#e4e4ec', 0.5, 0.26), ramp('#2c2630', 0.24)];
    // Two hilts over his shoulder: steel for people, silver for the others.
    for (const [x, top, color] of [[4, 6, '#c9d3e0'], [7, 4, '#8a5a30']]) {
      f.rect(color, x, top + y, 2, 2), f.rect('#4a2c1c', x + 1, top + 2 + y, 2, 3), f.rect('#ffc933', x, top + 5 + y, 5, 1);
      f.rect('#6a4a30', x + 2, top + 6 + y, 2, 8);
    }
    backArm(f, pose, leather, dark);
    legs(f, pose, dark, ramp('#3a2620'), { boots: 3 });
    f.block(leather, 10, 16 + y, 12, 9);
    for (const [x, row] of [[12, 18], [15, 20], [12, 22], [19, 18], [19, 22], [15, 23]]) f.set(x, row + y, steel[0]);
    f.block(steel, 9, 16 + y, 4, 3), f.block(steel, 19, 16 + y, 4, 3);
    for (let row = 0; row < 7; row++) f.set(12 + row, 17 + row + y, '#8a5a30');
    f.rect('#2a1a18', 10, 24 + y, 12, 1), f.set(16, 24 + y, '#ffc933');
    f.rows(['k.k', 'sSs', '.s.'], { k: '#8a94aa', s: steel[1], S: '#e0122f' }, 16, 17 + y);
    face(f, pose, skin, { eye: '#ffb81f', brow: hair[2], stern: true });
    // The beard, and the scar across his eye.
    f.rows(['b.......b', 'bb.bbbb.b', '.bb...bb.', '..bbbbbb.'], { b: hair[2] }, 13, 12 + y);
    if (pose.face !== 'down') f.set(15, 7 + y, '#b0584a'), f.set(15, 8 + y, '#b0584a'), f.set(14, 12 + y, '#b0584a'), f.set(14, 13 + y, '#b0584a');
    const s = Math.max(0, pose.sway);
    f.rows([
      '.....hhhHHhh.....',
      '...hhHHHHHHHhh...',
      '..hhHHhhHHHHHhh..',
      '.hhHHhjhhhHHhhh..',
      '.hhHhj..hhhhjhh..',
      '.hhhj.......jhh..',
      '.hhj.........jh..',
      '.hhj..........h..',
      '.hh..............',
      'jhh..............',
      'jhh..............',
      'jhh..............',
      'jhh..............',
      '.hh..............',
      '.hh..............',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 8, 1 + y);
    f.rows(['hhh', 'jhh', 'jhh', '.jh'], { h: hair[1], j: hair[2] }, 7 - s, 14 + y);
    frontArm(f, pose, leather, dark);
  },
  elza(f, pose) {
    const y = pose.bob;
    const [ice, pale, skin, hair] = [ramp('#4ab4e0', 0.45), ramp('#a8e0f4', 0.6, 0.22), ramp('#fad8c0', 0.4, 0.22), ramp('#f4e4b0', 0.6, 0.24)];
    cape(f, pose, pale, { long: 28, wide: 1 });
    backArm(f, pose, pale, skin);
    legs(f, pose, ice, pale);
    f.block(ice, 11, 16 + y, 10, 6);
    // The gown, open at the front leg.
    for (let row = 0; row < 7; row++) {
      const out = Math.floor(row / 2);
      f.rect(ice[1], 11 - out, 21 + row + y - (y && row > 5 ? 1 : 0), 10 + out * 2, 1);
      f.set(11 - out, 21 + row, ice[2]), f.set(20 + out, 21 + row, ice[0]);
    }
    f.rect(skin[1], 13, 16 + y, 7, 1);
    for (const [x, row] of [[13, 18], [16, 19], [19, 18], [12, 22], [15, 23], [18, 22], [21, 25], [11, 25], [16, 26]]) f.set(x, row + y, (x + row + pose.frame) % 3 ? '#d8f6ff' : '#ffffff');
    f.rect(pale[0], 12, 20 + y, 9, 1);
    face(f, pose, skin, { eye: '#2f8fd8', brow: hair[3], mouth: '#c8386a', blush: '#f8b0b0', ear: false });
    if (pose.face !== 'down') f.rect('#c890c8', 14, 8 + y, 3, 1), f.rect('#c890c8', 19, 8 + y, 3, 1);
    f.rows([
      '.....hHHhh......',
      '...hhHHHHHHhh...',
      '..hhHHHhhHHHhh..',
      '.hhHHhhjhhHHHhh.',
      '.hhHhhjhhhhhHhh.',
      '.hhhhj.jhhhhhhhj',
      '.hhhj....jhhhhj.',
      '.hhj.......jhhj.',
      '.hh..........j..',
      '.hh.............',
      '.hh.............',
      '.hhj............',
      '..hhj...........',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 8, 0 + y);
    // The braid, brought forward over her shoulder.
    f.rows(['.hh..', 'jHhh.', '.jhhj', '.hHh.', 'jhhj.', '.jHh.', '.hhj.', '..HH.', '..pp.', '..hj.'], { h: hair[1], H: hair[0], j: hair[2], p: '#8ad0f0' }, 9, 12 + y);
    frontArm(f, pose, pale, skin);
    // Snow about her.
    pose.after = () => {
      for (const [x, row] of [[[27, 8], [4, 14], [28, 22]], [[28, 10], [3, 17], [26, 25]], [[26, 5], [5, 20], [29, 16]]][pose.frame % 3]) {
        f.glow(x, row, '#ffffff', 255);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.glow(x + dx, row + dy, '#a8e8ff', 170);
      }
    };
  },
  // ---- Legendarne ----
  son(f, pose) {
    const y = pose.bob;
    const [orange, blue, skin, hair] = [ramp('#ff7a1a'), ramp('#2f56c0'), ramp('#f4c094'), ramp('#ffd52a', 0.6, 0.34)];
    backArm(f, pose, skin, skin);
    legs(f, pose, orange, blue, { boots: 2 });
    f.block(orange, 10, 16 + y, 12, 9);
    // The blue under the gi, the belt with its loose end, a clove for a sign.
    f.rows(['bbbbbb', '.bBBb.', '..bb..'], { b: blue[1], B: blue[0] }, 13, 16 + y);
    f.set(13, 18 + y, orange[2]), f.set(14, 19 + y, orange[2]), f.set(18, 18 + y, orange[2]), f.set(17, 19 + y, orange[2]);
    f.rect(blue[1], 10, 23 + y, 12, 2), f.rect(blue[0], 15, 23 + y, 5, 1), f.rect(blue[2], 13, 25 + y, 2, 3);
    f.rows(['.w.', 'www', 'wvw'], { w: '#fff8e6', v: '#c79bc4' }, 18, 19 + y);
    face(f, pose, skin, { eye: '#1fb8a0', brow: hair[2], stern: true });
    f.rows([
      '........h...........',
      '...h...hH..h....h...',
      '...hh..hHhhH...hh...',
      '.h.hHh.hHHHHh.hHh...',
      '.hhhHHhhHHHHhhHHh.h.',
      '..hhHHHhHHhHHHHhhhh.',
      '..jhhHHhhHhhHHhhhh..',
      'hhhjhhhhhhhhhhhhh...',
      '.jhhhjhhjhhjhhjhhh..',
      '..jhj.jh..jh..jhj...',
      '..jh...j...h...h....',
      '...j................',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 6, -1 + y);
    const [hx, hy] = frontArm(f, pose, [skin[0], skin[1], skin[2], skin[3]], skin);
    f.rect(blue[1], pose.arm === 'up' ? hx - 1 : hx - 1, hy + (pose.arm === 'up' ? 2 : 0), pose.arm === 'up' ? 2 : 1, pose.arm === 'up' ? 1 : 2);
    // The aura burns upwards, another flame in each frame.
    pose.after = () => {
      for (let x = 2; x < 30; x++) for (let row = 0; row < 31; row++) {
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => solid(f, x + dx, row + dy));
        const further = [[2, 0], [-2, 0], [0, 2], [1, 1], [-1, 1]].some(([dx, dy]) => solid(f, x + dx, row + dy));
        const flame = (x * 7 + (row + pose.frame * 3) * 5) % 11;
        if (near) f.glow(x, row, '#fff1a0', 210);
        else if (further && flame < 6) f.glow(x, row, '#ffc21f', 150);
      }
    };
  },
  wiader(f, pose) {
    const y = pose.bob;
    const [black, steel] = [ramp('#2e2c3c', 0.3), ramp('#5a5c74', 0.4)];
    cape(f, pose, ramp('#221e2e', 0.2), { long: 29, wide: 2 });
    backArm(f, pose, black, black);
    legs(f, pose, black, ramp('#1d1a28', 0.4), { boots: 3 });
    f.block(black, 10, 16 + y, 12, 10);
    f.block(steel, 8, 16 + y, 5, 3), f.block(steel, 19, 16 + y, 5, 3);
    // The panel on his chest: a recipe for garlic soup.
    f.rows(['ssssss', 'srgbys', 'sbkkgs', 'ssssss'], { s: steel[1], r: '#ff3a4a', g: '#5ae07a', b: '#4da3ff', y: '#ffc933', k: '#1b0b1e' }, 13, 19 + y);
    f.rect(steel[2], 10, 24 + y, 12, 1), f.rect('#c9d3e0', 15, 24 + y, 3, 1);
    // The helmet is a bucket, upside down, with its handle under the chin.
    f.rows([
      '....LLLLLLLL....',
      '....lblllLLl....',
      '...dbllllLLll...',
      '...dbllllLLll...',
      '...SSSSSSSSSS...',
      '...dbbbblllLl...',
      '..dbbbbbbllLLb..',
      '..dbrrRbbrrRlb..',
      '..dbkrrbbkrrlb..',
      '..dbbbbssbbblb..',
      '..dbbbsggsbblb..',
      '..dbbsgkgksblb..',
      '..dbsgkgkgksbb..',
      '.SSSSSSSSSSSSSS.',
      '.hddddddddddddh.',
      '.h............h.',
      '..hh........hh..',
      '....hhhhhhhh....',
    ], { L: '#8a8ca8', l: '#4a4a60', b: black[1], d: black[2], S: '#6a6c86', s: steel[1], g: '#8a8ca8', k: INK, r: '#ff2a3a', R: '#ffb0a0', h: '#a8aac0' }, 8, 0 + y);
    if (pose.face === 'down') f.rows(['k.k..k.k', '.k....k.', 'k.k..k.k'], { k: '#ff8a8a' }, 12, 7 + y);
    frontArm(f, pose, black, black);
    // The blade of light, in the hand behind.
    const [sx, sy] = pose.back === 'behind' ? [6, 20 + y] : pose.back === 'ahead' ? [25, 20 + y] : [6, 22 + y];
    f.rect('#c9d3e0', sx, sy, 1, 3), f.rect('#5a5c74', sx, sy + 2, 1, 1);
    pose.after = () => {
      const tilt = pose.back === 'rest' ? 5 : 3;
      for (let k = 1; k <= 14; k++) {
        const [x, row] = [sx - (pose.back === 'ahead' ? -1 : 1) * Math.floor(k / tilt), sy - k];
        if (pose.back === 'ahead' && f.has(x, row)) continue;
        f.set(x, row, k % 5 === pose.frame % 5 ? '#ffffff' : '#ffd0d0');
        for (const dx of [-1, 1]) f.glow(x + dx, row, '#ff2a3a', 230);
        for (const dx of [-2, 2]) f.glow(x + dx, row, '#ff2a3a', 70);
      }
    };
  },
  gandolf(f, pose) {
    const y = pose.bob;
    const RAINBOW = ['#ff4f6d', '#ff8a3d', '#ffd23f', '#6ad07a', '#4da3ff', '#a98bff'];
    const [grey, skin, white] = [ramp('#8a88a0', 0.35), ramp('#eabf9c'), ramp('#f4f1fa', 0.5, 0.2)];
    // The robe of the Szary, taking its colours back from the hem up.
    backArm(f, pose, grey, skin);
    legs(f, pose, grey, ramp('#6a4028'));
    for (let row = 16; row < 29; row++) {
      const out = Math.floor((row - 16) / 4);
      const fly = row > 22 ? Math.max(0, Math.round(((row - 22) / 6) * pose.sway)) : 0;
      const [left, width] = [10 - out - fly, 12 + out * 2 + (fly > 0 ? fly - 1 : 0)];
      const color = row > 22 ? RAINBOW[28 - row] : grey[1];
      f.rect(color, left, row + (row < 24 ? y : 0), width, 1);
      f.set(left, row + (row < 24 ? y : 0), mix(color, '#2a1038', 0.35));
      f.set(left + width - 2, row + (row < 24 ? y : 0), mix(color, '#ffffff', 0.4));
    }
    f.rect('#7a4a2a', 10, 21 + y, 13, 1), f.set(17, 21 + y, '#ffc933');
    face(f, pose, skin, { eye: '#4a7ad0', brow: white[1], ear: false });
    // The beard in all the colours.
    f.rows(['w.........w', 'ww.wwwww.ww', 'wwww...wwww', 'WwwwwwwwwWw', 'aAwwwwwwwAa', '.bBbwwwbBb.', '.ccCcccCcc.', '..dDddDdd..', '..eEeeEe...', '...gGgg....', '....gg.....'], {
      w: white[1], W: white[2], a: RAINBOW[0], A: white[1], b: RAINBOW[1], B: mix(RAINBOW[1], '#ffffff', 0.4), c: RAINBOW[2], C: '#fff1b0', d: RAINBOW[3], D: mix(RAINBOW[3], '#ffffff', 0.4), e: RAINBOW[4], E: mix(RAINBOW[4], '#ffffff', 0.4), g: RAINBOW[5], G: mix(RAINBOW[5], '#ffffff', 0.4),
    }, 12, 12 + y);
    if (pose.face === 'breath') f.rect('#5a1420', 16, 14 + y, 3, 1);
    f.rows(['ww', 'ww', 'Ww', 'Ww', 'Ww', 'Ww', '.w'], { w: white[1], W: white[2] }, 9, 8 + y);
    // The hat, bent at the top.
    const s = pose.sway > 0 ? 1 : 0;
    f.rows(['gG', '.gG'], { g: grey[2], G: grey[1] }, 9 - s, 0 + y);
    f.rows([
      '...dgG...........',
      '...dggG..........',
      '...ddggGG........',
      '....dggggGG......',
      '....dgggggGGG....',
      '....abcdefghi....',
      '.ggggggGGGGGGGgg.',
      '..ddddddddddddd..',
    ].map((row, at) => (at === 5 ? row.replace('abcdefghi', '012345012') : row)), { g: grey[1], G: grey[0], d: grey[2], ...Object.fromEntries(RAINBOW.map((color, at) => [String(at), color])) }, 8, 0 + y);
    frontArm(f, pose, grey, skin);
    // The staff in the hand behind; its stone goes through the colours.
    const x = pose.back === 'ahead' ? 26 : pose.back === 'behind' ? 6 : 6;
    f.rect('#8a5a30', x, 7 + y, 1, 23 - y), f.rect('#b07a48', x, 12 + y, 1, 3);
    f.rows(['b.b', 'b.b', '.b.'], { b: '#8a5a30' }, x - 1, 4 + y);
    f.set(x, 4 + y, '#ffffff'), f.set(x, 5 + y, RAINBOW[pose.frame % 6]);
    pose.after = () => {
      const color = RAINBOW[pose.frame % 6];
      for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) {
        const far = Math.hypot(dx, dy);
        if (far <= 4.2) f.glow(x + dx, 4 + y + dy, color, far < 2.9 ? 170 : 80);
      }
    };
  },
  // ---- Rzadkie, druga partia ----
  homar(f, pose) {
    const y = pose.bob;
    const [skin, white, blue, muzzle] = [ramp('#ffcf2e', 0.4, 0.24), GLOVE, ramp('#3f78c8'), ramp('#c9a062')];
    backArm(f, pose, [white[0], white[2], white[2], white[3]], skin);
    legs(f, pose, blue, ramp('#5a5868'));
    f.block(white, 9, 16 + y, 14, 7);
    f.rect(white[2], 9, 21 + y, 13, 1);
    f.block(blue, 9, 22 + y, 13, 3);
    f.rows([
      '....ssssss...',
      '..ssLLLLsss..',
      '.ssLLsssssss.',
      '.sssssssssss.',
      'dssssssssssss',
      'dssssssssssss',
      'dssssssssssss',
      'dssssssssssss',
      'dssssssssssss',
      'dssssbbbbbbb.',
      '.dssbbbbbbbbb',
      '.dssbbbbbbbbb',
      '..dsBbbbbbbb.',
      '...ddBBBBB...',
    ], { s: skin[1], L: skin[0], d: skin[2], b: muzzle[1], B: muzzle[2] }, 10, 2 + y);
    // Two hairs on the top, the zigzag over the ear.
    pose.after = () => f.rows(['.kkk.kkk.', 'k...k...k', 'k...k...k'], { k: INK }, 11, -1 + y);
    f.rows(['k.k', '.k.'], { k: INK }, 10, 8 + y);
    f.rows(['ls', 'ds'], { l: skin[0], s: skin[1], d: skin[2] }, 10, 10 + y);
    roundEyes(f, pose, [[14, 6], [19, 6]], { iris: INK });
    f.rows(['Lss', 'dss'], { L: skin[0], s: skin[1], d: skin[2] }, 19, 10 + y);
    if (pose.face === 'breath') f.rect('#5a1420', 16, 13 + y, 5, 2);
    else f.rect('#6a4020', 15, 13 + y, 6, 1);
    const [hx, hy] = frontArm(f, pose, [white[0], pose.arm === 'rest' ? white[1] : skin[1], white[2], white[3]], skin);
    // A doughnut; with garlic icing.
    f.rows(['.pp.', 'pwpp', 'pkkp', '.oo.'], { p: '#ff7fb0', w: '#ffffff', k: '#6a3048', o: '#d99a4a' }, hx, hy - 3);
  },
  milionek(f, pose) {
    const y = pose.bob;
    const [skin, blue, black, steel] = [ramp('#ffd83a', 0.45, 0.26), ramp('#3a66b0'), ramp('#2a2636', 0.3), ramp('#9aa2b4')];
    backArm(f, pose, skin, black);
    legs(f, pose, blue, black);
    // One capsule, head and all.
    for (let row = 3; row < 26; row++) {
      const inset = row === 3 ? 4 : row === 4 ? 2 : row === 5 ? 1 : 0;
      const [x, w] = [9 + inset, 14 - inset * 2];
      f.rect(skin[1], x, row + y, w, 1);
      f.rect(skin[2], x, row + y, 2, 1);
      f.set(x + w - 2, row + y, skin[0]);
    }
    f.rect(skin[0], 14, 4 + y, 4, 1);
    // A few hairs, thin: after the outline.
    pose.after = () => f.rows(['k..k..k', '.k.k.k.', '.k.k.k.'], { k: INK }, 12, -1 + y);
    f.rect(INK, 9, 10 + y, 14, 2);
    for (const x of [11, 17]) {
      f.rows(['.ssss.', 'sSwwss', 'swwwws', 'swwwws', 'ssww5s', '.ssss.'], { s: steel[1], S: steel[0], w: '#ffffff', 5: steel[2] }, x, 8 + y);
      if (pose.face === 'down') f.rows(['k.k', '.k.', 'k.k'], { k: INK }, x + 2, 9 + y);
      else f.rows(['bb', 'bk'], { b: '#8a5a2a', k: INK }, x + 3, 10 + y);
    }
    if (pose.face === 'breath') f.rows(['kkkkk', 'krrk.'], { k: '#5a1420', r: '#e0506a' }, 14, 16 + y);
    else f.rows(['k....k', '.kkkk.'], { k: '#6a4020' }, 14, 16 + y);
    f.block(blue, 9, 21 + y, 14, 5);
    f.rect(blue[1], 12, 19 + y, 8, 3), f.rect(blue[0], 18, 19 + y, 1, 5);
    f.rect(blue[2], 9, 19 + y, 3, 1), f.rect(blue[1], 20, 19 + y, 3, 1);
    garlic(f, 15, 21 + y);
    frontArm(f, pose, skin, black);
  },
  janusz(f, pose) {
    const y = pose.bob;
    const [black, blue, skin, hair] = [ramp('#2a2836', 0.24), ramp('#3f6ab8'), ramp('#f0b888'), ramp('#ffd640', 0.5, 0.28)];
    backArm(f, pose, skin, skin);
    legs(f, pose, blue, ramp('#3a2a2a'));
    // All shoulders, no waist.
    f.block(black, 8, 16 + y, 15, 4), f.block(black, 10, 19 + y, 12, 4);
    f.block(blue, 11, 23 + y, 10, 3), f.rect('#2a1a18', 11, 22 + y, 10, 1), f.set(16, 22 + y, '#ffc933');
    f.rect(skin[1], 14, 16 + y, 5, 1), f.set(16, 17 + y, skin[1]);
    face(f, pose, skin, { brow: hair[2], mouth: '#a8485a' });
    f.rect(skin[1], 13, 15 + y, 8, 1), f.set(17, 15 + y, skin[2]);
    if (pose.face !== 'down') f.rows(['kkkkkkkkkk', 'kkwkk.kwkk', '.kkkk.kkk.'], { k: '#16101c', w: '#8a94c0' }, 13, 9 + y);
    f.rows([
      '.....HHHHHHh....',
      '...hHHHHHHHHhh..',
      '..hhHHHhhHHHHhh.',
      '.jhhHHhhhhHHHhh.',
      '.jhhhhhhhhhhhhh.',
      '.jjhhhhjhhhhhhj.',
      '..jhhhjjhhhhjj..',
      '..jhhj..........',
      '..jhh...........',
      '...jh...........',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 8, -1 + y);
    const [hx, hy] = frontArm(f, pose, skin, skin);
    // A comb for the hair.
    f.rows(['kkkk', 'k.k.'], { k: '#5ad0c0' }, hx + 1, hy - 1);
  },
  lysajtama(f, pose) {
    const y = pose.bob;
    const [suit, red, skin, white] = [ramp('#ffd23a', 0.4, 0.28), ramp('#d8283a'), ramp('#f8d0a8', 0.5, 0.22), GLOVE];
    cape(f, pose, white, { long: 28, wide: 1 });
    backArm(f, pose, suit, red);
    legs(f, pose, suit, red, { boots: 3 });
    f.block(suit, 10, 16 + y, 12, 9);
    f.rect(suit[2], 16, 17 + y, 1, 5);
    f.rect('#2a1a18', 10, 22 + y, 12, 2), f.rect('#ffe9a0', 15, 22 + y, 3, 2);
    f.rect(white[1], 10, 16 + y, 3, 2), f.rect(white[0], 19, 16 + y, 3, 2), f.set(12, 18 + y, '#5a5868'), f.set(20, 18 + y, '#5a5868');
    // An egg with a face, and what shines on it.
    f.rows([
      '....ssssss....',
      '..sslllllsss..',
      '.sslwwllsssss.',
      '.sslwllssssss.',
      'dsslllsssssss.',
      'dssssssssssss.',
    ], { s: skin[1], l: skin[0], w: '#ffffff', d: skin[2] }, 10, 1 + y);
    face(f, pose, skin, { eye: '#4a3a30', brow: '#4a3430', mouth: '#a86a5a' });
    f.rect(skin[1], 13, 6 + y, 8, 1);
    f.glow(22, 1 + y, '#ffffff', 255);
    pose.after = () => {
      if (pose.frame % 4 > 1) return;
      const [x, row] = [15, 3 + y];
      f.set(x, row, '#ffffff');
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.set(x + dx, row + dy, '#fff8d8');
    };
    frontArm(f, pose, suit, red);
  },
  // ---- Epickie, druga partia ----
  bufet(f, pose) {
    const y = pose.bob;
    const [red, blue, skin, straw, hair] = [ramp('#d8262f'), ramp('#3a66b0'), ramp('#f2bc8c'), ramp('#f0c860', 0.45, 0.28), ramp('#2a1e28', 0.24)];
    backArm(f, pose, red, skin);
    legs(f, pose, skin, ramp('#a8703c'));
    // Shorts with a white hem, the sash, the vest open on the chest.
    for (const [[dx, dy], x] of [[pose.left, 12], [pose.right, 17]]) f.block(blue, x + dx, 22, 4, 4 + Math.min(0, dy)), f.rect('#eef4ff', x + dx, 26 + Math.min(0, dy), 4, 1);
    f.block(skin, 11, 16 + y, 10, 7);
    f.block(red, 9, 16 + y, 5, 7), f.block(red, 18, 16 + y, 4, 7);
    f.rows(['x.x', '.x.', 'x.x'], { x: '#b0584a' }, 15, 18 + y);
    f.set(14, 18 + y, '#ffd84a'), f.set(14, 21 + y, '#ffd84a');
    f.rect('#ffd23a', 10, 22 + y, 12, 2), f.rect('#c98f2a', 10, 23 + y, 12, 1);
    f.rect('#ffd23a', 9 - Math.max(0, pose.sway), 23 + y, 2, 4);
    face(f, pose, skin, { eye: '#2a1a18', brow: hair[1], mouth: '#a83a4a' });
    if (pose.face !== 'down') f.rows(['kkk'], { k: '#a85a4a' }, 14, 12 + y);
    // A grin from ear to ear.
    if (pose.face !== 'breath') f.rows(['kwwwwk', '.kkkk.'], { k: '#6a2430', w: '#ffffff' }, 15, 13 + y);
    f.rows(['hh.........h', 'hhj.........', 'hj..........', '.h..........', 'hh..........'], { h: hair[1], j: hair[2] }, 10, 7 + y);
    f.rows([
      '......LLLLLL......',
      '.....LLssLLss.....',
      '....ssLLssLLss....',
      '....ssssssssss....',
      '....rrRRrrrrrr....',
      'LLssrrrrrrrrrrssLL',
      '.ddssssssssssssdd.',
      '....DDDDDDDDDD....',
    ], { s: straw[1], L: straw[0], d: straw[2], D: hair[2], r: red[1], R: red[0] }, 7, 0 + y);
    const [hx, hy] = frontArm(f, pose, skin, skin);
    // Meat on the bone, from the buffet.
    f.rows(['.mM.', 'mmmM', 'mmmm', '.ww.'], { m: '#a85a34', M: '#d98a54', w: '#fff8e6' }, hx, hy - 4);
  },
  bob(f, pose) {
    const y = pose.bob;
    const [sponge, brown, white] = [ramp('#ffe04a', 0.5, 0.24), ramp('#a8643a'), GLOVE];
    const hole = '#c9a82a';
    // Thin arms and legs: a line and a hand.
    const back = pose.back === 'ahead' ? [24, 19] : pose.back === 'behind' ? [4, 20] : [5, 21];
    f.rect(sponge[2], Math.min(back[0], 7) + (pose.back === 'ahead' ? 17 : 0), back[1] - 2 + y, 3, 1), f.rect(sponge[2], back[0], back[1] - 1 + y, 2, 2);
    for (const [[dx, dy], x, behind] of [[pose.left, 12, true], [pose.right, 18, false]]) {
      const shift = Math.round(dx * 0.7);
      f.rect(sponge[behind ? 2 : 1], x + shift, 25, 2, 5 + dy);
      f.rect(white[1], x + shift, 27 + dy, 2, 2), f.set(x + shift, 27 + dy, '#e0485a'), f.set(x + shift + 1, 27 + dy, '#4a8ae0');
      if (pose.stakes) f.rect('#d9b07a', x + shift, 29, 2, 3);
      f.rect('#2a2030', x + shift - 1, 29 + dy, 5, 2), f.set(x + shift + 2, 29 + dy, '#8a8898');
    }
    f.block(sponge, 7, 3 + y, 18, 18);
    for (const [x, row] of [[7, 3], [24, 3], [12, 3], [18, 3], [7, 12], [24, 9], [24, 16]]) f.img.data.fill(0, ((row + y) * F + x) * 4, ((row + y) * F + x) * 4 + 4);
    for (const [x, row, size] of [[9, 5, 2], [21, 4, 2], [9, 15, 2], [21, 17, 2], [15, 4, 1], [8, 10, 1], [11, 18, 1], [23, 13, 1]]) f.rect(hole, x, row + y, size, size);
    f.block(white, 7, 20 + y, 18, 3), f.block(brown, 7, 22 + y, 18, 4);
    for (const x of [9, 13, 17, 21]) f.rect(INK, x, 23 + y, 2, 1);
    f.rows(['wr.w', '.rR.', '.rr.', '..r.'].map((row) => row), { w: '#ffffff', r: '#d3202f', R: '#ff6a5a' }, 15, 20 + y);
    roundEyes(f, pose, [[11, 6], [17, 6]], { iris: '#3a9ae8', size: 5 });
    for (const x of [11, 13, 15, 17, 19, 21]) if (pose.face !== 'down') f.set(x, 5 + y, INK);
    f.rows(['ss', 's.'], { s: sponge[0] }, 16, 11 + y), f.set(17, 12 + y, hole);
    f.set(10, 13 + y, '#f0946a'), f.set(23, 13 + y, '#f0946a');
    if (pose.face === 'breath') f.rows(['kkkkkkk', '.kkrrk.'], { k: '#5a1420', r: '#e0506a' }, 13, 14 + y);
    else f.rows(['k........k', '.kkkkkkkk.', '...ww.ww..', '...ww.ww..'], { k: '#7a3a20', w: '#ffffff' }, 12, 14 + y);
    const front = { rest: [25, 21], behind: [22, 22], ahead: [27, 18], up: [27, 11] }[pose.arm];
    f.rect(sponge[1], 24, (pose.arm === 'up' ? 14 : front[1] - 2) + y, 3, 1);
    if (pose.arm === 'up') f.rect(sponge[1], 27, 12 + y, 1, 3);
    f.rect(sponge[1], front[0], front[1] - 1 + y, 2, 2), f.set(front[0] + 1, front[1] - 1 + y, sponge[0]);
  },
  bzyk(f, pose) {
    const y = pose.bob;
    const [white, green, violet, skin] = [ramp('#e8ecf6', 0.5, 0.24), ramp('#6ac83a'), ramp('#7a4ac8'), ramp('#f0bc94')];
    // The wings, folded a little further back when she runs.
    const s = Math.max(0, pose.sway);
    f.rows(['wwwwwww', 'rrwwwww', '.vvrrww', '...vvvv'], { w: white[1], r: '#e0304a', v: violet[1] }, 2 - s + 1, 16 + y);
    backArm(f, pose, white, white);
    legs(f, pose, white, ramp('#5a48b8'), { boots: 1 });
    f.block(white, 10, 16 + y, 12, 9);
    f.block(green, 11, 16 + y, 10, 4);
    f.rect(violet[1], 11, 23 + y, 10, 1), f.rect(INK, 10, 21 + y, 12, 1);
    // Three buttons, and the badge.
    f.set(12, 18 + y, '#ff4a5a'), f.set(13, 18 + y, '#4da3ff'), f.set(14, 18 + y, '#ffd23a');
    f.rows(['bbb', 'gyb'], { b: '#2f56c0', g: '#e0304a', y: '#ffd23a' }, 17, 17 + y);
    face(f, pose, skin, { eye: '#3a7ad8', brow: '#6a4a30', ear: false, stern: true });
    // The chin of a hero.
    f.rect(skin[1], 13, 15 + y, 8, 1), f.rows(['d.d', '.d.'], { d: skin[2] }, 17, 14 + y);
    f.rows([
      '....vvVVVvv....',
      '..vvVVVvvvvvv..',
      '.vvVVvvvvvvvvv.',
      '.vvVvvvvvvvvvv.',
      '.dvvvvvvvvvvvv.',
      '.dvvvddddddvvv.',
      '.dvv.........v.',
      '.dvv.........v.',
      '.dv............',
      '.dv............',
      '.dv............',
      '.dv............',
      '.dvv...........',
      '..dvv..........',
    ], { v: violet[1], V: violet[0], d: violet[2] }, 8, 1 + y);
    f.rows(['gggggggggggggg', '.GGGGGGGGGGGG.'], { g: green[0], G: green[2] }, 9, 15 + y);
    frontArm(f, pose, white, white);
    // The dome: only its edge and a gleam.
    pose.after = () => {
      for (let a = 0; a < 40; a++) {
        const angle = Math.PI + (a / 39) * Math.PI;
        f.glow(Math.round(16 + Math.cos(angle) * 11), Math.round(12 + y + Math.sin(angle) * 12), '#c8f0ff', 170);
      }
      for (const row of [12, 13, 14]) f.glow(5, row + y, '#c8f0ff', 130), f.glow(27, row + y, '#c8f0ff', 170);
      f.glow(25, 5 + y, '#ffffff', 255), f.glow(26, 7 + y, '#ffffff', 255);
    };
  },
  tandyr(f, pose) {
    const y = pose.bob;
    const [green, dark, skin, hair, wood] = [ramp('#2fa07a'), ramp('#2a2a38', 0.24), ramp('#f0c09a'), ramp('#7a2430', 0.34), ramp('#a86a3a')];
    // The chest of drawers on his back.
    f.block(wood, 2, 13 + y, 8, 12), f.rect(wood[0], 2, 13 + y, 8, 1);
    for (const row of [16, 20]) f.rect(wood[3], 3, row + y, 6, 1);
    for (const row of [15, 18, 22]) f.set(5, row + y, '#ffc933'), f.set(6, row + y, '#ffc933');
    backArm(f, pose, green, skin);
    legs(f, pose, dark, ramp('#e8e4da', 0.4), { boots: 2 });
    f.block(dark, 11, 16 + y, 10, 9);
    f.rect('#fff8e6', 13, 22 + y, 8, 2);
    // The haori in squares of green and black, open in the front.
    for (let row = 0; row < 11; row++) for (const [from, to] of [[8, 13], [19, 23]]) for (let x = from; x < to; x++) {
      const even = (Math.floor(x / 2) + Math.floor(row / 2)) % 2 === 0;
      f.set(x - (row > 6 ? Math.max(0, pose.sway - 1) : 0), 16 + row + y, even ? (x > 20 ? green[0] : green[1]) : '#1d1a26');
    }
    face(f, pose, skin, { eye: '#a8324a', brow: hair[2], mouth: '#a8485a' });
    // The earrings of a dealt card.
    f.rows(['w', 'r', 'w', 'k'], { w: '#fff8e6', r: '#e0304a', k: '#4a4a5a' }, 10, 13 + y);
    f.rows([
      '.....hhHhhh.....',
      '...hhHHHhHHhh...',
      '..hhHHhhhHHHhh..',
      '.hhHHhhjhhHHhhh.',
      '.hhhhhjhhhhhhhh.',
      'jhhhhj.jhhjhhhh.',
      'jhhj.....h..jhh.',
      '.jhj.........hh.',
      'jhh...........j.',
      '.jh.............',
      'jh..............',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 8, 0 + y);
    if (pose.face !== 'down') f.rows(['xx.', 'xXx', '.x.'], { x: '#b0342a', X: '#e0604a' }, 14, 5 + y);
    const [hx, hy] = frontArm(f, pose, green, skin);
    // The black blade, a wave of water along it.
    f.set(hx + 1, hy - 1, '#ffc933'), f.set(hx + 2, hy - 1, '#ffc933');
    for (let k = 0; k < 6; k++) f.set(hx + 2 + Math.floor(k / 3), hy - 2 - k, k % 2 ? '#3a3a50' : '#5a5c78');
    pose.after = () => {
      for (let k = 0; k < 7; k++) f.glow(hx + 4 + ((k + pose.frame) % 3 === 0 ? 1 : 0), hy - 2 - k, k % 3 === pose.frame % 3 ? '#ffffff' : '#4ab4f0', 210);
    };
  },
  wegeta(f, pose) {
    const y = pose.bob;
    const [blue, white, gold, skin, hair] = [ramp('#2f4ab8'), GLOVE, ramp('#e8b03a'), ramp('#f0bc90'), ramp('#2a2030', 0.24)];
    backArm(f, pose, blue, white);
    legs(f, pose, blue, white, { boots: 3 });
    f.block(blue, 10, 16 + y, 12, 9);
    // The armour: broad shoulders and bands over the belly.
    f.block(white, 11, 16 + y, 10, 6);
    f.block(gold, 7, 16 + y, 5, 3), f.block(gold, 20, 16 + y, 5, 3);
    f.rect(white[0], 7, 16 + y, 5, 1), f.rect(white[0], 20, 16 + y, 5, 1);
    for (const row of [20, 22]) f.rect(gold[1], 12, row + y, 8, 1);
    f.rect(gold[2], 12, 23 + y, 8, 1), f.rect(gold[1], 11, 24 + y, 3, 3), f.rect(gold[1], 18, 24 + y, 3, 3);
    face(f, pose, skin, { eye: '#2a2030', brow: hair[1], stern: true });
    f.rows([
      '.........hh......',
      '........hHh......',
      '....h..hHHh..h...',
      '...hh.hHHhh.hh...',
      '...hHhhHHhhhHhh..',
      '..hhHHhHHhHhHHh..',
      '..hhHHhhHHhhHHh..',
      '..jhhHhhHhhhHhh..',
      '..jhhj.hhh..jhh..',
      '..jhj...h....jh..',
      '...j..........j..',
    ], { h: hair[1], H: hair[0], j: hair[2] }, 8, -1 + y);
    // The scouter, and the pack of seasoning in his fist.
    if (pose.face !== 'down') f.rows(['ggg', 'gGg', 'ggg'], { g: '#4ad07a', G: '#d0ffd8' }, 19, 9 + y), f.rect('#e8ecf6', 10, 10 + y, 2, 3);
    const [hx, hy] = frontArm(f, pose, blue, white);
    f.rows(['bbb', 'yby', 'bgb', 'bbb'], { b: '#2f6ae0', y: '#ffd23a', g: '#6ad07a' }, hx + 1, hy - 4);
  },
  // ---- Legendarne, druga partia ----
  ogrek(f, pose) {
    const y = pose.bob;
    const [green, cream, vest, plaid] = [ramp('#8abf3a', 0.36, 0.28), ramp('#e8dcb8', 0.4, 0.2), ramp('#7a5030'), ramp('#a8803c')];
    backArm(f, pose, cream, green);
    legs(f, pose, plaid, ramp('#5a3a24'));
    f.block(cream, 8, 16 + y, 15, 9);
    f.block(vest, 8, 16 + y, 5, 9), f.block(vest, 19, 16 + y, 4, 9);
    f.rows(['.k.', 'k.k', '.k.', 'k.k'], { k: vest[2] }, 15, 17 + y);
    f.rect('#3a2418', 9, 23 + y, 14, 2), f.rect('#c9a24a', 15, 23 + y, 3, 2);
    // Ears like trumpets.
    f.rows(['gG.', 'dgG', '.gg', '..g'], { g: green[1], G: green[0], d: green[3] }, 7, 1 + y);
    f.rows(['.Gg', 'Ggd', 'gg.', 'g..'], { g: green[1], G: green[0], d: green[3] }, 22, 1 + y);
    f.rows([
      '....gGGGGgg...',
      '..ggGGGGGggg..',
      '.dggGGGGggggg.',
      '.dgggggggggGg.',
      '.dgggggggggGg.',
      'ddggggggggggg.',
      'dgggggggggggg.',
      'dgggggggggggg.',
      'dggggggggggggg',
      'dggggggggggggg',
      'ddgggggggggggg',
      '.dgggggggggggg',
      '.ddggggggggggg',
      '..dddggggggdd.',
    ], { g: green[1], G: green[0], d: green[2] }, 9, 2 + y);
    if (pose.face === 'down') for (const x of [13, 19]) f.rows(['k.k', '.k.', 'k.k'], { k: INK }, x, 7 + y);
    else for (const x of [13, 19]) {
      f.rect(green[3], x, 6 + y, 4, 1);
      f.rect('#ffffff', x, 8 + y, 3, 2), f.rect('#7a4a1a', x + 1, 8 + y, 2, 2), f.set(x + 2, 9 + y, INK);
      f.rect(green[2], x, 7 + y, 4, 1);
    }
    // The nose, the grin, one tooth.
    f.rows(['.GG.', 'gggg', 'd..d'], { G: green[0], g: green[1], d: green[3] }, 16, 9 + y);
    f.set(17, 11 + y, green[2]), f.set(18, 11 + y, green[2]);
    if (pose.face === 'breath') f.rows(['kkkkkkk', 'krrrrk.'], { k: '#4a1a20', r: '#c0485a' }, 14, 13 + y);
    else f.rows(['k.......k', '.kkwkkkk.'], { k: '#4a5a1a', w: '#fff8e6' }, 13, 12 + y);
    const [hx, hy] = frontArm(f, pose, cream, green);
    // A pickled cucumber.
    f.rows(['.cC', 'ccC', 'dcc', 'cc.', 'dc.'], { c: '#4a8a2a', C: '#9ad05a', d: '#2f6420' }, hx, hy - 5);
    // Fireflies of the bog.
    pose.after = () => {
      for (const [x, row, phase] of [[3, 8, 0], [28, 5, 1], [2, 22, 2], [29, 24, 0], [5, 15, 1]]) {
        const at = row - ((pose.frame + phase) % 3);
        if ((pose.frame + phase) % 4 === 3) continue;
        f.glow(x, at, '#f8ff9a', 255);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.glow(x + dx, at + dy, '#b8e04a', 130);
      }
    };
  },
  pikaczosnek(f, pose) {
    const y = pose.bob;
    const [skin, brown] = [ramp('#ffd92e', 0.5, 0.26), ramp('#a8602a')];
    const s = Math.max(0, pose.sway);
    // The tail, a bolt.
    f.rows(['..yyYY', '.yyyY.', 'yyyY..', '..yyY.', '.yyy..', '...yy.', '..bb..', '...bb.'], { y: skin[1], Y: skin[0], b: brown[1] }, 2 - Math.min(1, s), 13 + y);
    backArm(f, pose, skin, skin);
    legs(f, pose, skin, skin);
    // A body like a bulb of garlic.
    f.rows([
      '..yyyyyyyyyy..',
      '.dyyywwwwyyYy.',
      'dyyywwwwwwyYyy',
      'dyyywwvwwwyyYy',
      'dyyywwvwwwyyyy',
      'dyyywwvwvwyyyy',
      'dyyyywvwvyyyyy',
      '.dyyyywwyyyyy.',
      '..dddyyyyddd..',
    ], { y: skin[1], Y: skin[0], d: skin[2], w: '#fff8e6', v: '#d8b0d0' }, 9, 16 + y);
    // The ears: one up, one flying behind.
    f.rows(['.kk..', '.kkk.', '.yyk.', '.yyY.', '..yyY', '..yyY', '...yy'], { k: INK, y: skin[1], Y: skin[0] }, 8 - Math.min(1, s), -1 + y + s);
    f.rows(['..kk', '.kkk', '.kyy', 'yyY.', 'yyY.', 'yY..', 'yy..'], { k: INK, y: skin[1], Y: skin[0] }, 20, -1 + y);
    f.rows([
      '....yYYYYyy....',
      '..yyYYYYyyyyy..',
      '.dyyyyyyyyyyyy.',
      '.dyyyyyyyyyyyy.',
      'dyyyyyyyyyyyyyy',
      'dyyyyyyyyyyyyyy',
      'dyyyyyyyyyyyyyy',
      'dyyyyyyyyyyyyyy',
      'ddyyyyyyyyyyyyy',
      '.ddyyyyyyyyyyy.',
      '..dddyyyyyydd..',
    ], { y: skin[1], Y: skin[0], d: skin[2] }, 9, 5 + y);
    if (pose.face === 'down') for (const x of [12, 19]) f.rows(['k.k', '.k.', 'k.k'], { k: INK }, x, 8 + y);
    else for (const x of [12, 19]) f.rows(['kwk', 'kkk', 'kbk', '.k.'], { k: INK, w: '#ffffff', b: '#6a3a20' }, x, 8 + y);
    f.rows(['.rr', 'rrR', 'rrr'], { r: '#e8402a', R: '#ff8a6a' }, 10, 12 + y), f.rows(['rr.', 'Rrr', 'rr.'], { r: '#e8402a', R: '#ff8a6a' }, 21, 12 + y);
    f.set(17, 11 + y, INK);
    if (pose.face === 'breath') f.rows(['kkkk', '.rr.'], { k: '#5a1420', r: '#e0506a' }, 15, 13 + y);
    else f.rows(['k.k.k', '.k.k.'], { k: '#7a3a20' }, 15, 12 + y);
    frontArm(f, pose, skin, skin);
    // Lightning, elsewhere in every frame.
    pose.after = () => {
      const bolts = [[[27, 4], [26, 5], [27, 6], [26, 7], [25, 8]], [[3, 6], [4, 7], [3, 8], [4, 9], [5, 10]], [[28, 20], [27, 21], [28, 22], [27, 23]], [[3, 24], [4, 25], [3, 26], [4, 27]], [[28, 12], [27, 13], [28, 14], [27, 15]]];
      for (const at of [pose.frame % 5, (pose.frame + 2) % 5]) for (const [x, row] of bolts[at]) {
        f.glow(x, row, '#ffffff', 255);
        for (const dx of [-1, 1]) f.glow(x + dx, row, '#ffe94a', 190);
      }
    };
  },
  totolotek(f, pose) {
    const y = pose.bob;
    const [fur, belly] = [ramp('#6f7488', 0.32, 0.3), ramp('#ece4d0', 0.4, 0.18)];
    backArm(f, pose, fur, fur);
    legs(f, pose, fur, fur);
    // One great pear of fur.
    const widths = [6, 8, 10, 11, 12, 12, 13, 13, 14, 14, 15, 16, 17, 18, 18, 19, 19, 19, 19, 18, 18, 16, 13];
    widths.forEach((w, at) => {
      const [x, row] = [16 - Math.floor(w / 2), 5 + at + y];
      if (row > 28) return;
      f.rect(fur[1], x, row, w, 1), f.rect(fur[2], x, row, 2, 1), f.set(x + w - 2, row, fur[0]);
    });
    f.rows(['.gG.', '.gG.', 'dggG', 'dggg', '.ggg'], { g: fur[1], G: fur[0], d: fur[2] }, 10, 1 + y);
    f.rows(['.gG.', '.gG.', 'dggG', 'dggg', 'ggg.'], { g: fur[1], G: fur[0], d: fur[2] }, 19, 1 + y);
    [8, 11, 12, 13, 13, 13, 13, 12, 10, 7].forEach((w, at) => f.rect(at > 8 ? belly[2] : belly[1], 17 - Math.floor(w / 2), 17 + at + y, w, 1));
    f.rows(['.g...g...g.', 'g.g.g.g.g.g', '...........', '...g...g...', '..g.g.g.g..'], { g: fur[2] }, 12, 18 + y);
    if (pose.face === 'down') for (const x of [11, 19]) f.rows(['k.k', '.k.', 'k.k'], { k: '#f4f4fa' }, x, 9 + y);
    else for (const x of [11, 19]) f.rows(['.ww.', 'wwww', 'wkkw', '.ww.'], { w: '#ffffff', k: INK }, x, 8 + y);
    f.rows(['kkkk', '.kk.'], { k: INK }, 15, 10 + y);
    if (pose.face === 'breath') f.rows(['kwwwwwwk', 'kkrrrrkk', '.kkkkkk.'], { k: '#3a1420', w: '#ffffff', r: '#e0506a' }, 13, 13 + y);
    else f.rows(['kwkwkwkwk', '.kkkkkkk.'], { k: '#2a2030', w: '#ffffff' }, 12, 13 + y);
    // A leaf against the rain.
    f.rows(['...lL..', '.lllLLl', 'llldlll', '...d...'], { l: '#5ab04a', L: '#a0e07a', d: '#2f6a30' }, 13, 1 + y);
    frontArm(f, pose, fur, fur);
    // Whiskers, and the balls of the lottery that go round it.
    pose.after = () => {
      for (const [x, row] of [[7, 11], [6, 13], [24, 11], [25, 13]]) f.rect(INK, x - 1, row + y, 3, 1);
      ['#ffd23a', '#ff4f6d', '#4da3ff', '#6ad07a'].forEach((color, at) => {
        const angle = ((at + pose.frame / 3) / 4) * Math.PI * 2;
        const [x, row] = [Math.round(15 + Math.cos(angle) * 14), Math.round(11 + Math.sin(angle) * 9)];
        for (const [dx, dy, c] of [[0, 0, '#ffffff'], [1, 0, color], [0, 1, color], [1, 1, mix(color, INK, 0.3)]]) f.glow(x + dx, row + dy, c, 255);
        for (const [dx, dy] of [[-1, 0], [-1, 1], [2, 0], [2, 1], [0, -1], [1, -1], [0, 2], [1, 2]]) f.glow(x + dx, row + dy, color, 90);
      });
    };
  },
};
/** Drawn, not the light round it. */
const solid = (f, x, y) => x >= 0 && y >= 0 && x < F && y < F && f.img.data[(y * F + x) * 4 + 3] === 255;

function sheetOf(paint) {
  const sheet = image(POSES.length * F, F);
  POSES.forEach((given, index) => {
    const f = new Frame();
    const pose = { ...given };
    paint(f, pose);
    f.outline();
    pose.after?.();
    // As it is, with its alpha: draw() would make the light solid.
    for (let y = 0; y < F; y++) f.img.data.copy(sheet.data, (y * sheet.width + index * F) * 4, y * F * 4, (y + 1) * F * 4);
  });
  return sheet;
}

const manifestFile = new URL('manifest.json', ASSETS);
let text = readFileSync(manifestFile, 'utf8');
const { animations } = JSON.parse(text).spritesheets.manekin;
const sheets = Object.entries(SKINS).map(([id, paint]) => [id, sheetOf(paint)]);
const preview = process.argv.indexOf('--preview');
if (preview > 0) {
  const all = image(12 * 34, sheets.length * 34);
  fill(all, '#6a5a80');
  sheets.forEach(([, sheet], row) => { for (let frame = 0; frame < 12; frame++) draw(all, sheet, frame * 34, row * 34, frame * F, 0, F, F); });
  for (let from = 0; from < sheets.length; from += 6) {
    const big = image(all.width * 4, 6 * 34 * 4);
    draw(big, all, 0, 0, 0, from * 34, all.width, 6 * 34, 4);
    writeFileSync(process.argv[preview + 1].replace('.png', `-${from / 6 + 1}.png`), encode(big));
  }
}
if (!process.argv.includes('--dry')) {
  for (const [id, sheet] of sheets) {
    writeFileSync(new URL(`sprites/fale-${id}.png`, ASSETS), encode(sheet));
    if (text.includes(`"fale-${id}":`)) continue;
    const entry = `    "fale-${id}": ${JSON.stringify({ file: `sprites/fale-${id}.png`, frameWidth: F, frameHeight: F, animations })},\n`;
    text = text.replace(/^ {4}"manekin":/m, (line) => entry + line);
  }
  JSON.parse(text);
  writeFileSync(manifestFile, text);
  console.log(`zapisano ${sheets.length} skinów`);
}

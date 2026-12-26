// Draws Kosma and Roma, the catnip, and Trytytka with Kosma in her hair, over the sheets of her that are already drawn.
// Run by generate-placeholders.mjs; like it, existing files are kept unless --force is passed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { decode, draw, encode, fill, image } from './png.mjs';

const force = process.argv.includes('--force');
const assets = new URL('../public/assets/', import.meta.url);
const OUTLINE = '#1b0b1e';
const wanted = (file) => force || !existsSync(new URL(file, assets));
const save = (file, picture) => writeFileSync(new URL(file, assets), encode(picture));
const load = (file) => decode(readFileSync(new URL(file, assets)));

/** b: fur, d: stripes, l: light fur, w: white, p: pink, e: eye, n: nose, k: line. */
const KOSMA = { b: '#a68e68', d: '#3f3327', l: '#c9b083', w: '#fbf7f0', p: '#f0a6a6', e: '#8fd14f', n: '#e07a86', k: '#2a2030' };
const ROMA = { b: '#e08a3c', d: '#b85a20', l: '#f2ab62', w: '#f8d2a0', p: '#f0a6a6', e: '#ffd447', n: '#d8606a', k: '#2a2030' };

/** Paints rows of letters at (x, y); a dot is see-through. */
function letters(picture, rows, palette, x, y) {
  rows.forEach((row, j) => [...row].forEach((letter, i) => palette[letter] && fill(picture, palette[letter], x + i, y + j, 1, 1)));
}
/** A line around everything drawn so far. */
function outline(picture) {
  const { width, height, data } = picture;
  const filled = (x, y) => x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] > 0;
  const edge = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (!filled(x, y) && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) edge.push([x, y]);
  for (const [x, y] of edge) fill(picture, OUTLINE, x, y, 1, 1);
  return picture;
}

const SIT_HEAD = [
  '..........b....b..',
  '..........bb..bb..',
  '..........bpbbpb..',
  '.........bdbddbdb.',
  '.........bbdbbdbb.',
  '.........bekbbekb.',
  '.........wwwnnwww.',
  '.........wwwwwwww.',
  '..........wwwwww..',
];
const SIT_BODY = [
  '.......lbbbwwww...',
  '......lbdbbdwww...',
  '.....lbdbbdbwww...',
  '.....bdbbdbbwww...',
  '.....bbbdbbdbww...',
  '.....bdbbdbbbww...',
  '.....bbdbbdbbww...',
  '....bbbbbbbbbww...',
  '....bwwwbbbww.ww..',
];
const TAIL_LOW = ['..............', '..............', 'd.............', 'bb............', '.bd...........', '..bbdb........'];
const TAIL_UP = ['.d............', '.bb...........', '.bd...........', '..bb..........', '..bbd.........', '...bbb........'];
const blink = (rows) => rows.map((row) => row.replaceAll('ek', 'kk'));

const RUN_BODY = [
  '..................b..b.',
  '..................bbbb.',
  '.................bdbbdb',
  '.................bbekbe',
  '....lllbllbllbbbbbwwwnw',
  '...bbdbbdbbdbbdbbbwwwww',
  '...bbdbbdbbdbbdbbbbwww.',
  '...bbbwwwwwwwwwbbbb....',
];
const TAIL_BACK = ['db.....', '.bbd...', '...bb..'];
const TAIL_PUFF = ['bdb....', 'dbdbb..', 'bdbdbb.', '.bbbbb.'];
const LEGS = {
  far: ['..bbb...........bbbb...', '.bb...............bbb..', 'ww..................ww.'],
  mid: ['...bbb.........bbb.....', '...bb..........bb......', '...ww...........ww.....'],
  near: ['....bbbb.....bbbb......', '......bbb...bbb........', '........ww.ww..........'],
  leap: ['.bbbb............bbbbb.', 'ww..................bww', '.......................'],
};
const ROLL = [
  ['....w..w.....w..w......', '....b..b.....b..b......', '...bbwwwwwwwwwbb..bbb..', '..bbwwwwwwwwwwbbbbwwwb.', '..bdbwwwwwwwwbdbbbwnwbb', 'b.bbdbbdbbdbbdbb.bbkkbb', 'dbbbbdbbdbbdbbb...bbbb.', '.bd................p.p.'],
  ['...w....w...w....w.....', '...bb..b....b...b......', '...bbwwwwwwwwwbb..bbb..', '..bbwwwwwwwwwwbbbbwwwb.', '..bdbwwwwwwwwbdbbbwnwbb', '..bbdbbdbbdbbdbb.bbkkbb', '.bbbbdbbdbbdbbb...bbbb.', 'db.................p.p.'],
];

/** 32x24, facing right, feet on the bottom line. */
const frame = (paint) => {
  const picture = image(32, 24);
  paint(picture);
  return outline(picture);
};
const sit = (palette, tail, head = SIT_HEAD, dy = 0) =>
  frame((p) => {
    letters(p, tail, palette, 5, 23 - tail.length);
    letters(p, SIT_BODY, palette, 7, 14);
    letters(p, head, palette, 7, 5 + dy);
  });
const run = (palette, legs, dy, tail = TAIL_BACK) =>
  frame((p) => {
    letters(p, legs, palette, 5, 20);
    letters(p, tail, palette, 2, 15 - dy);
    letters(p, RUN_BODY, palette, 5, 12 - dy);
    // Raised, she keeps her legs under her.
    if (dy > 0) letters(p, [legs[0]], palette, 5, 19);
  });
const roll = (palette, rows) => frame((p) => letters(p, rows, palette, 5, 15));

function sheet(frames) {
  const { width, height } = frames[0];
  const out = image(width * frames.length, height);
  frames.forEach((one, i) => draw(out, one, i * width, 0));
  return out;
}

for (const [name, palette] of [['kosma', KOSMA], ['roma', ROMA]]) {
  const file = `sprites/cat-${name}.png`;
  if (!wanted(file)) continue;
  save(file, sheet([
    sit(palette, TAIL_LOW), sit(palette, TAIL_UP), sit(palette, TAIL_LOW, blink(SIT_HEAD), 0),
    run(palette, LEGS.far, 0), run(palette, LEGS.mid, 0), run(palette, LEGS.near, 1), run(palette, LEGS.leap, 2),
    roll(palette, ROLL[0]), roll(palette, ROLL[1]),
    // Fury: the tail like a bottle brush.
    run(palette, LEGS.far, 0, TAIL_PUFF), run(palette, LEGS.near, 1, TAIL_PUFF),
  ]));
}

// Kocimiętka: a sprig in a small pot; then what the cats leave of it.
if (wanted('sprites/catnip.png')) {
  const pot = ['..rrrrrrrr..', '..oooooooo..', '...ooooooo..', '...oooooo...'];
  const colors = { r: '#d9764a', o: '#b4513a', g: '#4d9a3a', h: '#86c25e', v: '#a070d0', u: '#c9a6ee' };
  const sprig = (sway) => frame16((p) => {
    letters(p, [['...v...v....', '..uv..uv..v.', '..vu..vu.uv.', '.hgv.hgvhgv.', '.ghg.ghgghg.', '..ghhgghhg..', '...ghgghg...'], ['..v...v.....', '..uv..uv.v..', '..vu..vu.uv.', '.hgv.hgvhgv.', '.ghg.ghgghg.', '..ghhgghhg..', '...ghgghg...']][sway], colors, 2, 4);
    letters(p, pot, colors, 2, 11);
  });
  const eaten = frame16((p) => {
    letters(p, ['....g...g...', '....g..hg...'], colors, 2, 9);
    letters(p, pot, colors, 2, 11);
  });
  save('sprites/catnip.png', sheet([sprig(0), sprig(1), eaten]));
}
// Duża Kocimiętka: three pots in a row, the middle one in front.
if (wanted('sprites/catnip-big.png')) {
  const one = load('sprites/catnip.png');
  save('sprites/catnip-big.png', sheet([[0, 1], [1, 0], [2, 2]].map(([side, middle]) => {
    const picture = image(32, 16);
    for (const [x, index] of [[0, side], [16, side], [8, middle]]) draw(picture, one, x, 0, index * 16, 0, 16, 16);
    return picture;
  })));
}
function frame16(paint) {
  const picture = image(16, 16);
  paint(picture);
  return outline(picture);
}

// Kosma tangled in Trytytka's hair: only the sheets of the scene, from her masked ones.
const CLINGING = [
  [
    '...............b...b.',
    'd..............bb.bb.',
    'bd.............bpbpb.',
    '.bb...........bdbdbdb',
    '..bd..bbbbb...bbdbdbb',
    '..bbbbdbbdbbb.bekbekb',
    '...bdbbdbbdbbbwwwnwww',
    '...bbdbbdbbdbbbwwwww.',
    '...bbbwwwwwbbbbbwww..',
    '....ww.....ww..bb....',
    '...............ww....',
  ],
  [
    '.d.............b...b.',
    '.bd............bb.bb.',
    '..bb...........bpbpb.',
    '..bd..........bdbdbdb',
    '..bb..bbbbb...bbdbdbb',
    '..bbbbdbbdbbb.bekbekb',
    '...bdbbdbbdbbbwwwnwww',
    '...bbdbbdbbdbbbwwwww.',
    '...bbbwwwwwbbbbbwww..',
    '...ww.....ww...bb....',
    '...............ww....',
  ],
];
if (wanted('sprites/boss-trytytka-tangled.png')) {
  const masked = load('sprites/boss-trytytka-mask.png');
  // idle, idle, bat, bat, hurt: which frame of hers, where Kosma's feet are, and from which row her curls cover them.
  const frames = [[0, 0, 11, 21, 18], [1, 1, 11, 22, 19], [12, 0, 8, 15, 13], [13, 1, 8, 15, 13], [14, 1, 11, 22, 19]].map(([from, pose, x, bottom, curls]) => {
    const one = image(48, 48);
    draw(one, masked, 0, 0, from * 48, 0, 48, 48);
    const cat = image(48, 48);
    letters(cat, CLINGING[pose], KOSMA, x - 2, bottom - CLINGING[pose].length + 1);
    draw(one, outline(cat), 0, 0);
    draw(one, masked, 0, curls, from * 48, curls, 48, 48 - curls);
    return one;
  });
  save('sprites/boss-trytytka-tangled.png', sheet(frames));
}

const FACE = [
  '..bb..............bb..',
  '..bbb............bbb..',
  '..bpbb..........bbpb..',
  '..bppbbbdbddbdbbbppb..',
  '..bpbbbbdbddbdbbbbpb..',
  '.bbbbbbbdbddbdbbbbbbb.',
  '.bdbbbbbbbddbbbbbbbdb.',
  'bbbbeeekbbbbbbeeekbbbb',
  'bdbbeekkbbbbbbeekkbbdb',
  'bbbbeekkbbbbbbeekkbbbb',
  'ddbbbeekbbllbbbeekbbdd',
  'bbbbbbbbwwnnwwbbbbbbbb',
  '.bbbwwwwwwnnwwwwwwbbb.',
  '.bwwwwwwwwkkwwwwwwwwb.',
  '..wwwwwwkwwwwkwwwwww..',
  '...wwwwwwkkkkwwwwww...',
  '.....wwwwwwwwwwww.....',
];
if (wanted('portraits/trytytka-tangled.png')) {
  const picture = load('portraits/trytytka-mask.png');
  // Startled: brows up, eyes wide, looking at what has jumped on her head.
  const skin = '#ddd0e0';
  fill(picture, skin, 25, 20, 8, 7);
  fill(picture, skin, 38, 20, 7, 7);
  for (const [x, w] of [[25, 7], [38, 6]]) {
    fill(picture, '#7a4423', x, 17, w, 1);
    fill(picture, '#a86a3a', x + 1, 16, w - 2, 1);
    fill(picture, OUTLINE, x, 21, w, 1);
    fill(picture, '#fbf4f6', x, 22, w, 5);
    fill(picture, '#a00a1c', x + 1, 22, 3, 3);
    fill(picture, OUTLINE, x + 2, 23, 1, 1);
    fill(picture, '#b9a9c4', x, 27, w, 1);
  }
  const cat = image(64, 64);
  // The back and the tail behind, then the face and two paws holding on to the curls.
  letters(cat, ['bdb', 'bbd', 'dbb', 'bbd', 'bdb', '.bbd', '.dbb', '..bbd'], KOSMA, 1, 0);
  letters(cat, FACE, KOSMA, 3, 6);
  letters(cat, ['bdbb', 'bbdb', 'wwww', 'wwww', 'kwkw'], KOSMA, 3, 22);
  letters(cat, ['bdbb', 'bbdb', 'wwww', 'wwww', 'kwkw'], KOSMA, 18, 23);
  draw(picture, outline(cat), 0, 0);
  // Curls over the paws and the chin: she is in it for good.
  for (const [x, y] of [[8, 23], [11, 24], [14, 23], [1, 27], [7, 27], [16, 28], [22, 28]]) {
    fill(picture, '#744021', x, y, 3, 3);
    fill(picture, '#a05c30', x, y, 2, 1);
    fill(picture, '#e8a862', x + 1, y, 1, 1);
  }
  // The green trytytka has slipped out of the bun.
  fill(picture, '#5fc25a', 9, 36, 6, 2);
  fill(picture, '#8ce07c', 9, 36, 5, 1);
  fill(picture, '#5fc25a', 14, 38, 1, 2);
  save('portraits/trytytka-tangled.png', picture);
}

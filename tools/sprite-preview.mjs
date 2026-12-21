// A picture for approving new sprites: they stand on the ground of a theme, in front of its backdrop, beside Lomdi,
// and below the scene every frame of each sprite is shown bigger.
//
//   node tools/sprite-preview.mjs --theme village decor-well decor-haystack candle
//   node tools/sprite-preview.mjs --theme village --room --night --out /tmp/x.png decor-well
//
// A sprite is a key of the asset manifest (its first frame stands in the scene) or a path to a PNG (the whole picture).
// The picture is written to --out, by default preview.png in the current folder, at --scale (default 3).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { darken, decode, draw, encode, fill, image } from './png.mjs';

const PUBLIC = new URL('../public/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('assets/manifest.json', PUBLIC), 'utf8'));

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}
const flags = new Set(process.argv.filter((a) => a.startsWith('--')));
const valued = new Set(['--theme', '--out', '--scale']);
const names = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !valued.has(all[i - 1]));
const theme = option('theme', 'main');
const scale = Number(option('scale', 3));
const out = resolve(option('out', 'preview.png'));

const load = (file) => decode(readFileSync(new URL(file, new URL('assets/', PUBLIC))));

function sprite(name) {
  if (name.endsWith('.png')) {
    const img = decode(readFileSync(resolve(name)));
    return { name, img, w: img.width, h: img.height, frames: 1 };
  }
  const entry = manifest.spritesheets[name];
  if (!entry) throw new Error(`${name}: not in the manifest (give a key of spritesheets or a .png path)`);
  const img = load(entry.file);
  const w = entry.frameWidth ?? img.width, h = entry.frameHeight ?? img.height;
  // A texture stands in the scene as a patch of 3x4 tiles, each with its edges, as painted in the editor.
  if (name.startsWith('texture-')) return { name, img, w: 3 * w, h: 4 * h, frames: 0, texture: true };
  return { name, img, w, h, frames: Math.floor(img.width / w) * Math.floor(img.height / h) };
}

// ---- the scene ----
const roomKey = flags.has('--room') ? (theme === 'main' ? 'hiddenRoom' : `${theme}-room`) : theme;
const backdrop = manifest.backgrounds[roomKey];
if (!backdrop) throw new Error(`no backdrop "${roomKey}"; themes: ${Object.keys(manifest.backgrounds).join(', ')}`);
const items = [sprite('heroine'), ...names.map(sprite)];
const GAP = 12, TILE = 16, GROUND = 3, HEIGHT = 270;
const BIG = 2;
const stripWidth = items.slice(1).reduce((sum, s) => sum + (s.w * BIG + 4) * Math.min(s.frames, 12) + GAP, GAP);
const sceneWidth = Math.max(384, stripWidth, items.reduce((sum, s) => sum + s.w + GAP, GAP));
const scene = image(sceneWidth, HEIGHT);
fill(scene, backdrop.color);
const floor = HEIGHT - GROUND * TILE;
for (const layer of backdrop.layers) {
  const img = load(layer.file);
  const y = layer.anchor === 'top' ? 0 : floor - img.height + 8;
  for (let x = 0; x < sceneWidth; x += img.width) draw(scene, img, x, y);
}
if (flags.has('--night')) darken(scene, 0.35);
const terrainKey = manifest.spritesheets[`terrain-${theme}`] ? `terrain-${theme}` : 'terrain';
const terrain = load(manifest.spritesheets[terrainKey].file);
for (let x = 0; x < sceneWidth; x += TILE) {
  for (let r = 0; r < GROUND; r++) {
    const mask = (r === 0 ? 1 : 0) | (r === GROUND - 1 ? 4 : 0);
    draw(scene, terrain, x, floor + r * TILE, mask * TILE, 0, TILE, TILE);
  }
}
let x = GAP;
for (const s of items) {
  if (s.texture) {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      const mask = (r === 0 ? 1 : 0) | (c === 2 ? 2 : 0) | (r === 3 ? 4 : 0) | (c === 0 ? 8 : 0);
      draw(scene, s.img, x + c * TILE, floor - s.h + r * TILE, mask * TILE, 0, TILE, TILE);
    }
  } else draw(scene, s.img, x, floor - s.h, 0, 0, s.w, s.h);
  x += s.w + GAP;
}

// ---- every frame, bigger, on a checkerboard ----
const stripHeight = Math.max(...items.slice(1).filter((s) => !s.texture).map((s) => s.h), 16) * BIG + 2 * GAP;
const width = sceneWidth;
const sheet = image(width, HEIGHT + (names.length ? stripHeight : 0));
fill(sheet, '#2a2030');
draw(sheet, scene, 0, 0);
for (let y = HEIGHT; y < sheet.height; y += 8)
  for (let cx = 0; cx < width; cx += 8) fill(sheet, ((cx + y) / 8) % 2 ? '#d8d2dc' : '#ece8ef', cx, y, 8, 8);
x = GAP;
for (const s of items.slice(1)) {
  const across = Math.floor(s.img.width / s.w);
  for (let f = 0; f < Math.min(s.frames, 12); f++) {
    draw(sheet, s.img, x, HEIGHT + GAP + (stripHeight - 2 * GAP - s.h * BIG), (f % across) * s.w, Math.floor(f / across) * s.h, s.w, s.h, BIG);
    x += s.w * BIG + 4;
  }
  x += GAP;
}

const big = image(sheet.width * scale, sheet.height * scale);
draw(big, sheet, 0, 0, 0, 0, sheet.width, sheet.height, scale);
writeFileSync(out, encode(big));
console.log(`${out}: ${names.length} sprite(s) on ${roomKey}${flags.has('--night') ? ' at night' : ''}`);

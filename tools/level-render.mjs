// Draws a stretch of a level as the game would: the theme's backdrop, the Tło painted with textures, decors, the terrain
// and the objects (first frame), so decors covering windows or hanging over edges are seen before anyone plays it.
//
//   node tools/level-render.mjs wspolnota --from 0 --to 120 --out /tmp/x.png
//   node tools/level-render.mjs wspolnota --room wspolnota-room --scale 3
//
// --from and --to are columns (default the whole area); --scale defaults to 2; --grid draws a line every 10 columns.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decode, draw, encode, fill, image } from './png.mjs';
import { OBJECTS, decorKey, npcSprite } from '../src/level/objects.ts';

const PUBLIC = new URL('../public/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('assets/manifest.json', PUBLIC), 'utf8'));
const TILE = 16;

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const levelId = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!levelId) throw new Error('usage: node tools/level-render.mjs <level-id> [--room id] [--from c] [--to c] [--scale n] [--out file]');
const level = JSON.parse(readFileSync(new URL(`levels/${levelId}.json`, PUBLIC), 'utf8'));
const roomId = option('room', null);
const area = roomId ? level.hiddenRooms.find((room) => room.id === roomId) : level.main;
if (!area) throw new Error(`no hidden room ${roomId}`);
const theme = level.theme ?? 'main';
const W = area.terrain[0].length, H = area.terrain.length;
const from = Math.max(0, Number(option('from', 0))), to = Math.min(W, Number(option('to', W)));
const scale = Number(option('scale', 2));
const out = resolve(option('out', `${levelId}-${from}-${to}.png`));

const cache = new Map();
const load = (file) => {
  if (!cache.has(file)) cache.set(file, decode(readFileSync(new URL(file, new URL('assets/', PUBLIC)))));
  return cache.get(file);
};
const sheet = (key) => manifest.spritesheets[key];
const themed = (key) => (sheet(`${key}-${theme}`) ? `${key}-${theme}` : key);

const pic = image((to - from) * TILE, H * TILE);
const ox = -from * TILE;

// the theme's backdrop, as in the game: the sky from the top, the rest standing on the ground row
const backKey = roomId ? (theme === 'main' ? 'hiddenRoom' : `${theme}-room`) : theme;
const backdrop = manifest.backgrounds[backKey] ?? manifest.backgrounds.main;
fill(pic, backdrop.color);
const ground = (() => {
  const tops = {};
  for (let c = 0; c < W; c++) {
    let r = H;
    while (r > 0 && area.terrain[r - 1][c] === '#') r--;
    if (r < H) tops[r] = (tops[r] ?? 0) + 1;
  }
  return Number(Object.entries(tops).sort((a, b) => b[1] - a[1])[0]?.[0] ?? H);
})();
for (const layer of backdrop.layers) {
  const img = load(layer.file);
  const y = layer.anchor === 'top' ? 0 : ground * TILE - img.height + 8;
  for (let x = 0; x < pic.width; x += img.width) draw(pic, img, x, y);
}

// tiles: a letter is a texture of the level; edges where the neighbour is not the same
const textures = level.textures ?? [];
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const textureSheet = (letter) => {
  const name = textures[LETTERS.indexOf(letter)];
  const entry = manifest.textures[name] ?? level.own?.textures?.[name];
  return entry?.sheet && sheet(entry.sheet) ? load(sheet(entry.sheet).file) : null;
};
function tiles(rows, same, pick) {
  for (let r = 0; r < H; r++) {
    for (let c = from; c < to; c++) {
      const img = pick(r, c);
      if (!img) continue;
      const mask = (same(r - 1, c, r, c) ? 0 : 1) | (same(r, c + 1, r, c) ? 0 : 2) | (same(r + 1, c, r, c) ? 0 : 4) | (same(r, c - 1, r, c) ? 0 : 8);
      draw(pic, img, ox + c * TILE, r * TILE, mask * TILE, 0, TILE, TILE);
    }
  }
}
const at = (rows, r, c) => (r < 0 || r >= H || c < 0 || c >= W ? null : rows[r][c]);
const back = area.backdrop ?? [];
if (back.length) tiles(back, (r, c, r0, c0) => at(back, r, c) === at(back, r0, c0), (r, c) => (back[r][c] === '.' ? null : textureSheet(back[r][c])));

// objects stand by their middle and bottom, as in the game; decors behind the terrain, the rest in front
const spriteOf = (o) => {
  if (o.type === 'decor') return decorKey(o.decorId, (key) => Boolean(sheet(key)));
  if (o.type === 'npc') return npcSprite(o.characterId);
  if (o.type === 'start') return 'heroine';
  if (o.type === 'catnip' && o.big) return 'catnip-big';
  const key = OBJECTS[o.type]?.sprite;
  return key ? themed(key) : null;
};
function put(o) {
  const key = spriteOf(o);
  const entry = key && sheet(key);
  if (!entry) return;
  const img = load(entry.file);
  const w = entry.frameWidth ?? img.width, h = entry.frameHeight ?? img.height;
  draw(pic, img, Math.round(ox + o.x - w / 2), Math.round(o.y - h), 0, 0, w, h);
}
const inView = (o) => o.x >= from * TILE - 64 && o.x <= to * TILE + 64;
const objects = area.objects.filter(inView);
for (const o of objects) if (o.type === 'decor') put(o);

const skin = area.skin ?? [];
const terrainImg = load(sheet(themed('terrain')).file);
tiles(area.terrain, (r, c) => at(area.terrain, r, c) === '#', (r, c) => {
  if (area.terrain[r][c] !== '#') return null;
  const letter = skin[r]?.[c];
  return (letter && letter !== '.' && textureSheet(letter)) || terrainImg;
});
for (const o of objects) if (o.type !== 'decor') put(o);

if (args.includes('--grid')) {
  for (let c = Math.ceil(from / 10) * 10; c < to; c += 10) fill(pic, '#ff00ff', ox + c * TILE, 0, 1, pic.height);
}

const big = image(pic.width * scale, pic.height * scale);
draw(big, pic, 0, 0, 0, 0, pic.width, pic.height, scale);
writeFileSync(out, encode(big));
console.log(`${out}: ${levelId}${roomId ? `/${roomId}` : ''}, columns ${from}-${to}`);

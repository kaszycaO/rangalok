// A picture for approving new sprites: they stand on the ground of a theme, in front of its backdrop, beside Lomdi,
// and below the scene every frame of each sprite is shown bigger.
//
//   node tools/sprite-preview.mjs --theme village decor-well decor-haystack candle
//   node tools/sprite-preview.mjs --theme village --room --night --out /tmp/x.png decor-well
//
// A sprite is a key of the asset manifest (its first frame stands in the scene) or a path to a PNG (the whole picture).
// The picture is written to --out, by default preview.png in the current folder, at --scale (default 3).
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import { resolve } from 'node:path';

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

// ---- PNG in and out (8 bits a channel, what the game uses) ----
function decode(bytes) {
  let pos = 8;
  let width, height, type, depth, palette, alphas;
  const data = [];
  while (pos < bytes.length) {
    const length = bytes.readUInt32BE(pos);
    const kind = bytes.toString('latin1', pos + 4, pos + 8);
    const body = bytes.subarray(pos + 8, pos + 8 + length);
    if (kind === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8];
      type = body[9];
      if (depth !== 8 || body[12] !== 0) throw new Error('only 8-bit, non-interlaced PNG');
    } else if (kind === 'PLTE') palette = body;
    else if (kind === 'tRNS') alphas = body;
    else if (kind === 'IDAT') data.push(body);
    pos += length + 12;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= channels ? pixels[y * stride + x - channels] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      pixels[y * stride + x] = (v + [0, a, b, (a + b) >> 1, paeth][filter]) & 255;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * channels;
    let px;
    if (type === 6) px = [pixels[s], pixels[s + 1], pixels[s + 2], pixels[s + 3]];
    else if (type === 2) px = [pixels[s], pixels[s + 1], pixels[s + 2], 255];
    else if (type === 0) px = [pixels[s], pixels[s], pixels[s], 255];
    else if (type === 4) px = [pixels[s], pixels[s], pixels[s], pixels[s + 1]];
    else px = [palette[pixels[s] * 3], palette[pixels[s] * 3 + 1], palette[pixels[s] * 3 + 2], alphas?.[pixels[s]] ?? 255];
    rgba.set(px, i * 4);
  }
  return { width, height, data: rgba };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const buf = Buffer.alloc(data.length + 12);
  buf.writeUInt32BE(data.length, 0);
  buf.write(type, 4, 'latin1');
  data.copy(buf, 8);
  buf.writeUInt32BE(crc32(buf.subarray(4, data.length + 8)), data.length + 8);
  return buf;
};
function encode({ width, height, data }) {
  const rows = [];
  for (let y = 0; y < height; y++) rows.push(Buffer.from([0]), data.subarray(y * width * 4, (y + 1) * width * 4));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

// ---- drawing ----
const image = (width, height) => ({ width, height, data: Buffer.alloc(width * height * 4) });
function fill(img, hex, x0 = 0, y0 = 0, w = img.width, h = img.height) {
  const [r, g, b] = Buffer.from(hex.slice(1, 7), 'hex');
  for (let y = Math.max(0, y0); y < Math.min(img.height, y0 + h); y++)
    for (let x = Math.max(0, x0); x < Math.min(img.width, x0 + w); x++) img.data.set([r, g, b, 255], (y * img.width + x) * 4);
}
/** Draws a part (sx, sy, w, h) of src at (x, y), blending its alpha. */
function draw(dst, src, x, y, sx = 0, sy = 0, w = src.width, h = src.height, k = 1) {
  for (let j = 0; j < h * k; j++) {
    for (let i = 0; i < w * k; i++) {
      const dx = x + i, dy = y + j;
      if (dx < 0 || dy < 0 || dx >= dst.width || dy >= dst.height) continue;
      const s = ((sy + Math.floor(j / k)) * src.width + sx + Math.floor(i / k)) * 4;
      const a = src.data[s + 3] / 255;
      if (!a) continue;
      const d = (dy * dst.width + dx) * 4;
      for (let c = 0; c < 3; c++) dst.data[d + c] = Math.round(src.data[s + c] * a + dst.data[d + c] * (1 - a));
      dst.data[d + 3] = 255;
    }
  }
}
function darken(img, factor) {
  for (let i = 0; i < img.data.length; i += 4) for (let c = 0; c < 3; c++) img.data[i + c] = Math.round(img.data[i + c] * factor);
}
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

// Draws the placeholder sprites and icons as PNG files without any image library.
// Existing files are kept, so replaced sprites are safe; pass --force to redraw everything.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const force = process.argv.includes('--force');
const root = new URL('../public/', import.meta.url);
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
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
};

class Bitmap {
  constructor(width, height) {
    Object.assign(this, { width, height, data: Buffer.alloc(width * height * 4) });
  }
  rect(color, x, y, w, h) {
    const rgb = Buffer.from(color.slice(1), 'hex');
    for (let j = Math.max(0, y); j < Math.min(this.height, y + h); j++) {
      for (let i = Math.max(0, x); i < Math.min(this.width, x + w); i++) {
        rgb.copy(this.data, (j * this.width + i) * 4);
        this.data[(j * this.width + i) * 4 + 3] = 255;
      }
    }
  }
  filled(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height && this.data[(y * this.width + x) * 4 + 3] > 0;
  }
  outline(color) {
    const edge = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const near = this.filled(x - 1, y) || this.filled(x + 1, y) || this.filled(x, y - 1) || this.filled(x, y + 1);
        if (!this.filled(x, y) && near) edge.push([x, y]);
      }
    }
    for (const [x, y] of edge) this.rect(color, x, y, 1, 1);
    return this;
  }
  paste(source, x, y, scale = 1) {
    for (let j = 0; j < source.height * scale; j++) {
      for (let i = 0; i < source.width * scale; i++) {
        const from = (Math.floor(j / scale) * source.width + Math.floor(i / scale)) * 4;
        if (source.data[from + 3]) source.data.copy(this.data, ((y + j) * this.width + x + i) * 4, from, from + 4);
      }
    }
  }
  save(path) {
    const url = new URL(path, root);
    if (existsSync(url) && !force) return;
    const rows = [];
    for (let y = 0; y < this.height; y++) {
      rows.push(Buffer.from([0]), this.data.subarray(y * this.width * 4, (y + 1) * this.width * 4));
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(this.width, 0);
    header.writeUInt32BE(this.height, 4);
    header.set([8, 6, 0, 0, 0], 8);
    mkdirSync(new URL('.', url), { recursive: true });
    writeFileSync(url, Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0)),
    ]));
  }
}

const OUTLINE = '#1b0b1e';

/** One 32x32 heroine frame facing right; feet on the bottom row. */
function heroine({ bob = 0, left = [0, 0], right = [0, 0], braid = 0, arm = 0 }) {
  const b = new Bitmap(32, 32);
  const y = bob;
  b.rect('#2a1420', 8 - braid, 12 + y, 4, 10);
  b.rect('#ff9e12', 8 - braid, 17 + y, 3, 2);
  for (const [[dx, dy], x] of [[left, 12], [right, 17]]) {
    b.rect('#1c8f86', x + dx, 23, 4, 6 + dy);
    b.rect('#7a3b1d', x + dx, 28 + dy, 5, 3);
  }
  b.rect('#e2246f', 11, 15 + y, 11, 7);
  b.rect('#e2246f', 10, 20 + y, 13, 4);
  b.rect('#ffc933', 10, 23 + y, 13, 1);
  b.rect('#fbeccb', 16, 16 + y, 5, 6);
  b.rect('#12a5c0', 17, 19 + y, 1, 1);
  b.rect('#ffb31a', 19, 20 + y, 1, 1);
  b.rect('#ffb31a', 10, 14 + y, 12, 2);
  b.rect('#ffb31a', 6, 13 + y, 5, 2);
  b.rect('#e2246f', 21, 16 + y + arm, 3, 3);
  b.rect('#c27e52', 24, 17 + y + arm, 2, 2);
  b.rect('#c27e52', 11, 5 + y, 11, 9);
  b.rect('#2a1420', 9, 4 + y, 13, 3);
  b.rect('#2a1420', 9, 5 + y, 4, 9);
  b.rect('#0f9d9a', 8, 2 + y, 15, 3);
  b.rect('#0f9d9a', 11, 1 + y, 9, 1);
  b.rect('#0a6f70', 8, 4 + y, 15, 1);
  b.rect(OUTLINE, 16, 8 + y, 1, 3);
  b.rect(OUTLINE, 20, 8 + y, 1, 3);
  b.rect('#d3122f', 18, 7 + y, 1, 1);
  b.rect('#8c1d3a', 17, 12 + y, 3, 1);
  return b.outline(OUTLINE);
}

const frames = [
  heroine({}),
  heroine({ bob: 1 }),
  heroine({ left: [-3, -1], right: [3, 0], braid: 1 }),
  heroine({ bob: 1, left: [0, 0], right: [0, -2] }),
  heroine({ left: [3, 0], right: [-3, -1], braid: 1 }),
  heroine({ bob: 1, left: [0, -2], right: [0, 0] }),
  heroine({ left: [-1, -2], right: [2, -3], arm: -4 }),
  heroine({ left: [-3, -1], right: [3, -1], braid: -1, arm: -6 }),
];
const heroineSheet = new Bitmap(32 * frames.length, 32);
frames.forEach((frame, index) => heroineSheet.paste(frame, index * 32, 0));
heroineSheet.save('assets/sprites/heroine.png');

const terrain = new Bitmap(32, 16);
for (const x of [0, 16]) {
  terrain.rect('#b4513a', x, 0, 16, 16);
  terrain.rect('#8d3a2c', x, 7, 16, 1);
  terrain.rect('#8d3a2c', x, 15, 16, 1);
  terrain.rect('#8d3a2c', x + 7, 0, 1, 7);
  terrain.rect('#8d3a2c', x + 15, 8, 1, 7);
  terrain.rect('#cf6c4c', x + 1, 8, 6, 1);
}
terrain.rect('#19a39a', 0, 0, 16, 5);
terrain.rect('#5fd9c7', 0, 0, 16, 1);
for (const x of [2, 10]) {
  terrain.rect('#ffd469', x, 5, 5, 1);
  terrain.rect('#ffd469', x + 1, 6, 3, 1);
  terrain.rect('#ffd469', x + 2, 7, 1, 1);
}
terrain.save('assets/sprites/terrain.png');

const portal = new Bitmap(32, 48);
portal.rect('#d98a1f', 2, 14, 28, 34);
portal.rect('#d98a1f', 5, 7, 22, 8);
portal.rect('#d98a1f', 11, 2, 10, 6);
portal.rect('#3a1a8a', 6, 16, 20, 32);
portal.rect('#3a1a8a', 10, 10, 12, 7);
['#ff3d7a', '#ffb31a', '#19c2c2', '#fff1b0'].forEach((color, arm) => {
  for (let t = 0; t < 7; t += 0.2) {
    const angle = t + arm * 1.57;
    portal.rect(color, Math.round(15 + Math.cos(angle) * (1 + t)), Math.round(29 + Math.sin(angle) * (1 + t * 1.6)), 1, 1);
  }
});
portal.outline(OUTLINE).save('assets/sprites/portal.png');

for (const size of [180, 192, 512]) {
  const icon = new Bitmap(size, size);
  icon.rect('#ffad70', 0, 0, size, size);
  const scale = Math.floor(size / 36);
  const margin = Math.floor((size - 32 * scale) / 2);
  icon.paste(frames[0], margin, margin, scale);
  icon.save(`icons/icon-${size}.png`);
}

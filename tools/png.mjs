// PNG in and out and simple drawing, without any image library: for the preview and render tools.
import { deflateSync, inflateSync } from 'node:zlib';

// ---- PNG in and out (8 bits a channel, what the game uses) ----
export function decode(bytes) {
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
export function encode({ width, height, data }) {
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
export const image = (width, height) => ({ width, height, data: Buffer.alloc(width * height * 4) });
export function fill(img, hex, x0 = 0, y0 = 0, w = img.width, h = img.height) {
  const [r, g, b] = Buffer.from(hex.slice(1, 7), 'hex');
  for (let y = Math.max(0, y0); y < Math.min(img.height, y0 + h); y++)
    for (let x = Math.max(0, x0); x < Math.min(img.width, x0 + w); x++) img.data.set([r, g, b, 255], (y * img.width + x) * 4);
}
/** Draws a part (sx, sy, w, h) of src at (x, y), blending its alpha. */
export function draw(dst, src, x, y, sx = 0, sy = 0, w = src.width, h = src.height, k = 1) {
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
export function darken(img, factor) {
  for (let i = 0; i < img.data.length; i += 4) for (let c = 0; c < 3; c++) img.data[i + c] = Math.round(img.data[i + c] * factor);
}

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
  /** Light from the upper left: brightens the upper edges of a shape and darkens the lower right ones. */
  shade() {
    const source = Buffer.from(this.data);
    const alpha = (x, y) => (x < 0 || y < 0 || x >= this.width || y >= this.height ? 0 : source[(y * this.width + x) * 4 + 3]);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (!alpha(x, y)) continue;
        const i = (y * this.width + x) * 4;
        const same = (dx, dy) => alpha(x + dx, y + dy) && source.readUIntBE(((y + dy) * this.width + x + dx) * 4, 3) === source.readUIntBE(i, 3);
        // Single pixels and thin lines are details, not volumes.
        if (!(same(-1, 0) || same(1, 0)) || !(same(0, -1) || same(0, 1))) continue;
        const factor = !alpha(x, y - 1) || !alpha(x - 1, y) ? 1.16 : !alpha(x + 1, y) || !alpha(x, y + 1) ? 0.78 : !same(0, 1) ? 0.88 : 1;
        for (let k = 0; k < 3; k++) this.data[i + k] = Math.min(255, Math.round(source[i + k] * factor));
      }
    }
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

// The heroine is painted from a palette, so the same strokes also give the mask of her colours.
const PAINT = {
  nails: '#e0122f', lips: '#b8283f', hem: '#e8394f', red: '#c2203c', yellow: '#ffc233', blue: '#2a66b8', teal: '#0f9d9a', tealDark: '#0a6f70',
  skin: '#d9ab83', skinDark: '#b98660', hair: '#2a1420', shoe: '#7a3b1d', lens: '#e9ccae', eye: '#4a2413', frame: '#5a4a48', wood: '#d9b07a', outline: OUTLINE,
  pale: '#cfc3d9', bindi: '#c2203c',
};
const MASK = { nails: '#ff0000', lips: '#00ff00', hem: '#0000ff', red: '#ffff00', yellow: '#ff00ff', blue: '#00ffff', bindi: '#ffff00', teal: '#00ffff', tealDark: '#00ffff' };
/** In the mask, black means: comes back with the last step. */
const maskPalette = Object.fromEntries(Object.keys(PAINT).map((key) => [key, MASK[key] ?? '#000000']));

/** One 32x32 heroine frame facing right; feet on the bottom row. */
function heroine(p, { bob = 0, left = [0, 0], right = [0, 0], braid = 0, arm = 0, stakes = false, mouth = false, pale = false }) {
  const b = new Bitmap(32, 32);
  const y = bob;
  // Braid with a ribbon.
  b.rect(p.hair, 8 - braid, 12 + y, 4, 11);
  b.rect(p.yellow, 8 - braid, 18 + y, 4, 2);
  // Legs: blue trousers under a short sari, brown boots.
  for (const [[dx, dy], x] of [[left, 12], [right, 17]]) {
    b.rect(p.blue, x + dx, 24, 4, 5 + dy);
    b.rect(p.shoe, x + dx, 28 + dy, 5, 3);
  }
  if (stakes) {
    b.rect(p.wood, 13 + left[0], 29, 2, 3);
    b.rect(p.wood, 18 + right[0], 29, 2, 3);
  }
  // Blouse, then the red sari wrapped over it with a golden edge and a bright hem.
  b.rect(p.blue, 11, 15 + y, 11, 5);
  b.rect(p.red, 11, 18 + y, 11, 4);
  b.rect(p.red, 10, 21 + y, 13, 4);
  b.rect(p.hem, 10, 25 + y, 13, 1);
  for (let i = 0; i < 7; i++) {
    b.rect(p.red, 19 - i, 15 + i + y, 4, 1);
    b.rect(p.yellow, 18 - i, 15 + i + y, 1, 1);
  }
  b.rect(p.yellow, 10, 24 + y, 13, 1);
  // Arm and hand with painted nails.
  b.rect(p.blue, 21, 16 + y + arm, 3, 3);
  b.rect(p.skin, 24, 17 + y + arm, 2, 2);
  b.rect(p.nails, 26, 17 + y + arm, 1, 2);
  // Head.
  b.rect(p.skin, 11, 5 + y, 11, 10);
  b.rect(p.hair, 9, 4 + y, 13, 3);
  b.rect(p.hair, 9, 5 + y, 4, 10);
  b.rect(p.teal, 8, 2 + y, 15, 3);
  b.rect(p.teal, 11, 1 + y, 9, 1);
  b.rect(p.tealDark, 8, 4 + y, 15, 1);
  b.rect(p.teal, 15, 0 + y, 1, 1);
  if (pale) {
    // Drained face with crossed-out eyes.
    b.rect(p.pale, 13, 7 + y, 9, 8);
    for (const x of [14, 19]) {
      for (const [dx, dy] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) b.rect(p.outline, x + dx, 8 + y + dy, 1, 1);
    }
    b.rect(p.lips, 16, 13 + y, 4, 1);
  } else {
    // Dark brows, brown eyes behind round glasses.
    for (const x of [14, 19]) {
      b.rect(p.hair, x, 7 + y, 3, 1);
      b.rect(p.frame, x - 1, 8 + y, 1, 2);
      b.rect(p.lens, x, 8 + y, 3, 2);
      b.rect(p.eye, x + 1, 8 + y, 1, 2);
      b.rect(p.frame, x, 10 + y, 3, 1);
    }
    b.rect(p.bindi, 17, 6 + y, 1, 1);
    b.rect(p.skinDark, 20, 11 + y, 1, 1);
    if (mouth) b.rect(p.lips, 19, 12 + y, 3, 2);
    else b.rect(p.lips, 16, 13 + y, 4, 1);
  }
  return b;
}

const POSES = [
  {},
  { bob: 1 },
  { left: [-3, -1], right: [3, 0], braid: 1 },
  { bob: 1, left: [0, 0], right: [0, -2] },
  { left: [3, 0], right: [-3, -1], braid: 1 },
  { bob: 1, left: [0, -2], right: [0, 0] },
  { left: [-1, -2], right: [2, -3], arm: -4 },
  { left: [-3, -1], right: [3, -1], braid: -1, arm: -6 },
  { left: [0, -3], right: [0, -3], braid: -1, arm: -6, stakes: true },
  { mouth: true },
  { pale: true, arm: -3, left: [-1, 0], right: [1, 0] },
  { pale: true, bob: 1, arm: -5, left: [-2, 0], right: [2, 0] },
];
const frames = POSES.map((pose) => heroine(PAINT, pose).shade().outline(OUTLINE));
const heroineSheet = new Bitmap(32 * POSES.length, 32);
const heroineMask = new Bitmap(32 * POSES.length, 32);
POSES.forEach((pose, index) => {
  heroineSheet.paste(frames[index], index * 32, 0);
  heroineMask.paste(heroine(maskPalette, pose), index * 32, 0);
});
heroineSheet.save('assets/sprites/heroine.png');
heroineMask.save('assets/sprites/heroine-mask.png');

// The Manekin of Fale (docs/Fale-multiplayer.md §2.1): her frames and poses, drawn in grey for colouring, with a
// mask of its zones. Every zone is a slightly different grey of the same brightness, so shading keeps their edges.
const MANEKIN = {
  skin: '#c8c8c8', hair: '#c9c9c9', eyes: '#cacaca', top: '#cbcbcb', bottom: '#cccccc', shoes: '#cdcdcd', extra: '#cecece',
  lips: '#9a6a70', pale: '#c8c8c8', outline: OUTLINE,
};
const ZONE_MASK = {
  skin: '#ff0000', hair: '#00ff00', eyes: '#0000ff', top: '#ffff00', bottom: '#ff00ff', shoes: '#00ffff', extra: '#ffffff',
  lips: '#000000', pale: '#ff0000', outline: '#000000',
};

/** One 32x32 Manekin frame facing right: the heroine's shape without her glasses and bindi. */
function manekin(p, { bob = 0, left = [0, 0], right = [0, 0], braid = 0, arm = 0, stakes = false, mouth = false, pale = false }) {
  const b = new Bitmap(32, 32);
  const y = bob;
  b.rect(p.hair, 8 - braid, 12 + y, 4, 11);
  b.rect(p.extra, 8 - braid, 18 + y, 4, 2);
  for (const [[dx, dy], x] of [[left, 12], [right, 17]]) {
    b.rect(p.bottom, x + dx, 24, 4, 5 + dy);
    b.rect(p.shoes, x + dx, 28 + dy, 5, 3);
  }
  if (stakes) {
    b.rect(p.shoes, 13 + left[0], 29, 2, 3);
    b.rect(p.shoes, 18 + right[0], 29, 2, 3);
  }
  b.rect(p.top, 11, 15 + y, 11, 10);
  b.rect(p.top, 10, 21 + y, 13, 5);
  for (let i = 0; i < 7; i++) b.rect(p.extra, 18 - i, 15 + i + y, 1, 1);
  b.rect(p.extra, 10, 24 + y, 13, 1);
  b.rect(p.top, 21, 16 + y + arm, 3, 3);
  b.rect(p.skin, 24, 17 + y + arm, 3, 2);
  b.rect(p.skin, 11, 5 + y, 11, 10);
  b.rect(p.hair, 9, 4 + y, 13, 3);
  b.rect(p.hair, 9, 5 + y, 4, 10);
  b.rect(p.extra, 8, 3 + y, 15, 2);
  if (pale) {
    for (const x of [14, 19]) {
      for (const [dx, dy] of [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]]) b.rect(p.outline, x + dx, 8 + y + dy, 1, 1);
    }
    b.rect(p.lips, 16, 13 + y, 4, 1);
  } else {
    for (const x of [15, 19]) {
      b.rect(p.hair, x - 1, 7 + y, 3, 1);
      b.rect(p.eyes, x, 8 + y, 1, 2);
    }
    if (mouth) b.rect(p.lips, 19, 12 + y, 3, 2);
    else b.rect(p.lips, 16, 12 + y, 4, 1);
  }
  return b;
}
const manekinSheet = new Bitmap(32 * POSES.length, 32);
const manekinZones = new Bitmap(32 * POSES.length, 32);
POSES.forEach((pose, index) => {
  manekinSheet.paste(manekin(MANEKIN, pose).shade().outline(OUTLINE), index * 32, 0);
  manekinZones.paste(manekin(ZONE_MASK, pose), index * 32, 0);
});
manekinSheet.save('assets/sprites/manekin.png');
manekinZones.save('assets/sprites/manekin-zones.png');

// Akcesoria of the Klasy (docs/Fale-multiplayer.md §17.6): drawn over any look, on the Manekin's frames and poses.
const ACCESSORIES = {
  /** A first-aid case hanging from her hand. */
  medic(b, y, arm) {
    const top = 20 + y + arm;
    b.rect('#8a2434', 24, top - 1, 4, 1);
    b.rect('#f2ece4', 22, top, 8, 6);
    b.rect('#d3122f', 25, top + 1, 2, 4);
    b.rect('#d3122f', 24, top + 2, 4, 2);
  },
  /** A shield held before her. */
  tank(b, y, arm) {
    const top = 13 + y + arm;
    b.rect('#ffc233', 23, top, 7, 8);
    b.rect('#ffc233', 24, top + 8, 5, 1);
    b.rect('#ffc233', 25, top + 9, 3, 1);
    b.rect('#2a66b8', 24, top + 1, 5, 7);
    b.rect('#2a66b8', 25, top + 8, 3, 1);
    b.rect('#ffc233', 26, top + 1, 1, 7);
    b.rect('#ffc233', 24, top + 4, 5, 1);
  },
  /** An ace between her fingers. */
  gambler(b, y, arm) {
    const top = 10 + y + arm;
    b.rect('#fff8ec', 24, top, 6, 8);
    b.rect(OUTLINE, 26, top + 2, 2, 1);
    b.rect(OUTLINE, 25, top + 3, 4, 2);
    b.rect(OUTLINE, 26, top + 5, 2, 1);
    b.rect('#d3122f', 24, top, 1, 1);
    b.rect('#d3122f', 29, top + 7, 1, 1);
  },
  /** A string of garlic round her neck. */
  garlicFan(b, y) {
    for (const [x, at] of [[11, 14], [12, 16], [15, 17], [18, 16], [20, 14]]) {
      b.rect('#5d8a3a', x, at + y, 2, 1);
      b.rect('#f6eeda', x, at + 1 + y, 2, 2);
    }
  },
  /** A bib under her chin and a fork held up. */
  foodie(b, y, arm) {
    b.rect('#fff8ec', 13, 14 + y, 7, 1);
    b.rect('#fff8ec', 12, 15 + y, 9, 4);
    b.rect('#fff8ec', 13, 19 + y, 7, 1);
    for (const [x, at] of [[13, 15], [17, 15], [15, 17], [19, 17]]) b.rect('#d3122f', x, at + y, 2, 2);
    const top = 9 + y + arm;
    for (const x of [24, 26, 28]) b.rect('#c9d2e0', x, top, 1, 4);
    b.rect('#c9d2e0', 24, top + 4, 5, 1);
    b.rect('#c9d2e0', 26, top + 5, 1, 7);
  },
  /** A hat with a wide brim and a feather. */
  fencer(b, y) {
    b.rect('#7a1a3a', 10, 1 + y, 11, 3);
    b.rect('#7a1a3a', 7, 4 + y, 18, 2);
    b.rect('#ffc233', 10, 3 + y, 11, 1);
    b.rect('#fff8ec', 5, 1 + y, 5, 2);
    b.rect('#fff8ec', 3, 2 + y, 4, 2);
    b.rect('#c9d2e0', 5, 3 + y, 3, 1);
  },
};
for (const [id, draw] of Object.entries(ACCESSORIES)) {
  const sheet = new Bitmap(32 * POSES.length, 32);
  POSES.forEach(({ bob = 0, arm = 0 }, index) => {
    const frame = new Bitmap(32, 32);
    draw(frame, bob, arm);
    sheet.paste(frame.outline(OUTLINE), index * 32, 0);
  });
  sheet.save(`assets/sprites/accessory-${id}.png`);
}

/** An icon from letters: each a colour of the palette, '.' nothing. */
function lettered(rows, palette) {
  const b = new Bitmap(rows[0].length, rows.length);
  rows.forEach((row, y) => [...row].forEach((letter, x) => letter !== '.' && b.rect(palette[letter], x, y, 1, 1)));
  return b;
}
// Icons of the Klasy, beside the nick: the Akcesorium of each, a head for the Podstawowa.
const CLASS_ICONS = {
  basic: ['...ooooo...', '..ohhhhho..', '.ohhhhhhho.', '.ohsssssho.', '.ohsososho.', '.ohsssssho.', '..ossssso..', '.ottttttto.', 'ottttttttto', 'ottttttttto', 'ooooooooooo'],
  medic: ['...ooooo...', '...o...o...', 'ooooooooooo', 'owwwwrwwwwo', 'owwwwrwwwwo', 'owwrrrrrwwo', 'owwwwrwwwwo', 'owwwwrwwwwo', 'ooooooooooo'],
  tank: ['ooooooooooo', 'oyyyyyyyyyo', 'oybbbybbbyo', 'oybbbybbbyo', 'oyyyyyyyyyo', 'oybbbybbbyo', 'oybbbybbbyo', '.oybbybbyo.', '..oybybyo..', '...oyyyo...', '....ooo....'],
  gambler: ['.ooooooooo.', '.orwwwwwwo.', '.owwwowwwo.', '.owwooowwo.', '.owooooowo.', '.owooooowo.', '.owwwowwwo.', '.owwooowwo.', '.owwwwwwro.', '.ooooooooo.'],
  garlicFan: ['..o.....o..', '.ogo...ogo.', 'owwwo.owwwo', 'owwwo.owwwo', '.ooo...ooo.', '.ogo...ogo.', 'owwwooowwwo', 'owwwogowwwo', '.ooowwwooo.', '...owwwo...', '....ooo....'],
  foodie: ['.ooo.o.o.o.', 'owwooeoeoeo', 'owrwoeoeoeo', 'orwroeeeeeo', 'owrwooeeeo.', 'orwro.oeo..', 'owrwo.oeo..', 'orwro.oeo..', 'owrwo.oeo..', '.ooo..oeo..', '.......o...'],
  fencer: ['.ooo.......', 'owwwooooo..', 'owwwrrrrro.', '.oewrrrrro.', '..oorrrrro.', '..oyyyyyyo.', 'oorrrrrrroo', 'orrrrrrrrro', '.ooooooooo.'],
};
// Posiłki of Pan Stanisław (§19).
const MEAL_ICONS = {
  broth: ['...e...e...', '..e...e....', '...e...e...', '...........', 'ooooooooooo', 'oyyygyyyryo', 'owyyyyyyywo', '.owwwwwwwo.', '..owwwwwo..', '...ooooo...'],
  fishBalls: ['..ooo......', '.onnno.ooo.', 'onynnoonnno', 'onnnnonynno', '.onnnonnnno', '..ooo.onno.', 'bo.obbbooo.', 'bbobbbbbo..', 'bbbbbbbob..', 'bo.obbbo...'],
  cutlet: ['..ooooo....', '.onnnnnoo..', 'onnynnnnno.', 'onnnnnynnno', 'onynnnnnnno', '.onnnynnnno', '..oonnnnoo.', '.g..oooo.g.', 'ggg.....ggg', '.ggggggggg.'],
  dumplings: ['...ooooo...', '..owcwcwo..', '.owcccccwo.', 'owccnncccwo', 'occcnnnccco', 'owcccccccwo', 'ooooooooooo', 'oeeeeeeeeeo', '.ooooooooo.'],
  goulash: ['...e..e....', '....e..e...', '.ooooooooo.', 'orkrkkrkrro', 'ooooooooooo', 'obbbbbbbbbo', 'obbbbbbbbbo', 'obbbbbbbbbo', '.obbbbbbbo.', '..ooooooo..'],
  chicken: ['....oooo...', '...onnnno..', '..onnynnno.', '..onynnnno.', '..onnnnnno.', '...onnnno..', '..owoooo...', 'oowo.......', 'owwo.......', '.ooo.......'],
};
const ICON_COLORS = { e: '#c9d2e0', n: '#d98e32', c: '#f3d9a0', k: '#8a4b22', o: OUTLINE, h: '#6a4028', s: '#d9ab83', t: '#19a39a', w: '#f6eeda', r: '#d3122f', y: '#ffc233', b: '#2a66b8', g: '#5d8a3a' };
for (const [id, rows] of Object.entries(CLASS_ICONS)) lettered(rows, ICON_COLORS).save(`assets/ui/class-${id}.png`);
// Blok of the Miecz: the blade held across, with sparks.
lettered(['......ooo..', 'y....oweo..', '.y..owweo..', '...owweo..y', '..owweo..y.', 'oowweo.....', 'oyyeo.yy...', '.oyyo......', 'ogooyo.y...', 'ogo.oo..y..', '.o.........'], ICON_COLORS).save('assets/ui/block.png');
for (const [id, rows] of Object.entries(MEAL_ICONS)) lettered(rows, ICON_COLORS).save(`assets/ui/meal-${id}.png`);

// Her own, tired clothes in the prologue: a coat, jeans and no bindi.
const MODERN = {
  ...PAINT, nails: '#b08f8c', lips: '#93686c', hem: '#6d626c', red: '#6d626c', yellow: '#857a84', blue: '#465064', teal: '#5d7572', tealDark: '#465a58',
  skin: '#cfae97', skinDark: '#ad8b76', shoe: '#4a3b38', bindi: '#cfae97',
};
const modernSheet = new Bitmap(32 * POSES.length, 32);
POSES.forEach((pose, index) => modernSheet.paste(heroine(MODERN, pose).shade().outline(OUTLINE), index * 32, 0));
modernSheet.save('assets/sprites/heroine-modern.png');
// The same clothes once she has said no kindly and gone home to rest: Kraków in colour.
const MODERN_COLOR = {
  ...MODERN, nails: '#d0405a', lips: '#b8283f', hem: '#c2483c', red: '#c2483c', yellow: '#ffc233', blue: '#2a66b8', teal: '#0f9d9a', tealDark: '#0a6f70',
  skin: '#d9ab83', skinDark: '#b98660', shoe: '#5a3324', bindi: '#d9ab83',
};
const modernColorSheet = new Bitmap(32 * POSES.length, 32);
POSES.forEach((pose, index) => modernColorSheet.paste(heroine(MODERN_COLOR, pose).shade().outline(OUTLINE), index * 32, 0));
modernColorSheet.save('assets/sprites/heroine-modern-color.png');

// One tile per set of exposed sides: 1 top, 2 right, 4 bottom, 8 left.
const terrain = new Bitmap(16 * 16, 16);
/** The same sixteen tiles in other colours. */
function terrainSheet(name, { base, joint, light, dark, edge, top, topLight, topDark, drop }) {
  const sheet = new Bitmap(16 * 16, 16);
  for (let mask = 0; mask < 16; mask++) {
    const tile = new Bitmap(16, 16);
    tile.rect(base, 0, 0, 16, 16);
    for (const [x, y, w] of [[0, 7, 16], [0, 15, 16]]) tile.rect(joint, x, y, w, 1);
    tile.rect(joint, 5, 0, 1, 7);
    tile.rect(joint, 12, 8, 1, 7);
    tile.rect(light, 6, 1, 8, 1);
    tile.rect(light, 1, 9, 9, 1);
    tile.rect(dark, 8, 5, 5, 1);
    tile.rect(dark, 3, 13, 6, 1);
    if (mask & 4) {
      tile.rect(dark, 0, 12, 16, 3);
      tile.rect(edge, 0, 15, 16, 1);
    }
    if (mask & 1) {
      tile.rect(top, 0, 1, 16, 4);
      tile.rect(topLight, 0, 1, 16, 1);
      tile.rect(topDark, 0, 4, 16, 1);
      drop.forEach((color, i) => {
        tile.rect(color, i * 4 + 1, 5, 2, 2);
        tile.rect(color, i * 4 + 1, 2, 2, 2);
      });
      tile.rect(edge, 0, 0, 16, 1);
    }
    if (mask & 2) tile.rect(edge, 15, 0, 1, 16);
    if (mask & 8) tile.rect(edge, 0, 0, 1, 16);
    sheet.paste(tile, mask * 16, 0);
  }
  sheet.save(`assets/sprites/terrain-${name}.png`);
}
terrainSheet('bazar', { base: '#d9a066', joint: '#b07a48', light: '#ecc08a', dark: '#c08850', edge: OUTLINE, top: '#c2203c', topLight: '#ec5a5f', topDark: '#8f1433', drop: ['#ffc233', '#19a39a', '#ffc233', '#ff7a3d'] });
terrainSheet('city-color', { base: '#b89a7a', joint: '#8e7058', light: '#cdb294', dark: '#a3866a', edge: '#3a2a26', top: '#c46a4a', topLight: '#de8a64', topDark: '#9a4a34', drop: ['#ffc233', '#4d9a3a', '#e2246f', '#4d9a3a'] });
terrainSheet('city', { base: '#77737a', joint: '#636067', light: '#868289', dark: '#6c6970', edge: '#2d2a31', top: '#8f8b92', topLight: '#a19da4', topDark: '#757179', drop: ['#858188', '#858188', '#858188', '#858188'] });
terrainSheet('interior', { base: '#4a3a44', joint: '#3a2c36', light: '#584652', dark: '#42343e', edge: OUTLINE, top: '#8a5a34', topLight: '#a8743f', topDark: '#6a4226', drop: ['#a8743f', '#6a4226', '#a8743f', '#6a4226'] });
terrainSheet('village', { base: '#8a6a4a', joint: '#6f5238', light: '#9e7c58', dark: '#7a5c40', edge: OUTLINE, top: '#5fa04a', topLight: '#86c25e', topDark: '#3f7a36', drop: ['#a070d0', '#ffd447', '#f0eef4', '#a070d0'] });

for (let mask = 0; mask < 16; mask++) {
  const tile = new Bitmap(16, 16);
  tile.rect('#b4513a', 0, 0, 16, 16);
  tile.rect('#8d3a2c', 0, 7, 16, 1);
  tile.rect('#8d3a2c', 0, 15, 16, 1);
  tile.rect('#8d3a2c', 7, 0, 1, 7);
  tile.rect('#8d3a2c', 15, 8, 1, 7);
  tile.rect('#cf6c4c', 1, 8, 6, 1);
  tile.rect('#c45f43', 9, 1, 5, 1);
  tile.rect('#a34733', 1, 5, 4, 1);
  tile.rect('#a34733', 10, 13, 4, 1);
  if (mask & 4) {
    tile.rect('#6f2a2b', 0, 12, 16, 3);
    for (const x of [2, 7, 12]) tile.rect('#d98a1f', x, 13, 2, 1);
    tile.rect(OUTLINE, 0, 15, 16, 1);
  }
  if (mask & 1) {
    tile.rect('#19a39a', 0, 1, 16, 4);
    tile.rect('#5fd9c7', 0, 1, 16, 1);
    tile.rect('#0f7f7c', 0, 4, 16, 1);
    tile.rect('#12908a', 4, 2, 1, 2);
    tile.rect('#12908a', 12, 2, 1, 2);
    for (const x of [2, 10]) {
      tile.rect('#ffd469', x, 5, 5, 1);
      tile.rect('#ffd469', x + 1, 6, 3, 1);
      tile.rect('#e2246f', x + 2, 6, 1, 1);
      tile.rect('#ffd469', x + 2, 7, 1, 1);
    }
    tile.rect(OUTLINE, 0, 0, 16, 1);
  }
  if (mask & 2) tile.rect(OUTLINE, 15, 0, 1, 16);
  if (mask & 8) tile.rect(OUTLINE, 0, 0, 1, 16);
  terrain.paste(tile, mask * 16, 0);
}
terrain.save('assets/sprites/terrain.png');

const PORTAL_FRAMES = 4;
const portalSheet = new Bitmap(32 * PORTAL_FRAMES, 48);
for (let index = 0; index < PORTAL_FRAMES; index++) {
  const portal = new Bitmap(32, 48);
  portal.rect('#d98a1f', 2, 14, 28, 34);
  portal.rect('#d98a1f', 5, 7, 22, 8);
  portal.rect('#d98a1f', 11, 2, 10, 6);
  portal.rect('#ffc65c', 2, 14, 1, 34);
  portal.rect('#ffc65c', 5, 7, 2, 1);
  portal.rect('#ffc65c', 11, 2, 10, 1);
  portal.rect('#9c5a14', 29, 14, 1, 34);
  for (const y of [18, 26, 34, 42]) {
    portal.rect('#e2246f', 3, y, 2, 2);
    portal.rect('#19a39a', 27, y, 2, 2);
  }
  portal.rect('#e2246f', 15, 4, 2, 2);
  portal.rect('#3a1a8a', 6, 16, 20, 32);
  portal.rect('#3a1a8a', 10, 10, 12, 7);
  portal.rect('#28106a', 6, 16, 1, 32);
  ['#ff3d7a', '#ffb31a', '#19c2c2', '#fff1b0'].forEach((color, arm) => {
    for (let t = 0; t < 7; t += 0.2) {
      const angle = t + (arm + index / PORTAL_FRAMES) * (Math.PI / 2);
      portal.rect(color, Math.round(15 + Math.cos(angle) * (1 + t)), Math.round(29 + Math.sin(angle) * (1 + t * 1.6)), 1, 1);
    }
  });
  portalSheet.paste(portal.outline(OUTLINE), index * 32, 0);
}
portalSheet.save('assets/sprites/portal.png');

terrainSheet('ghaty', { base: '#c9a37e', joint: '#a07a5c', light: '#dfc09c', dark: '#b08a68', edge: OUTLINE, top: '#e6cfae', topLight: '#f6e6cc', topDark: '#b08f6e', drop: ['#ff9e12', '#e6cfae', '#ff9e12', '#e2246f'] });
terrainSheet('tron', { base: '#4a2a4e', joint: '#351c3a', light: '#5f3a62', dark: '#3d2042', edge: OUTLINE, top: '#a8243f', topLight: '#d0455a', topDark: '#7a1730', drop: ['#ffc933', '#c08a2a', '#c08a2a', '#ffc933'] });
terrainSheet('ogrody', { base: '#7d8a8c', joint: '#626f74', light: '#98a5a5', dark: '#6b787c', edge: OUTLINE, top: '#4f7a5c', topLight: '#6f9a74', topDark: '#3a5d48', drop: ['#3a5d48', '#4f7a5c', '#4f7a5c', '#3a5d48'] });
terrainSheet('rangmahal', { base: '#5a3a5c', joint: '#43294a', light: '#6e4a70', dark: '#4a3050', edge: OUTLINE, top: '#a8703c', topLight: '#d09a5c', topDark: '#7a4c26', drop: ['#ffc233', '#8a5a30', '#8a5a30', '#8a5a30'] });
function save(name, width, height, draw) {
  const bitmap = new Bitmap(width, height);
  draw(bitmap);
  bitmap.shade().outline(OUTLINE).save(`assets/sprites/${name}.png`);
}
const rects = (bitmap, list) => {
  for (const [color, ...boxes] of list) {
    for (let i = 0; i < boxes.length; i += 4) bitmap.rect(color, boxes[i], boxes[i + 1], boxes[i + 2], boxes[i + 3]);
  }
};
const placeholders = {
  brush: [16, 16, [['#ff3d7a', 7, 1, 3, 2, 6, 2, 5, 5], ['#ffa3c0', 6, 4, 1, 2], ['#e9e2d2', 6, 7, 5, 2], ['#b0622a', 7, 9, 3, 6]]],
  garlic: [16, 16, [['#fff8e6', 7, 1, 2, 4, 5, 5, 6, 2, 3, 7, 10, 6, 5, 13, 6, 2], ['#c79bc4', 6, 7, 1, 6, 9, 7, 1, 6]]],
  onion: [16, 16, [['#4d9a3a', 5, 1, 2, 3, 8, 1, 1, 4], ['#c8702a', 5, 4, 6, 2, 3, 6, 10, 7, 5, 13, 6, 2], ['#8a3f17', 6, 6, 1, 7, 10, 6, 1, 7]]],
  easel: [16, 32, [['#7a4420', 7, 1, 2, 30, 2, 18, 2, 13, 12, 18, 2, 13, 1, 20, 14, 2], ['#fff0d0', 1, 4, 14, 16], ['#f08a1d', 6, 7, 5, 5], ['#1c8f86', 2, 14, 12, 5]]],
  turpentine: [16, 16, [['#7ad04a', 1, 12, 14, 4, 4, 10, 8, 2], ['#c8f58a', 4, 12, 3, 1, 9, 11, 2, 1]]],
  'grey-block': [16, 16, [['#8e8a94', 1, 1, 14, 14], ['#aaa6af', 2, 2, 6, 4, 9, 9, 5, 4], ['#6e6a75', 1, 8, 14, 1, 7, 1, 1, 7, 10, 9, 1, 6], ['#57535d', 4, 4, 2, 1, 5, 5, 1, 2, 11, 11, 2, 1, 12, 12, 1, 2]]],
  finish: [32, 48, [['#7a4420', 15, 1, 2, 46, 6, 26, 3, 21, 23, 26, 3, 21], ['#d98a1f', 2, 5, 28, 26], ['#8fd8ff', 4, 7, 24, 22], ['#ffd54a', 18, 10, 6, 6], ['#e2246f', 4, 22, 24, 7], ['#19a39a', 8, 18, 8, 5]]],
  vampling: [32, 32, [['#6b1436', 7, 21, 3, 8, 22, 21, 3, 8], ['#fff0cf', 12, 28, 3, 3, 17, 28, 3, 3], ['#f08a1d', 11, 21, 10, 8], ['#ffe08a', 15, 21, 2, 7], ['#a99ad0', 10, 13, 12, 9], ['#1f1430', 10, 11, 12, 3, 9, 12, 2, 5, 21, 12, 2, 5], ['#ffffff', 12, 16, 3, 3, 17, 16, 3, 3, 13, 21, 1, 1, 18, 21, 1, 1], ['#b3122f', 13, 17, 2, 2, 17, 17, 2, 2]]],
  vampire: [32, 32, [['#4a0f3a', 8, 12, 16, 10, 6, 18, 20, 11], ['#c2173f', 8, 8, 3, 5, 21, 8, 3, 5], ['#1d1730', 12, 24, 3, 7, 17, 24, 3, 7], ['#1f5f9e', 11, 13, 10, 12], ['#ffcc3d', 15, 13, 2, 11], ['#b3a6d6', 11, 4, 10, 9], ['#150d22', 10, 1, 12, 4, 10, 4, 2, 4, 20, 4, 2, 4, 12, 10, 8, 1], ['#c2173f', 13, 7, 2, 2, 17, 7, 2, 2], ['#ffffff', 13, 11, 1, 2, 18, 11, 1, 2]]],
};
/** Draws several frames side by side, each outlined on its own. */
function saveSheet(name, width, height, frameLists) {
  const sheet = new Bitmap(width * frameLists.length, height);
  frameLists.forEach((list, index) => {
    const frame = new Bitmap(width, height);
    rects(frame, list);
    sheet.paste(frame.shade().outline(OUTLINE), index * width, 0);
  });
  sheet.save(`assets/sprites/${name}.png`);
}
/** Draws a sheet again in other colours. */
const recolor = (list, colors) => list.map(([color, ...boxes]) => [colors[color] ?? color, ...boxes]);
/** Moves boxes down, for a one-pixel breathing motion. */
const shift = (list, dy) => list.map(([color, ...boxes]) => [color, ...boxes.map((value, i) => (i % 4 === 1 ? value + dy : value))]);

const vampling = placeholders.vampling[2];
saveSheet('vampling', 32, 32, [
  vampling,
  [vampling[0], ['#fff0cf', 11, 28, 3, 2, 18, 28, 3, 3], ...shift(vampling.slice(2), -1)],
]);
const vampire = placeholders.vampire[2];
const bat = (wing) => [
  ['#5d1c55', 2, wing, 8, 4, 22, wing, 8, 4, 8, 14, 6, 6, 18, 14, 6, 6, 11, 9, 3, 4, 18, 9, 3, 4],
  ['#7a3a7a', 11, 12, 10, 9],
  ['#ffd23d', 13, 14, 2, 2, 17, 14, 2, 2],
  ['#ffffff', 13, 19, 1, 2, 18, 19, 1, 2],
];
saveSheet('vampire', 32, 32, [
  vampire,
  [...vampire.slice(0, 1), ...shift(vampire.slice(1, 2), 1), ...vampire.slice(2)],
  vampire.map(([color, ...boxes]) => [color === '#1f5f9e' || color === '#b3a6d6' ? '#ff8fd0' : color, ...boxes]),
  bat(10),
  bat(17),
  ...[[10, 18, 6], [13, 18, 7]].map(([left, right, height]) => vampire.map((part, index) => (index === 2 ? ['#1d1730', left, 24, 3, 13 - height, right, 24, 3, height] : part))),
]);
// Extras of the film studio: sequins, a plume and a turban.
const extraVampling = [...recolor(vampling, { '#f08a1d': '#e2246f', '#ffe08a': '#ffd54a', '#6b1436': '#19838a' }), ['#ffd54a', 10, 9, 12, 3], ['#e2246f', 15, 6, 3, 4], ['#fff1d6', 12, 23, 1, 1, 18, 24, 1, 1, 13, 26, 1, 1]];
saveSheet('vampling-rangmahal', 32, 32, [extraVampling, shift(extraVampling, -1)]);
const extra = [...recolor(vampire, { '#4a0f3a': '#c9962a', '#1f5f9e': '#e2246f', '#c2173f': '#c2173f', '#150d22': '#c2203c' }), ['#ffd54a', 15, 2, 2, 2], ['#fff1d6', 15, 0, 2, 2], ['#ffe08a', 9, 15, 1, 1, 22, 19, 1, 1, 9, 22, 1, 1, 22, 25, 1, 1]];
saveSheet('vampire-rangmahal', 32, 32, [
  extra,
  [...extra.slice(0, 1), ...shift(extra.slice(1, 2), 1), ...extra.slice(2)],
  recolor(extra, { '#e2246f': '#fff1a0', '#b3a6d6': '#ff8fd0' }),
  bat(10),
  bat(17),
  ...[[10, 18, 6], [13, 18, 7]].map(([left, right, height]) => extra.map((part, index) => (index === 2 ? ['#1d1730', left, 24, 3, 13 - height, right, 24, 3, height] : part))),
]);
// Assistants of the palace: white shirts, ties and papers.
const assistantVampling = [...recolor(vampling, { '#f08a1d': '#e8e4ec', '#ffe08a': '#c2173f', '#6b1436': '#3a3f5a', '#fff0cf': '#2a2436' }), ['#1f1430', 10, 10, 12, 3], ['#fff8e6', 5, 22, 5, 6], ['#8f8aa0', 6, 24, 3, 1, 6, 26, 3, 1]];
saveSheet('vampling-ogrody', 32, 32, [assistantVampling, shift(assistantVampling, -1)]);
const assistant = [...recolor(vampire, { '#4a0f3a': '#3a3f5a', '#1f5f9e': '#e8e4ec', '#ffcc3d': '#c2173f' }), ['#fff8e6', 20, 17, 7, 9], ['#8f8aa0', 21, 19, 5, 1, 21, 21, 5, 1, 21, 23, 3, 1], ['#ffd54a', 12, 7, 4, 1, 16, 7, 4, 1]];
saveSheet('vampire-ogrody', 32, 32, [
  assistant,
  [...assistant.slice(0, 1), ...shift(assistant.slice(1, 2), 1), ...assistant.slice(2)],
  recolor(assistant, { '#e8e4ec': '#ff8fd0', '#b3a6d6': '#ff8fd0' }),
  bat(10),
  bat(17),
  ...[[10, 18, 6], [13, 18, 7]].map(([left, right, height]) => assistant.map((part, index) => (index === 2 ? ['#1d1730', left, 24, 3, 13 - height, right, 24, 3, height] : part))),
]);
// Topielec of the ghats: green-blue and dripping; under the water only ripples and eyes.
const drowned = [...recolor(vampire, { '#4a0f3a': '#1d5c6b', '#1f5f9e': '#2f8f8a', '#ffcc3d': '#9fd8e6', '#b3a6d6': '#9fc7c4', '#150d22': '#0f2a33' }), ['#9fd8e6', 9, 6, 1, 3, 22, 9, 1, 3, 12, 27, 1, 2]];
const ripples = (offset) => [['#9fc7c4', 12, 25, 8, 4], ['#c2173f', 13, 26, 2, 1, 17, 26, 2, 1], ['#9fd8e6', 4 + offset, 29, 9, 1, 19 - offset, 29, 9, 1], ['#e8fbff', 8 + offset, 28, 4, 1, 20 - offset, 28, 3, 1]];
saveSheet('water-vampire', 32, 32, [
  ripples(0),
  ripples(2),
  [...ripples(1), ['#e8fbff', 10, 22, 2, 2, 19, 19, 2, 2, 15, 15, 3, 3, 8, 12, 2, 2]],
  drowned,
  shift(drowned, 1),
]);
// The lighting man of the film studio, with a lamp in his hand.
const lighting = [...recolor(vampire, { '#4a0f3a': '#3a3f5a', '#1f5f9e': '#2a2a33', '#ffcc3d': '#ffd54a' }), ['#55505e', 21, 16, 3, 8], ['#ffe08a', 22, 12, 7, 5], ['#fff8d0', 27, 13, 2, 3]];
saveSheet('light-vampire', 32, 32, [lighting, [...lighting.slice(0, 1), ...shift(lighting.slice(1, 2), 1), ...lighting.slice(2)]]);
// Niewidek of the gardens: leaves all over.
const hedge = [...recolor(vampire, { '#4a0f3a': '#2f6b3a', '#1f5f9e': '#4f9a4a', '#ffcc3d': '#7ac05a', '#b3a6d6': '#a8c79a', '#150d22': '#1f4a2a' }), ['#7ac05a', 6, 18, 3, 3, 23, 20, 3, 3, 9, 26, 3, 2, 21, 25, 3, 2, 12, 1, 3, 2, 18, 0, 3, 2]];
saveSheet('hedge-vampire', 32, 32, [
  hedge,
  [...hedge.slice(0, 1), ...shift(hedge.slice(1, 2), 1), ...hedge.slice(2)],
  ...[[10, 18, 6], [13, 18, 7]].map(([left, right, height]) => hedge.map((part, index) => (index === 2 ? ['#1d1730', left, 24, 3, 13 - height, right, 24, 3, height] : part))),
]);
// Urzędnik: a grey suit, a red tie and a folder ready to throw.
const clerk = [...recolor(vampire, { '#4a0f3a': '#4a4458', '#1f5f9e': '#e8e4ec', '#ffcc3d': '#c2173f' })];
saveSheet('clerk-vampire', 32, 32, [
  [...clerk, ['#d9a441', 21, 16, 7, 9], ['#8a5a20', 21, 19, 7, 1]],
  [...clerk.slice(0, 1), ...shift(clerk.slice(1, 2), 1), ...clerk.slice(2), ['#d9a441', 21, 17, 7, 9], ['#8a5a20', 21, 20, 7, 1]],
  [...clerk, ['#d9a441', 22, 1, 8, 8], ['#8a5a20', 22, 4, 8, 1]],
]);
// ---- Chapter II ----
// Wampirzy strażnik: a breastplate and a helmet of folders; without them, a bare clerk.
const guard = recolor(vampire, { '#4a0f3a': '#4a4458', '#1f5f9e': '#e8e4ec', '#ffcc3d': '#c2173f' });
const armour = [['#d9a441', 8, 13, 16, 11, 10, 0, 12, 3], ['#8a5a20', 8, 16, 16, 1, 8, 20, 16, 1, 10, 2, 12, 1], ['#fff8e6', 10, 14, 3, 2]];
const bob = (list) => [...list.slice(0, 1), ...shift(list.slice(1, 2), 1), ...list.slice(2)];
saveSheet('guard-vampire', 32, 32, [[...guard, ...armour], [...bob(guard), ...shift(armour, 1)], guard, bob(guard)]);
// Wampirze służby specjalne: black uniform and a gas mask against garlic.
const special = [...recolor(vampire, { '#4a0f3a': '#1d1d24', '#1f5f9e': '#2a2a33', '#ffcc3d': '#57565e' }), ['#6f6b70', 11, 9, 10, 4], ['#3a6b3a', 14, 10, 4, 4], ['#8fc08f', 15, 11, 2, 1], ['#2a2436', 10, 8, 1, 3, 21, 8, 1, 3]];
saveSheet('special-vampire', 32, 32, [special, bob(special)]);
// Nietoperek: smaller than a vampire's bat, with yellow eyes.
const batling = (wing) => [['#3a1a4a', 1, wing, 4, 3, 11, wing, 4, 3], ['#5d2a6b', 5, 5, 6, 6], ['#ffe14a', 6, 7, 1, 1, 9, 7, 1, 1], ['#ffffff', 7, 10, 1, 1, 8, 10, 1, 1]];
saveSheet('batling', 16, 16, [batling(4), batling(8)]);
// A candle of the community: out, then a flame that flickers.
const candle = (flame) => [['#f4ead0', 6, 7, 4, 8], ['#d8cdb2', 9, 7, 1, 8], ['#2a2436', 7, 5, 1, 2], ...(flame === null ? [] : [['#ffb31a', 6, 1 + flame, 3, 4 - flame], ['#fff1a0', 7, 2 + flame, 1, 2]])];
saveSheet('candle', 16, 16, [candle(null), candle(0), candle(1)]);
// A hook of the procession's route, and a garlic wreath hung on it.
saveSheet('hook', 16, 16, [[['#6b4a2b', 7, 4, 2, 12], ['#2a2436', 9, 3, 3, 1, 11, 4, 1, 3]]]);
const wreath = [['#5e7a3a', 3, 2, 10, 2, 2, 4, 2, 8, 12, 4, 2, 8, 3, 12, 10, 2], ['#f4ead0', 3, 5, 3, 3, 10, 5, 3, 3, 6, 11, 4, 3, 2, 8, 3, 3, 11, 8, 3, 3], ['#d8cdb2', 4, 7, 1, 1, 11, 7, 1, 1, 7, 13, 2, 1]];
saveSheet('wreath', 16, 16, [wreath]);
// Szary blok z Dybukiem: a grey block whose eyes open now and then.
const greyBlock = placeholders['grey-block'][2];
saveSheet('dybuk-block', 16, 16, [greyBlock, [...greyBlock, ['#2a2436', 5, 7, 2, 1, 9, 7, 2, 1]], [...greyBlock, ['#2a2436', 4, 6, 4, 3, 8, 6, 4, 3], ['#c2173f', 5, 7, 2, 2, 9, 7, 2, 2], ['#ffd0d8', 5, 7, 1, 1, 9, 7, 1, 1]]]);
// Dybuk: a bride in a white veil with a crown of flowers, pale blue, flowing into mist instead of legs.
const veil = (hem) => [['#eeeaf6', 11, 5, 10, 4, 10, 8, 2, 10 + hem, 20, 8, 2, 10 + hem], ['#e2246f', 12, 5, 2, 1, 15, 4, 2, 1, 18, 5, 2, 1]];
const eyes = [['#c2173f', 13, 11, 2, 2, 17, 11, 2, 2]];
const dybuk = (tail) => [
  ['#a9bde0', 12, 15, 8, 7, 13, 22, 6, 3, 14 + tail, 25, 4, 3, 15 + tail * 2, 28, 2, 3],
  ...veil(tail),
  ['#c6d4ee', 12, 9, 8, 6, 9, 17, 2, 2, 21, 17, 2, 2],
  ...eyes,
  ['#ffffff', 14, 14, 1, 1, 17, 14, 1, 1],
];
saveSheet('dybuk', 32, 32, [dybuk(0), dybuk(1), [...veil(0), ...eyes]]);
// A soul going home: a small white light.
save('wisp', 8, 8, (bitmap) => rects(bitmap, [['#fff8e6', 2, 1, 4, 6, 1, 2, 6, 4], ['#ffffff', 3, 2, 2, 3]]));
const mother = (dy) => [
  ['#a3123f', 12, 24, 24, 10, 7, 31, 34, 16],
  ['#ffc02e', 7, 43, 34, 3],
  ['#ffe08a', 8, 40, 32, 1],
  ['#128a82', 13, 24, 6, 7, 18, 30, 7, 7, 28, 38, 7, 5],
  ['#e8592b', 19, 33, 11, 9],
  ['#ffd23d', 21, 35, 7, 1, 21, 39, 7, 1],
  ['#b8a9d9', 13, 33, 5, 5, 31, 33, 5, 5],
  ...shift([
    ['#1a0f26', 14, 9, 20, 16, 19, 2, 10, 8],
    ['#b8a9d9', 16, 11, 16, 14],
    ['#1a0f26', 16, 9, 16, 3],
    ['#ff9e12', 17, 7, 4, 3, 22, 7, 4, 3, 27, 7, 4, 3],
    ['#c2173f', 19, 15, 3, 3, 26, 15, 3, 3],
    ['#1a0f26', 18, 13, 4, 1, 26, 13, 4, 1],
    ['#d3122f', 23, 12, 2, 2],
    ['#8c1d3a', 21, 21, 6, 1],
    ['#ffffff', 21, 22, 1, 2, 26, 22, 1, 2],
    ['#ffc02e', 14, 20, 2, 3, 32, 20, 2, 3],
  ], dy),
];
saveSheet('vampireMother', 48, 48, [mother(0), mother(1)]);
const brush = placeholders.brush[2];
saveSheet('brush', 16, 16, [brush, [...brush, ['#ffe3ec', 8, 3, 1, 3]], [...brush, ['#ffffff', 7, 4, 3, 1, 8, 3, 1, 3], ['#ffd54a', 8, 12, 1, 2]]]);
delete placeholders.brush;
delete placeholders.vampling;
delete placeholders.vampire;

// A diya: an oil lamp on a small stand, lit when reached.
const diya = (flame) => [
  ['#8d5a2b', 6, 22, 4, 8, 3, 29, 10, 2],
  ['#c9772e', 1, 17, 14, 3, 3, 20, 10, 2, 5, 22, 6, 1],
  ['#ffc233', 2, 18, 2, 1, 6, 18, 2, 1, 10, 18, 2, 1],
  ['#3a1f14', 7, 15, 2, 2],
  ...(flame === null ? [] : [['#ff7a1a', 6 - flame, 9, 4, 6, 7, 6 + flame, 2, 3], ['#ffe08a', 7, 10, 2, 4], ['#fff8e0', 7, 12, 2, 2]]),
];
saveSheet('checkpoint', 16, 32, [diya(null), diya(0), diya(1)]);
saveSheet('bite', 32, 32, [10, 6, 2, 0].map((gap) => [
  ['#8c1d3a', 5, 10 - gap, 22, 4, 5, 18 + gap, 22, 4],
  ['#fff1d6', 7, 14 - gap, 4, 3, 21, 14 - gap, 4, 3, 13, 14 - gap, 6, 1, 8, 17 - gap, 2, 2, 22, 17 - gap, 2, 2],
  ['#fff1d6', 11, 15 + gap, 3, 3, 18, 15 + gap, 3, 3],
]));

// Puffs of garlic-coloured vapour: each drifts one place outward per loop, growing and then thinning out.
const BREATH_FRAMES = 4;
const PUFFS = 5;
const breathSheet = new Bitmap(48 * BREATH_FRAMES, 32);
const disc = (bitmap, color, x, y, radius) => {
  for (let dy = -radius; dy <= radius; dy++) {
    const half = Math.round(Math.sqrt(radius * radius - dy * dy));
    bitmap.rect(color, Math.round(x - half), Math.round(y + dy), half * 2 + 1, 1);
  }
};
for (let index = 0; index < BREATH_FRAMES; index++) {
  const frame = new Bitmap(48, 32);
  for (let puff = PUFFS - 1; puff >= 0; puff--) {
    const t = (puff + index / BREATH_FRAMES) / PUFFS;
    const x = 3 + t * 36;
    const y = 16 + Math.sin(t * 8) * t * 4 - t * 2;
    const radius = t < 0.75 ? 1 + t * 8 : 7 - (t - 0.75) * 18;
    if (t > 0.7) {
      // Curls that break away from the fading puff.
      disc(frame, '#efe6fb', x - 1, y - 8, 1);
      disc(frame, '#efe6fb', x + 5, y - 5, 1);
    }
    disc(frame, '#a893d1', x, y, radius + 1);
    disc(frame, '#dccff0', x, y, radius);
    disc(frame, '#fffdf5', x - 0.5, y - 1, Math.max(1, radius - 2));
  }
  breathSheet.paste(frame, index * 48, 0);
}
breathSheet.save('assets/sprites/breath.png');

// ---- Story characters: portraits 64x64 facing right and figures 32x32. ----

const ellipse = (bitmap, color, x, y, rx, ry) => {
  for (let dy = -ry; dy <= ry; dy++) {
    const half = Math.round(rx * Math.sqrt(1 - (dy / ry) ** 2));
    bitmap.rect(color, Math.round(x - half), Math.round(y + dy), half * 2, 1);
  }
};
const CHARACTERS = {
  lomdi: { skin: '#d9ab83', dark: '#b98660', hair: '#2a1420', top: '#2a66b8', trim: '#ffc233', sash: '#c2203c', hem: '#e8394f', nails: '#e0122f', eye: '#4a2413', brow: '#1d0e14', hat: 'beret', hairStyle: 'long', ribbon: '#ff9e12', hatColor: '#0f9d9a', hatDark: '#0a6f70', bindiColor: '#d3122f', glasses: true, bindi: true, mouth: '#b8283f' },
  dadi: { skin: '#a8714a', dark: '#85532f', hair: '#e6e0e0', top: '#8a3fa0', trim: '#ffb31a', sash: '#f08a1d', eye: '#2a1420', brow: '#cfc6c6', hairStyle: 'bun', old: true, bindi: true, earring: true, mouth: '#7a2d2d' },
  chotu: { skin: '#b9b4b4', dark: '#948f8f', hair: '#4a4648', top: '#a39e9e', trim: '#c9c4c4', eye: '#2a2628', brow: '#4a4648', hairStyle: 'short', child: true, mouth: '#6b6567' },
  'chotu-color': { skin: '#a86c42', dark: '#85512e', hair: '#1d1216', top: '#ff8a1a', trim: '#ffe08a', eye: '#2a1420', brow: '#1d1216', hairStyle: 'short', child: true, mouth: '#a8323c' },
  'resident-1': { figureOnly: true, skin: '#aaa5a6', dark: '#8a8586', hair: '#d0cccd', top: '#8e898c', trim: '#b5b0b2', sash: '#777276', eye: '#3a3638', brow: '#b5b0b2', hairStyle: 'bun', mouth: '#6b6567' },
  'resident-2': { figureOnly: true, skin: '#9c9798', dark: '#7d7879', hair: '#4a4648', top: '#b5b0b2', trim: '#8e898c', eye: '#3a3638', brow: '#4a4648', hairStyle: 'short', moustache: '#4a4648', mouth: '#6b6567' },
  'resident-3': { figureOnly: true, skin: '#b5b0b1', dark: '#948f90', hair: '#39363a', top: '#6f6b70', trim: '#9c9798', scarf: '#c9c4c6', eye: '#3a3638', brow: '#39363a', hairStyle: 'long', mouth: '#6b6567' },
  director: { skin: '#b3adad', dark: '#8f8989', hair: '#6b6567', top: '#57525a', trim: '#8f8989', eye: '#2a2628', brow: '#57525a', hairStyle: 'short', moustache: '#57525a', hat: 'cap', old: true, mouth: '#6b6567', scarf: '#a39e9e' },
  'director-color': { skin: '#c48a62', dark: '#a06c48', hair: '#3a2a26', top: '#1f7a8c', trim: '#ffc233', eye: '#2a1420', brow: '#3a2a26', hairStyle: 'short', moustache: '#3a2a26', hat: 'cap', old: true, mouth: '#a8323c', scarf: '#e2246f' },
  'resident-1-color': { figureOnly: true, skin: '#a8714a', dark: '#85532f', hair: '#e6e0e0', top: '#19a39a', trim: '#ffc233', sash: '#e2246f', eye: '#2a1420', brow: '#cfc6c6', hairStyle: 'bun', mouth: '#7a2d2d' },
  'resident-2-color': { figureOnly: true, skin: '#9c6238', dark: '#7a4a28', hair: '#1d1216', top: '#ffb31a', trim: '#e2246f', eye: '#2a1420', brow: '#1d1216', hairStyle: 'short', moustache: '#1d1216', mouth: '#8a3030' },
  'resident-3-color': { figureOnly: true, skin: '#c08a5e', dark: '#9c6a42', hair: '#2a1420', top: '#7a3bb8', trim: '#ffe08a', scarf: '#19a39a', eye: '#2a1420', brow: '#2a1420', hairStyle: 'long', mouth: '#a8323c' },
  wolodia: { skin: '#e6d3cf', dark: '#c4aba8', hair: '#c9a45a', top: '#39446b', trim: '#8fa0d0', eye: '#4d79b8', brow: '#9a7a3c', hairStyle: 'slick', camera: true, scarf: '#d9dbe6', mouth: '#a84a55' },
  vladimir: { skin: '#cfc3d9', dark: '#a597b5', hair: '#c9a45a', top: '#1d1730', trim: '#c2173f', eye: '#e0122f', brow: '#5d4522', hairStyle: 'slick', collar: '#c2173f', fangs: true, mouth: '#7a1030' },
  izabela: { skin: '#e3cfd6', dark: '#c0a5b0', hair: '#1d0e1a', top: '#5d1040', trim: '#ffc933', eye: '#d3122f', brow: '#1d0e1a', hairStyle: 'bun', crown: true, fangs: true, collar: '#8c1d3a', earring: true, mouth: '#b3122f' },
  bechehra: { skin: '#8d8494', dark: '#6f6678', hair: '#2d2833', top: '#3a3542', trim: '#57505f', hairStyle: 'short', hood: '#2b2632', faceless: true },
  'lomdi-modern': { skin: '#cfae97', dark: '#ad8b76', hair: '#2a1d22', top: '#6d626c', trim: '#857a84', eye: '#4a2413', brow: '#1d0e14', hat: 'beret', hairStyle: 'long', ribbon: '#5d565c', hatColor: '#5d7572', hatDark: '#465a58', glasses: true, mouth: '#93686c', portraitOnly: true },
  'lomdi-modern-color': { skin: '#d9ab83', dark: '#b98660', hair: '#2a1420', top: '#c2483c', trim: '#ffc233', eye: '#4a2413', brow: '#1d0e14', hat: 'beret', hairStyle: 'long', ribbon: '#ff9e12', hatColor: '#0f9d9a', hatDark: '#0a6f70', glasses: true, mouth: '#b8283f', portraitOnly: true },
  // Kraków in colour: nobody has red eyes any more.
  'passerby-1-color': { figureOnly: true, skin: '#d9a98a', dark: '#b5866a', hair: '#6b3a24', top: '#2f8f5b', trim: '#ffd469', eye: '#2a1420', brow: '#6b3a24', hairStyle: 'bun', mouth: '#b8485a' },
  'passerby-2-color': { figureOnly: true, skin: '#c99272', dark: '#a5704f', hair: '#2a1d1a', top: '#3a5fb0', scarf: '#ff9e12', eye: '#2a1420', brow: '#2a1d1a', hairStyle: 'short', mouth: '#a8485a' },
  'passerby-3-color': { figureOnly: true, skin: '#e8c4a8', dark: '#c4a084', hair: '#c9a45a', top: '#d0457a', trim: '#4a3a6a', eye: '#2a1420', brow: '#9a7a3c', hairStyle: 'slick', mouth: '#b8485a' },
  'passerby-4-color': { figureOnly: true, skin: '#d0a080', dark: '#ab7c5d', hair: '#4a2e22', top: '#c2203c', hat: 'cap', eye: '#2a1420', brow: '#4a2e22', hairStyle: 'short', moustache: '#4a2e22', mouth: '#a8485a' },
  'vendor-color': { figureOnly: true, skin: '#d9a98a', dark: '#b5866a', hair: '#4a2e22', top: '#f4f1ea', trim: '#c2203c', eye: '#2a1420', brow: '#4a2e22', hairStyle: 'short', hat: 'cap', mouth: '#a8485a' },
  'izabela-color': { figureOnly: true, skin: '#e8c9b8', dark: '#c4a594', hair: '#1d0e1a', top: '#7a1a4a', trim: '#ffc933', eye: '#5a3a2a', brow: '#1d0e1a', hairStyle: 'bun', crown: true, collar: '#c2483c', earring: true, mouth: '#c2483c' },
  'passerby-1': { figureOnly: true, skin: '#b5aba8', dark: '#938986', hair: '#4f4a4b', top: '#6a676c', trim: '#8a878c', eye: '#ff1a2e', brow: '#4f4a4b', hairStyle: 'bun', mouth: '#6b6567' },
  'passerby-2': { figureOnly: true, skin: '#a39a97', dark: '#857c79', hair: '#39363a', top: '#57565e', scarf: '#8a878c', eye: '#ff1a2e', brow: '#39363a', hairStyle: 'short', mouth: '#6b6567' },
  'passerby-3': { figureOnly: true, skin: '#c2b8b5', dark: '#a09693', hair: '#7a7477', top: '#7d7a80', trim: '#5d5a60', eye: '#ff1a2e', brow: '#5d585b', hairStyle: 'slick', mouth: '#7a7376' },
  'passerby-4': { figureOnly: true, skin: '#aca29f', dark: '#8c827f', hair: '#5a5457', top: '#4d4b52', hat: 'cap', eye: '#ff1a2e', brow: '#4a4648', hairStyle: 'short', moustache: '#4a4648', mouth: '#6b6567' },
  hulia: { skin: '#9c6238', dark: '#7a4a28', hair: '#2a1420', top: '#e2246f', trim: '#ffc233', eye: '#2a1420', brow: '#1d1216', hairStyle: 'bun', hat: 'toque', apron: true, earring: true, bindi: true, mouth: '#b8283f', ladle: true },
  artist: { skin: '#b07a4e', dark: '#8c5a36', hair: '#1d1216', top: '#efe2c8', trim: '#c9b48e', scarf: '#ff8a1a', eye: '#2a1420', brow: '#1d1216', hairStyle: 'short', moustache: '#1d1216', hat: 'beret', hatColor: '#c2173f', hatDark: '#8c1d3a', mouth: '#8a3030', splats: true, palette: true },
  safed: { skin: '#c9926a', dark: '#a5734e', hair: '#e4e0e8', top: '#f4f1ea', trim: '#c9c2b8', scarf: '#d3122f', eye: '#2a1420', brow: '#9a94a0', hairStyle: 'bun', earring: true, glasses: true, mouth: '#c2173f' },
  vendor: { skin: '#b5aba8', dark: '#938986', hair: '#5a5453', top: '#8f8a8c', trim: '#c9c4c4', eye: '#b3122f', brow: '#5a5453', hairStyle: 'short', hat: 'cap', mouth: '#6b6567' },
  // Chapter II.
  ruti: { skin: '#e8c4a8', dark: '#c4a084', hair: '#d9a441', top: '#ffd23f', trim: '#ff8a1a', scarf: '#ff8a1a', eye: '#e0122f', brow: '#9a7a3c', hairStyle: 'long', ribbon: '#ffd23f', earring: true, mouth: '#c2483c' },
  pianisty: { skin: '#b5b0b1', dark: '#948f90', hair: '#d0cccd', top: '#5d5a60', trim: '#8e898c', scarf: '#a39e9e', eye: '#3a3638', brow: '#d0cccd', hairStyle: 'short', moustache: '#d0cccd', glasses: true, old: true, mouth: '#6b6567' },
  'pianisty-color': { skin: '#e0b89a', dark: '#bd9578', hair: '#f4f1ea', top: '#2f5a8f', trim: '#ffc233', scarf: '#c2203c', eye: '#2a1420', brow: '#f4f1ea', hairStyle: 'short', moustache: '#f4f1ea', glasses: true, old: true, mouth: '#a8485a' },
  piedmont: { skin: '#d9a98a', dark: '#b5866a', hair: '#6b4a2a', top: '#7a5a3a', trim: '#ffd56a', scarf: '#2f8f5b', eye: '#2a1420', brow: '#6b4a2a', hairStyle: 'short', moustache: '#6b4a2a', hat: 'beret', hatColor: '#2f5a3a', hatDark: '#1f3f28', mouth: '#a8485a' },
  priest: { skin: '#e0bfa5', dark: '#bd9c82', hair: '#8a8586', top: '#1d1730', trim: '#2a2436', collar: '#f4f1ea', eye: '#2a1420', brow: '#8a8586', hairStyle: 'short', old: true, mouth: '#a8485a' },
  sovereign: { skin: '#d9b39a', dark: '#b5907a', hair: '#2a1d1a', top: '#2a66b8', trim: '#9fd8e6', scarf: '#4da3ff', eye: '#2a4a8a', brow: '#2a1d1a', hairStyle: 'short', mouth: '#a8485a' },
  hunter: { skin: '#c99272', dark: '#a5704f', hair: '#4a2e22', top: '#6b8f3a', trim: '#f4f1ea', scarf: '#f4f1ea', eye: '#2a1420', brow: '#4a2e22', hairStyle: 'short', hat: 'cap', moustache: '#4a2e22', mouth: '#a8485a' },
  mayor: { skin: '#e0b89a', dark: '#bd9578', hair: '#8a8586', top: '#2a2436', trim: '#ffc933', collar: '#ffc933', eye: '#2a1420', brow: '#8a8586', hairStyle: 'short', moustache: '#8a8586', old: true, mouth: '#a8485a' },
};

function portrait(c, finish = true) {
  const b = new Bitmap(64, 64);
  const drop = c.child ? 8 : 0;
  const y = drop;
  if (c.hairStyle === 'long') {
    b.rect(c.hair, 13, 22, 14, 34);
    b.rect(c.hair, 11, 40, 8, 20);
    b.rect(c.ribbon, 11, 52, 8, 2);
  }
  if (c.hood) ellipse(b, c.hood, 31, 26, 21, 24);
  // Shoulders and neck.
  ellipse(b, c.top, 32, 68, c.child ? 20 : 28, 20);
  b.rect(c.dark, 26, 42, 11, 10);
  if (c.collar) {
    for (let i = 0; i < 14; i++) {
      b.rect(c.collar, 10 + Math.round(i * 0.8), 40 + i, 8, 1);
      b.rect(c.collar, 46 - Math.round(i * 0.8), 40 + i, 8, 1);
    }
  }
  if (c.sash) {
    for (let i = 0; i < 16; i++) {
      for (let x = 38 - i * 2; x < 40 - i * 2 + (c.hem ? 22 : 12); x++) {
        // Only where the shoulders already are.
        if (!b.filled(x, 49 + i)) continue;
        if (x >= 40 - i * 2) b.rect(c.sash, x, 49 + i, 1, 1);
        if (c.hem && x < 42 - i * 2) b.rect(c.hem, x, 49 + i, 1, 1);
      }
    }
  }
  if (c.trim) for (let i = 0; i < 14; i++) b.rect(c.trim, 27 + Math.round(i / 3), 50 + i, 3, 1);
  if (c.scarf) {
    ellipse(b, c.scarf, 32, 51, 12, 4);
    b.rect(c.scarf, 36, 52, 6, 12);
  }
  if (c.apron) {
    b.rect('#fff8e6', 22, 52, 20, 12);
    b.rect('#e8dcc4', 22, 52, 20, 1);
  }
  if (c.splats) for (const [color, x, sy] of [['#e2246f', 14, 56], ['#19a39a', 22, 60], ['#ffc233', 46, 57], ['#2a66b8', 50, 61], ['#e2246f', 42, 62]]) b.rect(color, x, sy, 3, 2);
  if (c.camera) {
    b.rect('#1b1b22', 24, 56, 18, 8);
    ellipse(b, '#57607a', 33, 60, 4, 4);
    ellipse(b, '#a9c9e6', 33, 60, 2, 2);
    b.rect('#1b1b22', 22, 46, 1, 12);
    b.rect('#1b1b22', 44, 46, 1, 12);
  }
  // Head.
  if (c.hairStyle === 'bun') ellipse(b, c.hair, 22, 9, 9, 7);
  ellipse(b, c.hair, 30, 24 + y, 17, 18);
  ellipse(b, c.skin, 33, 29 + y, 14, 16);
  ellipse(b, c.dark, 21, 31 + y, 3, 4);
  if (c.earring) ellipse(b, '#ffc933', 20, 37 + y, 2, 3);
  // Hair over the forehead.
  if (c.hairStyle === 'slick') for (let i = 0; i < 8; i++) b.rect(c.hair, 20, 10 + i, 26 - i * 2, 1);
  else for (let i = 0; i < 7; i++) b.rect(c.hair, 18, 13 + i + y, 28 - i * 3, 1);
  if (c.hairStyle === 'bun') for (let i = 0; i < 4; i++) b.rect(c.hair, 34 + i * 2, 13 + i, 10 - i, 1);
  if (c.faceless) {
    ellipse(b, c.dark, 35, 30, 9, 12);
    ellipse(b, c.skin, 34, 29, 9, 12);
  } else {
    for (const [x, w] of [[28, 6], [39, 5]]) {
      b.rect(c.brow, x - 1, 23 + y, w + 1, 2);
      b.rect('#ffffff', x, 27 + y, w, 5);
      b.rect(c.eye, x + 2, 27 + y, 3, 5);
      b.rect('#0f0710', x + 3, 28 + y, 1, 3);
      b.rect('#ffffff', x + 2, 28 + y, 1, 1);
      b.rect(c.dark, x, 26 + y, w, 1);
      if (c.old) b.rect(c.dark, x, 34 + y, w - 1, 1);
    }
    if (c.glasses) {
      for (const [x, w] of [[26, 10], [37, 9]]) {
        b.rect('#1b0b1e', x, 25 + y, w, 1);
        b.rect('#1b0b1e', x, 33 + y, w, 1);
        b.rect('#1b0b1e', x, 25 + y, 1, 9);
        b.rect('#1b0b1e', x + w - 1, 25 + y, 1, 9);
        b.rect('#ffffff', x + w - 3, 26 + y, 1, 2);
      }
      b.rect('#1b0b1e', 36, 28 + y, 1, 1);
      b.rect('#1b0b1e', 20, 28 + y, 6, 1);
    }
    b.rect(c.dark, 37, 33 + y, 2, 4);
    b.rect(c.dark, 35, 37 + y, 4, 1);
    b.rect(c.mouth, 31, 40 + y, 9, 2);
    b.rect(c.mouth, 33, 42 + y, 5, 1);
    if (c.fangs) {
      b.rect('#ffffff', 32, 41 + y, 1, 3);
      b.rect('#ffffff', 38, 41 + y, 1, 3);
    }
    if (c.moustache) b.rect(c.moustache, 29, 38 + y, 13, 2);
    if (c.bindi) b.rect(c.bindiColor ?? '#d3122f', 35, 20 + y, 2, 2);
  }
  if (c.hat === 'beret') {
    ellipse(b, c.hatColor, 29, 12, 20, 8);
    b.rect(c.hatDark, 13, 17, 33, 2);
    b.rect(c.hatColor, 28, 2, 2, 4);
  }
  if (c.hat === 'toque') {
    b.rect('#fff8e6', 16, 10, 30, 6);
    ellipse(b, '#fff8e6', 24, 6, 8, 6);
    ellipse(b, '#fff8e6', 38, 6, 8, 6);
    ellipse(b, '#fff8e6', 31, 3, 8, 4);
    b.rect('#e8dcc4', 16, 14, 30, 2);
  }
  if (c.hat === 'cap') {
    ellipse(b, '#4a4648', 31, 13, 17, 8);
    b.rect('#3a3638', 32, 18, 20, 3);
  }
  if (c.crown) {
    b.rect('#ffc933', 18, 12, 26, 4);
    for (const x of [18, 24, 30, 36, 42]) b.rect('#ffc933', x, 8, 3, 5);
    for (const x of [24, 36]) b.rect('#e2246f', x, 13, 3, 2);
  }
  if (c.nails) {
    // A hand holding the edge of the sari.
    ellipse(b, c.hem, 45, 58, 5, 6);
    ellipse(b, c.skin, 47, 56, 6, 5);
    for (const y of [52, 55, 58]) {
      b.rect(c.skin, 40, y, 8, 2);
      b.rect(c.dark, 42, y + 2, 5, 1);
      b.rect(c.nails, 39, y, 3, 2);
    }
  }
  return finish ? b.shade().outline(OUTLINE) : b;
}

function figure(c, bob) {
  const b = new Bitmap(32, 32);
  const y = bob + (c.child ? 7 : 0);
  const body = c.child ? 23 : 16;
  if (c.hood) b.rect(c.hood, 9, 2 + y, 14, 14);
  b.rect('#4a2b20', 12, 28, 4, 3);
  b.rect('#4a2b20', 17, 28, 4, 3);
  b.rect(c.top, 10, body - (c.child ? 0 : 1) + bob, 12, 29 - body - bob);
  b.rect(c.top, 8, body + 1 + bob, 16, 6);
  if (c.trim) b.rect(c.trim, 15, body + bob, 2, 12 - (body - 16));
  if (c.sash) for (let i = 0; i < 6; i++) b.rect(c.sash, 19 - i * 2, body + i + bob, 4, 2);
  if (c.collar) {
    b.rect(c.collar, 8, 11 + y, 3, 5);
    b.rect(c.collar, 21, 11 + y, 3, 5);
  }
  if (c.scarf) b.rect(c.scarf, 11, 14 + y, 10, 2);
  if (c.camera) {
    b.rect('#1b1b22', 14, 19 + y, 7, 4);
    b.rect('#a9c9e6', 17, 20 + y, 2, 2);
  }
  if (c.hairStyle === 'bun') b.rect(c.hair, 8, 1 + y, 6, 5);
  b.rect(c.hair, 10, 3 + y, 12, 10);
  b.rect(c.skin, 12, 6 + y, 10, 9);
  b.rect(c.hair, 11, 4 + y, 10, 2);
  if (c.faceless) b.rect(c.dark, 13, 8 + y, 8, 6);
  else {
    b.rect(c.eye, 15, 9 + y, 1, 2);
    b.rect(c.eye, 19, 9 + y, 1, 2);
    b.rect(c.mouth, 16, 13 + y, 4, 1);
    if (c.bindi) b.rect('#d3122f', 17, 7 + y, 1, 1);
    if (c.moustache) b.rect(c.moustache, 15, 12 + y, 6, 1);
  }
  if (c.hat === 'cap') {
    b.rect('#4a4648', 10, 2 + y, 12, 4);
    b.rect('#3a3638', 18, 5 + y, 6, 1);
  }
  if (c.apron) b.rect('#fff8e6', 11, 18 + bob, 10, 10);
  if (c.ladle) {
    b.rect('#9aa0aa', 24, 9 + bob, 1, 11);
    b.rect('#9aa0aa', 23, 19 + bob, 3, 2);
  }
  if (c.hat === 'toque') {
    b.rect('#fff8e6', 10, 0 + y, 12, 4);
    b.rect('#e8dcc4', 10, 3 + y, 12, 1);
  }
  if (c.hat === 'beret') {
    b.rect(c.hatColor, 9, 2 + y, 14, 3);
    b.rect(c.hatColor, 15, 1 + y, 2, 1);
  }
  if (c.splats) for (const [color, x, sy] of [['#e2246f', 11, 19], ['#19a39a', 19, 22], ['#ffc233', 13, 25]]) b.rect(color, x, sy + bob, 2, 1);
  if (c.palette) {
    b.rect('#c98a4a', 21, 17 + bob, 8, 5);
    for (const [color, x, py] of [['#e2246f', 22, 18], ['#ffc233', 24, 18], ['#19a39a', 26, 19], ['#2a66b8', 23, 20]]) b.rect(color, x, py + bob, 1, 1);
    b.rect('#7a4420', 26, 12 + bob, 1, 6);
  }
  if (c.crown) for (const x of [11, 15, 19]) b.rect('#ffc933', x, 1 + y, 2, 4);
  return b.shade().outline(OUTLINE);
}

for (const [id, character] of Object.entries(CHARACTERS)) {
  if (!character.figureOnly) portrait(character).save(`assets/portraits/${id}.png`);
  if (id === 'lomdi') {
    const keys = { skin: 'skin', dark: 'skinDark', hair: 'hair', top: 'blue', trim: 'yellow', sash: 'red', hem: 'hem', nails: 'nails', eye: 'eye', brow: 'hair', ribbon: 'yellow', hatColor: 'teal', hatDark: 'tealDark', bindiColor: 'red', mouth: 'lips' };
    const masked = { ...character };
    for (const [part, paint] of Object.entries(keys)) masked[part] = maskPalette[paint];
    portrait(masked, false).save('assets/portraits/lomdi-mask.png');
  }
  const sheet = new Bitmap(64, 32);
  sheet.paste(figure(character, 0), 0, 0);
  sheet.paste(figure(character, 1), 32, 0);
  if (id !== 'lomdi' && id !== 'vladimir' && !character.portraitOnly) sheet.save(`assets/sprites/npc-${id}.png`);
}

// ---- The bosses, in frames of 48x48. ----

{
  const at = (character, dx, dy, bob = 0) => {
    const b = new Bitmap(48, 48);
    b.paste(figure(character, bob), 8 + dx, dy);
    return b;
  };
  const save = (name, frames) => {
    const sheet = new Bitmap(48 * frames.length, 48);
    frames.forEach((frame, index) => sheet.paste(frame, index * 48, 0));
    sheet.save(`assets/sprites/${name}.png`);
  };
  const gown = '#5d1040';
  const izabela = (bob, extra = []) => {
    const b = new Bitmap(48, 48);
    // She floats on a pile of applications.
    rects(b, [['#b5adc0', 9, 40, 30, 8], ['#fff8e6', 7, 42, 34, 2, 11, 39, 26, 2, 8, 46, 32, 2], [gown, 13, 27 + bob, 22, 13], ['#ffc933', 13, 37 + bob, 22, 2], ['#8c1d3a', 16, 27 + bob, 3, 10, 29, 27 + bob, 3, 10], ...extra]);
    const body = b.shade().outline(OUTLINE);
    body.paste(figure(CHARACTERS.izabela, 0), 8, 6 + bob);
    return body;
  };
  const arm = (x, y, w, h) => ['#e3cfd6', x, y, w, h];
  save('boss-izabela', [
    izabela(0),
    izabela(1),
    izabela(0, [arm(33, 8, 4, 20), ['#e0a83a', 31, 2, 12, 9], ['#fff8e6', 33, 4, 8, 2]]),
    izabela(1, [arm(33, 16, 10, 4), ['#e0a83a', 40, 13, 7, 8]]),
    izabela(0, [arm(2, 10, 4, 14), arm(42, 10, 4, 14), arm(4, 22, 10, 4), arm(34, 22, 10, 4), ['#c2173f', 2, 7, 4, 3, 42, 7, 4, 3]]),
    izabela(3, [['#ff8fd0', 13, 29, 22, 8]]),
  ]);
  const cape = [['#2a1420', 11, 28, 26, 18], ['#8c1d3a', 13, 30, 2, 16, 33, 30, 2, 16]];
  const vladimir = (bob, { extra = [], dx = 0, low = 0 } = {}) => {
    const b = new Bitmap(48, 48);
    rects(b, [...shift(cape, low), ...extra]);
    const body = b.shade().outline(OUTLINE);
    body.paste(figure(CHARACTERS.vladimir, bob), 8 + dx, 16 + low);
    body.rect('#ff1a2e', 23 + dx, 25 + bob + low, 1, 2);
    body.rect('#ff1a2e', 27 + dx, 25 + bob + low, 1, 2);
    return body;
  };
  const bigBat = (wing) => {
    const b = new Bitmap(48, 48);
    rects(b, [['#3a0f35', 0, wing, 14, 6, 34, wing, 14, 6, 10, 28, 10, 8, 28, 28, 10, 8, 17, 21, 4, 6, 27, 21, 4, 6], ['#8c1d3a', 17, 25, 14, 14], ['#ff1a2e', 20, 28, 3, 3, 26, 28, 3, 3], ['#ffffff', 20, 35, 1, 3, 27, 35, 1, 3]]);
    return b.shade().outline(OUTLINE);
  };
  save('boss-vladimir', [
    vladimir(0),
    vladimir(1),
    vladimir(0, { dx: 3, extra: [['#2a1420', 2, 30, 12, 10]] }),
    vladimir(1, { dx: 3, extra: [['#2a1420', 4, 32, 10, 10]] }),
    vladimir(1, { low: 4, extra: [['#c2173f', 6, 34, 4, 8, 38, 34, 4, 8]] }),
    (() => { const b = vladimir(0); rects(b, [['#1b1b22', 26, 22, 12, 8], ['#a9c9e6', 32, 24, 4, 4], ['#fff1a8', 26, 18, 5, 4]]); return b; })(),
    bigBat(20),
    bigBat(27),
    vladimir(2, { low: 2, extra: [['#ff8fd0', 10, 30, 28, 14]] }),
  ]);
}
save('folder', 16, 16, (bitmap) => rects(bitmap, [['#e0a83a', 2, 4, 12, 9, 2, 3, 6, 2], ['#fff8e6', 4, 6, 8, 2], ['#c2173f', 10, 9, 3, 3]]));
const markFrame = (dy) => [['#ffb31a', 6, 2 + dy, 4, 7, 6, 11 + dy, 4, 3], ['#fff1d6', 6, 2 + dy, 1, 6]];
saveSheet('mark', 16, 16, [markFrame(0), markFrame(1)]);

// ---- Backgrounds: each repeats sideways. ----

const sky = new Bitmap(64, 270);
['#ff8fa8', '#ff9d8a', '#ffad70', '#ffc676'].forEach((color, band, bands) => {
  const top = band * 60;
  sky.rect(color, 0, top, 64, 270 - top);
  // A dithered edge softens the step between two bands.
  if (band > 0) {
    for (let x = 0; x < 64; x += 2) {
      sky.rect(bands[band - 1], x, top, 1, 1);
      sky.rect(color, x + 1, top - 1, 1, 1);
      if (x % 4 === 0) sky.rect(bands[band - 1], x + 1, top + 2, 1, 1);
    }
  }
});
sky.save('assets/backgrounds/sky.png');

/** An onion dome standing on (x, bottom), with a finial. */
const dome = (bitmap, color, x, bottom, radius) => {
  const height = Math.round(radius * 2.1);
  for (let dy = 0; dy < height; dy++) {
    const t = dy / height;
    const half = t > 0.35 ? radius * Math.sin(Math.min(1, (1 - t) / 0.65) ** 0.8 * (Math.PI / 2)) : radius * (0.82 + 0.18 * Math.sin((t / 0.35) * (Math.PI / 2)));
    bitmap.rect(color, Math.round(x - half), bottom - dy, Math.round(half) * 2 + 1, 1);
  }
  bitmap.rect(color, x, bottom - height - 5, 1, 7);
  bitmap.rect(color, x - 1, bottom - height - 2, 3, 2);
};
/** A pointed arch opening. */
const arch = (bitmap, color, x, top, width, bottom) => {
  for (let y = top; y < bottom; y++) {
    const half = Math.min(width / 2, 1 + Math.sqrt((y - top) / width) * (width / 1.5));
    bitmap.rect(color, Math.round(x - half), y, Math.round(half * 2), 1);
  }
};

/** Lifts a layer above the ground that hides its bottom. */
const raise = (bitmap, by, color) => {
  const out = new Bitmap(bitmap.width, bitmap.height + by);
  out.rect(color, 0, bitmap.height, bitmap.width, by);
  out.paste(bitmap, 0, 0);
  return out;
};

const palace = new Bitmap(384, 170);
{
  const wall = '#f4877f';
  const light = '#fba58a';
  palace.rect(wall, 0, 120, 384, 50);
  for (let x = 0; x < 384; x += 12) palace.rect(wall, x + 2, 115, 8, 5);
  for (const [x, width, top, radius] of [[60, 62, 90, 24], [190, 90, 76, 36], [318, 62, 92, 23]]) {
    palace.rect(wall, x - width / 2, top, width, 170 - top);
    dome(palace, wall, x, top, radius);
    palace.rect(light, x - width / 2, top, width, 2);
    for (const offset of [-width / 2 + 11, 0, width / 2 - 11]) arch(palace, light, x + offset, top + 10, 12, 170);
  }
  for (const x of [18, 110, 258, 366]) {
    palace.rect(wall, x - 4, 64, 9, 106);
    palace.rect(light, x - 6, 78, 13, 2);
    palace.rect(light, x - 6, 102, 13, 2);
    dome(palace, wall, x, 64, 8);
  }
}
raise(palace, 34, '#f4877f').save('assets/backgrounds/palace.png');

const academy = new Bitmap(512, 120);
{
  const wall = '#d5707a';
  const trim = '#e68a80';
  const glass = '#ffd98a';
  // Classical fronts of the academy with tall studio windows.
  for (const [x, width, top] of [[10, 150, 50], [230, 190, 38]]) {
    academy.rect(wall, x, top, width, 120 - top);
    academy.rect(trim, x - 4, top, width + 8, 4);
    for (let row = 0; row < 18; row++) academy.rect(wall, x + width / 2 - 2 * row - 2, top - 18 + row, 4 * row + 4, 1);
    for (let column = x + 10; column + 14 <= x + width - 6; column += 28) {
      arch(academy, glass, column + 8, top + 14, 14, top + 46);
      academy.rect(wall, column + 8, top + 14, 1, 32);
      academy.rect(wall, column + 1, top + 30, 14, 1);
      academy.rect(trim, column - 1, top + 46, 18, 2);
    }
  }
  // A palm, a chimney and a string of festive flags between the houses.
  for (const x of [196, 462]) {
    academy.rect('#8f3a55', x, 62, 4, 58);
    for (const [dx, dy, w] of [[-16, 62, 16], [4, 62, 16], [-20, 66, 10], [14, 66, 10], [-10, 56, 12], [2, 56, 12]]) academy.rect('#1c8f86', x + dx, dy, w, 4);
    academy.rect('#5fd9c7', x - 8, 56, 20, 1);
  }
  for (let x = 164, i = 0; x < 228; x += 8, i++) {
    const sag = Math.round(Math.sin(((x - 164) / 64) * Math.PI) * 8);
    academy.rect('#8f3a55', x, 54 + sag, 8, 1);
    academy.rect(['#ffb31a', '#e2246f', '#19a39a'][i % 3], x + 2, 55 + sag, 4, 4);
  }
  academy.rect('#bd5f70', 0, 108, 512, 12);
  for (let x = 0; x < 512; x += 16) academy.rect('#bd5f70', x + 4, 102, 8, 6);
}
raise(academy, 70, '#bd5f70').save('assets/backgrounds/academy.png');

const gallery = new Bitmap(256, 270);
{
  gallery.rect('#331a5c', 0, 0, 256, 270);
  for (let y = 0; y < 270; y += 18) {
    for (let x = (y / 18) % 2 ? 8 : 0; x < 256; x += 16) {
      gallery.rect('#3d2270', x + 3, y + 4, 1, 1);
      gallery.rect('#3d2270', x + 2, y + 5, 3, 1);
      gallery.rect('#3d2270', x + 3, y + 6, 1, 1);
    }
  }
  const frame = (x, y, w, h) => {
    gallery.rect('#a8701f', x, y, w, h);
    gallery.rect('#d99a3a', x, y, w, 1);
    gallery.rect('#241046', x + 3, y + 3, w - 6, h - 6);
  };
  frame(16, 108, 56, 46);
  gallery.rect('#7a3b6b', 19, 111, 50, 24);
  gallery.rect('#b8604f', 19, 127, 50, 24);
  dome(gallery, '#542a66', 44, 142, 9);
  gallery.rect('#542a66', 26, 142, 37, 9);
  frame(96, 96, 40, 58);
  gallery.rect('#1f6b74', 99, 99, 34, 52);
  gallery.rect('#8a5a4a', 109, 111, 14, 16);
  gallery.rect('#241420', 107, 107, 18, 6);
  gallery.rect('#9c2a5c', 103, 127, 26, 24);
  frame(160, 116, 70, 38);
  for (const [color, x, y, w, h] of [['#9c2a5c', 168, 122, 14, 14], ['#b8872c', 186, 130, 20, 8], ['#1f6b74', 204, 124, 16, 20], ['#6b3aa0', 176, 138, 10, 8]]) gallery.rect(color, x, y, w, h);
  for (const x of [84, 148, 244]) {
    gallery.rect('#a8701f', x, 118, 3, 10);
    gallery.rect('#ffb31a', x - 1, 112, 5, 5);
    gallery.rect('#fff1b0', x, 113, 3, 2);
  }
}
gallery.save('assets/backgrounds/gallery.png');

// ---- City (Kraków for now): almost without colour. ----

const greySky = new Bitmap(64, 270);
['#9a979d', '#a6a3a8', '#b3b0b4', '#bfbdc0'].forEach((color, band) => greySky.rect(color, 0, band * 60, 64, 270));
greySky.save('assets/backgrounds/city-sky.png');

const towers = new Bitmap(384, 190);
for (const [x, w, top] of [[0, 384, 130], [70, 26, 46], [118, 22, 70], [84, 46, 96], [270, 30, 84]]) towers.rect('#a19ea4', x, top, w, 190 - top);
for (const [x, top, w] of [[83, 20, 34], [129, 48, 26], [285, 62, 36]]) for (let i = 0; i < 26; i++) towers.rect('#a19ea4', Math.round(x - (i / 26) * (w / 2)), top + i, Math.round((i / 26) * w) + 1, 1);
raise(towers, 20, '#a19ea4').save('assets/backgrounds/city-towers.png');

const houses = new Bitmap(512, 150);
[[0, 96, 26, '#86828a'], [96, 80, 44, '#7d7a82'], [176, 112, 14, '#8b878d'], [288, 88, 36, '#807c84'], [376, 136, 22, '#88848b']].forEach(([x, w, top, color]) => {
  houses.rect(color, x, top, w, 150 - top);
  houses.rect('#6d6a71', x, top, w, 4);
  houses.rect('#6d6a71', x, top + 4, 1, 150);
  for (let wy = top + 14; wy < 110; wy += 30) {
    for (let wx = x + 12; wx + 14 < x + w; wx += 24) {
      houses.rect('#a8a5aa', wx - 2, wy - 2, 14, 2);
      houses.rect('#59565e', wx, wy, 10, 16);
      houses.rect('#6d6a71', wx + 4, wy, 1, 16);
    }
  }
});
raise(houses, 64, '#757179').save('assets/backgrounds/city-houses.png');

const corridor = new Bitmap(256, 270);
corridor.rect('#8d8990', 0, 0, 256, 270);
corridor.rect('#7a767d', 0, 170, 256, 100);
corridor.rect('#6a666d', 0, 168, 256, 3);
for (let x = 0; x < 256; x += 64) {
  corridor.rect('#99959c', x + 4, 20, 10, 250);
  corridor.rect('#a5a1a8', x + 2, 20, 14, 5);
  arch(corridor, '#9d99a0', x + 39, 46, 34, 168);
}
corridor.save('assets/backgrounds/city-room.png');

// ---- City in colour: the ending where she rests. ----

const blueSky = new Bitmap(64, 270);
['#7cc4ec', '#94d0f0', '#acdcf4', '#c6e8f6'].forEach((color, band) => blueSky.rect(color, 0, band * 60, 64, 270));
blueSky.save('assets/backgrounds/city-color-sky.png');

const brickTowers = new Bitmap(384, 190);
for (const [x, w, top] of [[0, 384, 130], [70, 26, 46], [118, 22, 70], [84, 46, 96], [270, 30, 84]]) brickTowers.rect('#c26a52', x, top, w, 190 - top);
for (const [x, top, w] of [[83, 20, 34], [129, 48, 26], [285, 62, 36]]) for (let i = 0; i < 26; i++) brickTowers.rect('#3f8a6a', Math.round(x - (i / 26) * (w / 2)), top + i, Math.round((i / 26) * w) + 1, 1);
raise(brickTowers, 20, '#c26a52').save('assets/backgrounds/city-color-towers.png');

const tenements = new Bitmap(512, 150);
[[0, 96, 26, '#e6b768'], [96, 80, 44, '#de8f94'], [176, 112, 14, '#6fb7bd'], [288, 88, 36, '#f2cd88'], [376, 136, 22, '#a8c48a']].forEach(([x, w, top, color]) => {
  tenements.rect(color, x, top, w, 150 - top);
  tenements.rect('#b8453a', x, top, w, 4);
  tenements.rect('#8a5a4a', x, top + 4, 1, 150);
  for (let wy = top + 14; wy < 110; wy += 30) {
    for (let wx = x + 12; wx + 14 < x + w; wx += 24) {
      tenements.rect('#fff1d6', wx - 2, wy - 2, 14, 2);
      tenements.rect('#5d8aa8', wx, wy, 10, 16);
      tenements.rect('#fff1d6', wx + 4, wy, 1, 16);
    }
  }
});
raise(tenements, 64, '#a08a78').save('assets/backgrounds/city-color-houses.png');

const brightCorridor = new Bitmap(256, 270);
brightCorridor.rect('#efe2c8', 0, 0, 256, 270);
brightCorridor.rect('#a86c3c', 0, 170, 256, 100);
brightCorridor.rect('#7a4a28', 0, 168, 256, 3);
for (let x = 0; x < 256; x += 64) {
  brightCorridor.rect('#f8f0de', x + 4, 20, 10, 250);
  brightCorridor.rect('#ffffff', x + 2, 20, 14, 5);
  arch(brightCorridor, '#e6d3b0', x + 39, 46, 34, 168);
}
brightCorridor.save('assets/backgrounds/city-room-color.png');

// ---- The bazaar: as bright as it gets. ----

const brightSky = new Bitmap(64, 270);
['#38c6d9', '#6fdcd8', '#ffd98a', '#ffc45c'].forEach((color, band, bands) => {
  brightSky.rect(color, 0, band * 60, 64, 270);
  if (band > 0) for (let x = 0; x < 64; x += 2) {
    brightSky.rect(bands[band - 1], x, band * 60, 1, 1);
    brightSky.rect(color, x + 1, band * 60 - 1, 1, 1);
  }
});
brightSky.save('assets/backgrounds/bazar-sky.png');

const roofs = new Bitmap(384, 170);
[[0, 70, 92, '#f2a65a'], [70, 54, 74, '#e8795a'], [124, 80, 104, '#f5b95f'], [204, 60, 66, '#e58a8a'], [264, 66, 96, '#efa050'], [330, 54, 82, '#e8795a']].forEach(([x, w, top, color]) => {
  roofs.rect(color, x, top, w, 170 - top);
  for (let i = x; i < x + w; i += 8) roofs.rect(color, i + 1, top - 4, 5, 4);
  for (let wx = x + 10; wx + 12 < x + w; wx += 20) arch(roofs, '#b85a5f', wx + 5, top + 14, 10, top + 34);
  roofs.rect('#ffd98a', x, top, w, 2);
});
dome(roofs, '#e0628a', 97, 74, 18);
dome(roofs, '#2ba8a0', 234, 66, 22);
raise(roofs, 44, '#e8935a').save('assets/backgrounds/bazar-roofs.png');

const stalls = new Bitmap(512, 110);
stalls.rect('#9c4a5a', 0, 60, 512, 50);
for (let x = 0; x < 512; x += 64) arch(stalls, '#7a3450', x + 32, 62, 40, 110);
[['#e2246f', '#fff1d6'], ['#19a39a', '#ffe08a'], ['#ff8a1a', '#fff1d6'], ['#6b3aa0', '#ffc233']].forEach(([color, stripe], i) => {
  const x = i * 128 + 10;
  for (let row = 0; row < 20; row++) stalls.rect(color, x + 10 - Math.round(row / 2), 34 + row, 76 + Math.round(row / 2) * 2, 1);
  for (let s = 0; s < 5; s++) for (let row = 0; row < 20; row++) stalls.rect(stripe, x + 16 + s * 16 - Math.round(((2 - s) * row) / 8), 34 + row, 7, 1);
  for (let s = 0; s < 12; s++) stalls.rect(s % 2 ? color : stripe, x + s * 8, 54, 7, 5);
  stalls.rect('#5d2a2a', x + 4, 56, 3, 54);
  stalls.rect('#5d2a2a', x + 88, 56, 3, 54);
  for (let s = 0; s < 5; s++) disc(stalls, ['#ffc233', '#e2246f', '#7ad04a', '#ff7a3d', '#38c6d9'][(s + i) % 5], x + 16 + s * 16, 88, 6);
  stalls.rect('#7a4420', x, 88, 96, 22);
});
for (let x = 0; x < 512; x += 8) stalls.rect(['#ffb31a', '#e2246f', '#19a39a', '#fff1d6'][(x / 8) % 4], x + 2, 14 + Math.round(Math.abs(Math.sin((x / 128) * Math.PI)) * 12), 4, 5);
raise(stalls, 62, '#7a3450').save('assets/backgrounds/bazar-stalls.png');

const cellar = new Bitmap(256, 270);
cellar.rect('#4a2440', 0, 0, 256, 270);
for (let y = 0; y < 270; y += 16) for (let x = (y / 16) % 2 ? 12 : 0; x < 256; x += 24) cellar.rect('#56304c', x, y, 22, 14);
for (const x of [12, 140]) {
  for (const y of [112, 150, 188]) {
    cellar.rect('#8a5228', x, y, 100, 4);
    for (let i = 0; i < 6; i++) {
      disc(cellar, ['#d9772e', '#19838a', '#c2203c', '#e0a52a'][(i + y) % 4], x + 10 + i * 16, y - 8, 6);
      cellar.rect('#2d1526', x + 7 + i * 16, y - 16, 6, 3);
    }
  }
}
cellar.save('assets/backgrounds/bazar-room.png');

// ---- The ghats: a wide river at sunrise, temples and steps. ----

const dawn = new Bitmap(64, 270);
['#8fb8e0', '#c7c4e0', '#f6c8b8', '#ffdf9e'].forEach((color, band, bands) => {
  dawn.rect(color, 0, band * 50, 64, 270);
  if (band > 0) for (let x = 0; x < 64; x += 2) {
    dawn.rect(bands[band - 1], x, band * 50, 1, 1);
    dawn.rect(color, x + 1, band * 50 - 1, 1, 1);
  }
});
dawn.save('assets/backgrounds/ghaty-sky.png');

const river = new Bitmap(384, 130);
river.rect('#b0a8c8', 0, 20, 384, 14);
for (let x = 0; x < 384; x += 24) river.rect('#a098bc', x, 14 + ((x * 7) % 9), 18, 20);
river.rect('#5fa8b8', 0, 34, 384, 96);
for (let y = 38; y < 130; y += 7) for (let x = (y * 13) % 40; x < 384; x += 40) river.rect(y % 2 ? '#86c8cc' : '#ffdf9e', x, y, 14, 1);
for (const x of [60, 240]) {
  river.rect('#7a4a38', x, 58, 44, 5);
  river.rect('#7a4a38', x - 4, 55, 8, 4);
  river.rect('#7a4a38', x + 40, 55, 8, 4);
  river.rect('#5d342a', x + 20, 34, 2, 24);
}
raise(river, 40, '#5fa8b8').save('assets/backgrounds/ghaty-river.png');

const ghats = new Bitmap(512, 175);
for (let step = 0; step < 6; step++) ghats.rect(step % 2 ? '#c08a72' : '#cc9880', 0, 115 + step * 10, 512, 60);
[[20, 90, 79, '#d9a084'], [150, 60, 93, '#c98c78'], [250, 110, 71, '#dba688'], [400, 80, 87, '#c98c78']].forEach(([x, w, top, color]) => {
  ghats.rect(color, x, top, w, 46);
  ghats.rect('#f0c8a0', x - 3, top, w + 6, 4);
  for (let wx = x + 8; wx + 14 <= x + w; wx += 22) arch(ghats, '#8f5a60', wx + 7, top + 12, 12, top + 46);
});
dome(ghats, '#e0a070', 65, 79, 18);
dome(ghats, '#d08868', 305, 71, 20);
for (const x of [130, 230, 385, 490]) {
  ghats.rect('#7a4a38', x, 85, 2, 60);
  for (let row = 0; row < 8; row++) ghats.rect(row % 2 ? '#e2246f' : '#ff9e12', x - 14 + row, 79 + (7 - row) - 4, 30 - row * 2, 1);
  ghats.rect('#ff9e12', x - 16, 83, 34, 3);
}
raise(ghats, 60, '#b07a68').save('assets/backgrounds/ghaty-steps.png');

const ghatRoom = new Bitmap(256, 270);
ghatRoom.rect('#3a4a5c', 0, 0, 256, 270);
for (let y = 0; y < 270; y += 18) for (let x = (y / 18) % 2 ? 16 : 0; x < 256; x += 32) ghatRoom.rect('#465870', x, y, 30, 16);
for (const x of [40, 168]) {
  arch(ghatRoom, '#26344a', x + 22, 90, 44, 200);
  ghatRoom.rect('#c9772e', x + 14, 190, 16, 6);
  ghatRoom.rect('#ffe08a', x + 20, 182, 4, 8);
}
ghatRoom.rect('#2f6a78', 0, 214, 256, 56);
for (let x = 0; x < 256; x += 32) ghatRoom.rect('#5fa8b8', x + 6, 220 + (x % 3) * 8, 14, 1);
ghatRoom.save('assets/backgrounds/ghaty-room.png');

// ---- Rang Mahal: a deserted film studio with painted sets. ----

const studioSky = new Bitmap(64, 270);
['#2a1a44', '#3a2358', '#54306a', '#6e3f74'].forEach((color, band) => studioSky.rect(color, 0, band * 60, 64, 270));
for (const [x, y] of [[8, 20], [40, 44], [22, 90], [54, 120], [12, 150]]) studioSky.rect('#e8c8f0', x, y, 1, 1);
studioSky.save('assets/backgrounds/rangmahal-sky.png');

const studio = new Bitmap(384, 180);
[[0, 120, 60], [130, 100, 84], [240, 130, 48]].forEach(([x, w, top]) => {
  studio.rect('#452a58', x, top, w, 180 - top);
  for (let i = 0; i < w; i += 1) studio.rect('#452a58', x + i, top - Math.round(Math.sin((i / w) * Math.PI) * 16), 1, 20);
  for (let wx = x + 14; wx + 12 < x + w; wx += 26) studio.rect((wx * 7) % 3 ? '#38204a' : '#8a5a70', wx, top + 18, 12, 16);
});
studio.rect('#d9a03a', 262, 70, 86, 22);
studio.rect('#38204a', 264, 72, 82, 18);
for (let x = 268; x < 344; x += 8) studio.rect((x / 4) % 4 ? '#ffc233' : '#7a5a3a', x, 66, 3, 3);
for (let i = 0; i < 9; i++) studio.rect('#e2246f', 270 + i * 8, 77, 5, 8);
raise(studio, 50, '#452a58').save('assets/backgrounds/rangmahal-halls.png');

const sets = new Bitmap(512, 140);
sets.rect('#3a2048', 0, 90, 512, 50);
// Painted flats held up by struts, and spotlights between them.
[[10, '#8a5a8a', '#e0a0b0'], [186, '#3a7a86', '#8accc8'], [350, '#a8604a', '#f0b070']].forEach(([x, color, light]) => {
  sets.rect('#5d3a2a', x - 4, 30, 4, 80);
  sets.rect('#5d3a2a', x + 120, 30, 4, 80);
  sets.rect(color, x, 24, 120, 86);
  sets.rect(light, x + 6, 30, 108, 30);
  dome(sets, color, x + 34, 62, 14);
  dome(sets, color, x + 86, 62, 18);
  sets.rect(color, x + 6, 60, 108, 46);
  for (let wx = x + 14; wx < x + 104; wx += 22) arch(sets, light, wx + 6, 72, 10, 104);
});
for (const x of [148, 322, 488]) {
  sets.rect('#1f1428', x, 40, 3, 70);
  sets.rect('#1f1428', x - 8, 30, 18, 12);
  sets.rect('#ffe9a8', x - 10, 33, 3, 7);
}
raise(sets, 60, '#2f1a3c').save('assets/backgrounds/rangmahal-sets.png');

const wardrobe = new Bitmap(256, 270);
wardrobe.rect('#4a1f3a', 0, 0, 256, 270);
for (let x = 0; x < 256; x += 16) wardrobe.rect('#54263f', x, 0, 8, 270);
for (const y of [120]) {
  wardrobe.rect('#c9962a', 0, y, 256, 3);
  for (let x = 6, i = 0; x < 250; x += 20, i++) {
    const color = ['#e2246f', '#ffb31a', '#19a39a', '#6b3aa0', '#ff7a3d'][i % 5];
    wardrobe.rect('#c9962a', x + 6, y + 3, 1, 4);
    for (let row = 0; row < 46; row++) wardrobe.rect(color, x + 4 - Math.floor(row / 10), y + 7 + row, 6 + Math.floor(row / 10) * 2, 1);
    wardrobe.rect('#ffe08a', x + 2, y + 48, 11, 1);
  }
}
wardrobe.save('assets/backgrounds/rangmahal-room.png');

// ---- The palace gardens: clipped, symmetrical and without a single flower. ----

const evening = new Bitmap(64, 270);
['#4a5a8a', '#7a7fa8', '#b09ab0', '#d8b8b0'].forEach((color, band, bands) => {
  evening.rect(color, 0, band * 55, 64, 270);
  if (band > 0) for (let x = 0; x < 64; x += 2) {
    evening.rect(bands[band - 1], x, band * 55, 1, 1);
    evening.rect(color, x + 1, band * 55 - 1, 1, 1);
  }
});
evening.save('assets/backgrounds/ogrody-sky.png');

// Half a mogul palace, half an academy.
const court = new Bitmap(512, 190);
{
  const wall = '#8f86a2';
  const trim = '#a89cb4';
  const dark = '#6f6788';
  court.rect(wall, 60, 100, 392, 90);
  court.rect(trim, 56, 98, 400, 4);
  for (let x = 72; x < 450; x += 26) {
    arch(court, dark, x + 7, 112, 14, 146);
    arch(court, dark, x + 7, 152, 14, 190);
  }
  court.rect(wall, 196, 72, 120, 118);
  for (let row = 0; row < 24; row++) court.rect(trim, 256 - row * 3 - 3, 48 + row, row * 6 + 6, 1);
  arch(court, dark, 256, 108, 40, 190);
  dome(court, trim, 100, 98, 22);
  dome(court, trim, 412, 98, 22);
  for (const x of [58, 454]) {
    court.rect(wall, x - 8, 62, 16, 128);
    court.rect(trim, x - 10, 60, 20, 4);
    dome(court, trim, x, 60, 10);
  }
}
raise(court, 34, '#8f86a2').save('assets/backgrounds/ogrody-palace.png');

const hedges = new Bitmap(512, 110);
hedges.rect('#50685f', 0, 62, 512, 48);
for (let x = 0; x < 512; x += 128) {
  for (const [dx, radius] of [[16, 14], [112, 14]]) for (let i = 0; i < 46; i++) hedges.rect('#465c56', x + dx - Math.round((i / 46) * radius), 18 + i, Math.round((i / 46) * radius) * 2 + 1, 1);
  disc(hedges, '#5a7468', x + 64, 40, 13);
  hedges.rect('#5d4f4a', x + 62, 50, 4, 14);
  hedges.rect('#465c56', x + 34, 52, 60, 14);
  hedges.rect('#647f70', x + 34, 52, 60, 2);
}
for (let x = 0; x < 512; x += 32) {
  hedges.rect('#5a7468', x, 70, 28, 14);
  hedges.rect('#3f544e', x, 84, 28, 3);
  hedges.rect('#8a9a98', x, 92, 32, 5);
}
raise(hedges, 60, '#465c56').save('assets/backgrounds/ogrody-hedges.png');

const archive = new Bitmap(256, 270);
archive.rect('#2f3346', 0, 0, 256, 270);
for (const x of [8, 136]) {
  archive.rect('#4a3a3a', x, 60, 112, 180);
  for (let y = 66; y < 230; y += 28) {
    archive.rect('#262a3a', x + 4, y, 104, 24);
    for (let i = 0; i < 20; i++) {
      const height = 12 + ((i * 7 + y) % 9);
      archive.rect(['#8f8aa0', '#6f6788', '#b5adc0', '#7a4a5a'][(i + y) % 4], x + 6 + i * 5, y + 24 - height, 4, height);
    }
  }
}
archive.save('assets/backgrounds/ogrody-room.png');

// ---- The throne room: half a palace, half a dean's office. ----

const hall = new Bitmap(256, 270);
hall.rect('#2b1a38', 0, 0, 256, 270);
for (const x of [0, 128]) {
  hall.rect('#3a2448', x + 4, 0, 22, 270);
  hall.rect('#4a3058', x + 8, 0, 4, 270);
  hall.rect('#6b4a2a', x, 60, 30, 5);
  arch(hall, '#4a3568', x + 78, 96, 64, 206);
  arch(hall, '#6a4f8a', x + 78, 104, 50, 206);
  for (let y = 120; y < 206; y += 18) hall.rect('#4a3568', x + 53, y, 50, 2);
  hall.rect('#4a3568', x + 77, 108, 2, 98);
  hall.rect('#7a1730', x + 44, 40, 12, 120);
  hall.rect('#7a1730', x + 100, 40, 12, 120);
  hall.rect('#c08a2a', x + 44, 158, 12, 3);
  hall.rect('#c08a2a', x + 100, 158, 12, 3);
}
hall.save('assets/backgrounds/tron-hall.png');

const cabinets = new Bitmap(256, 90);
for (const x of [0, 64, 128, 192]) {
  const height = 40 + ((x * 7) % 26);
  cabinets.rect('#3d2c46', x + 4, 90 - height, 52, height);
  for (let y = 90 - height + 5; y < 84; y += 14) {
    cabinets.rect('#4f3a58', x + 8, y, 20, 11);
    cabinets.rect('#4f3a58', x + 32, y, 20, 11);
    cabinets.rect('#8a6a3a', x + 16, y + 4, 4, 2);
    cabinets.rect('#8a6a3a', x + 40, y + 4, 4, 2);
  }
  for (let i = 0; i < 5; i++) cabinets.rect(i % 2 ? '#8f86a0' : '#a69db5', x + 10 + (i % 3), 90 - height - 3 - i * 3, 26, 3);
}
raise(cabinets, 60, '#3d2c46').save('assets/backgrounds/tron-cabinets.png');

// ---- Interior: any room of a building, e.g. a gallery, an office or a restaurant. ----

const interiorWall = new Bitmap(256, 270);
interiorWall.rect('#4f3f52', 0, 0, 256, 270);
// The cornice under the ceiling and the wainscot along the floor.
interiorWall.rect('#6a5670', 0, 14, 256, 6);
interiorWall.rect('#3e3142', 0, 20, 256, 2);
interiorWall.rect('#3e3142', 0, 196, 256, 74);
interiorWall.rect('#6a5670', 0, 194, 256, 3);
for (let x = 0; x < 256; x += 32) interiorWall.rect('#4a3b4e', x + 4, 206, 24, 54);
for (const x of [0, 128]) {
  // A tall window, then a picture in a gold frame.
  interiorWall.rect('#2e2433', x + 14, 48, 40, 120);
  interiorWall.rect('#6f6a9a', x + 18, 52, 32, 112);
  interiorWall.rect('#8a86b4', x + 18, 52, 32, 8);
  interiorWall.rect('#2e2433', x + 33, 52, 2, 112);
  for (let y = 88; y < 164; y += 36) interiorWall.rect('#2e2433', x + 18, y, 32, 2);
  interiorWall.rect('#5c4a5f', x + 10, 168, 48, 4);
  interiorWall.rect('#8a6a32', x + 78, 74, 36, 44);
  interiorWall.rect(x === 0 ? '#3a3a5a' : '#5a4a3a', x + 82, 78, 28, 36);
  interiorWall.rect(x === 0 ? '#5a6a8a' : '#8a6a4a', x + 86, 94, 20, 14);
  interiorWall.rect('#8a6a32', x + 70, 134, 20, 26);
  interiorWall.rect('#5a3a4a', x + 73, 137, 14, 20);
  interiorWall.rect('#8a6a32', x + 98, 140, 16, 16);
  interiorWall.rect('#3a4a4a', x + 101, 143, 10, 10);
}
interiorWall.save('assets/backgrounds/interior-wall.png');

const interiorFront = new Bitmap(256, 230);
for (const x of [0, 128]) {
  // A pilaster up to the ceiling, a bench and a plant in a pot.
  interiorFront.rect('#5c4a5f', x + 2, 0, 18, 230);
  interiorFront.rect('#6a5670', x, 0, 22, 4);
  interiorFront.rect('#6a5670', x, 196, 22, 6);
  interiorFront.rect('#4a3b4e', x + 8, 0, 4, 196);
  interiorFront.rect('#5a3c2c', x + 44, 200, 52, 6);
  interiorFront.rect('#4a3024', x + 48, 206, 4, 24);
  interiorFront.rect('#4a3024', x + 88, 206, 4, 24);
  interiorFront.rect('#7a4a3a', x + 108, 210, 14, 20);
  interiorFront.rect('#3f6a4a', x + 104, 188, 22, 22);
  interiorFront.rect('#4f7a56', x + 110, 180, 10, 12);
}
raise(interiorFront, 40, '#3e3142').save('assets/backgrounds/interior-front.png');

const storeroom = new Bitmap(256, 270);
storeroom.rect('#3a3040', 0, 0, 256, 270);
for (const x of [0, 128]) {
  for (let y = 60; y < 200; y += 46) {
    storeroom.rect('#5a3c2c', x + 8, y, 112, 4);
    for (let i = 0; i < 4; i++) {
      const height = 14 + ((i * 11 + y) % 16);
      storeroom.rect(['#7a6a5a', '#6a5670', '#8a6a32', '#5a6a7a'][(i + y) % 4], x + 14 + i * 26, y - height, 20, height);
    }
  }
  storeroom.rect('#4a3024', x + 8, 56, 4, 150);
  storeroom.rect('#4a3024', x + 116, 56, 4, 150);
  // Pictures leaning against the wall.
  storeroom.rect('#8a6a32', x + 30, 226, 30, 40);
  storeroom.rect('#3a3a5a', x + 34, 230, 22, 32);
  storeroom.rect('#8a6a32', x + 70, 236, 24, 30);
  storeroom.rect('#5a3a4a', x + 73, 239, 18, 24);
}
storeroom.save('assets/backgrounds/interior-room.png');

// ---- Village: the country in spring, e.g. Lipnica by day or a French village by night. ----

const springSky = new Bitmap(64, 270);
['#8fc4e8', '#a8d2ec', '#c4e0ee', '#e6ecd8'].forEach((color, band, bands) => {
  const top = band * 60;
  springSky.rect(color, 0, top, 64, 270 - top);
  if (band > 0) for (let x = 0; x < 64; x += 2) {
    springSky.rect(bands[band - 1], x, top, 1, 1);
    springSky.rect(color, x + 1, top - 1, 1, 1);
  }
});
springSky.save('assets/backgrounds/village-sky.png');

const hills = new Bitmap(512, 170);
{
  // Two rows of rolling hills with fields, and on the far one a wooden church with a shingled tower.
  const ridge = (color, base, height, phase, stripe) => {
    for (let x = 0; x < 512; x++) {
      const top = Math.round(base - height * (0.5 + 0.5 * Math.sin(((x + phase) / 512) * Math.PI * 4)));
      hills.rect(color, x, top, 1, 170 - top);
      for (let y = top + 6; y < 170; y += 9) if ((x + y) % 64 < 40) hills.rect(stripe, x, y, 1, 2);
    }
  };
  ridge('#a9cc92', 96, 26, 0, '#b9d6a0');
  const church = 300;
  hills.rect('#6a4a3a', church, 52, 44, 30);
  for (let row = 0; row < 14; row++) hills.rect('#4a3a34', church - 4 + row, 52 - row, 52 - row * 2, 1);
  hills.rect('#6a4a3a', church + 30, 20, 14, 34);
  for (let row = 0; row < 18; row++) hills.rect('#4a3a34', church + 37 - Math.round(row / 2.4), 2 + row, Math.round(row / 1.2) + 1, 1);
  hills.rect('#d8c070', church + 36, 0, 2, 4);
  hills.rect('#3a2a24', church + 34, 30, 6, 8);
  hills.rect('#3a2a24', church + 8, 62, 8, 14);
  hills.rect('#3a2a24', church + 22, 62, 6, 8);
  ridge('#93bf7e', 128, 20, 180, '#a2c98a');
  for (const [x, y, radius] of [[40, 104, 9], [64, 110, 7], [180, 118, 8], [420, 100, 9], [446, 108, 6]]) {
    disc(hills, '#6f9e5e', x, y, radius);
    hills.rect('#5a4434', x - 1, y + radius - 2, 3, 6);
  }
}
raise(hills, 34, '#93bf7e').save('assets/backgrounds/village-hills.png');

const cottages = new Bitmap(512, 150);
{
  for (const [x, w, top, wall, roof] of [[12, 76, 70, '#efe6d2', '#a5523a'], [150, 92, 58, '#c9a77a', '#5e4a44'], [300, 70, 74, '#e8dcc2', '#a5523a'], [410, 84, 64, '#efe6d2', '#7a4a38']]) {
    // A cottage: a steep roof, small windows with shutters, a door.
    cottages.rect(wall, x, top, w, 150 - top);
    const roofHeight = 40;
    for (let row = 0; row < roofHeight; row++) {
      // A gable with eaves, a darker line under every row of tiles.
      const half = Math.round((w / 2 + 6) * (1 - row / roofHeight)) + 1;
      cottages.rect(row % 5 === 0 ? '#5a3a2e' : roof, x + w / 2 - half, top - 1 - row, half * 2, 1);
    }
    for (const wx of [x + 10, x + w - 24]) {
      cottages.rect('#4a6a8a', wx, top + 16, 14, 14);
      cottages.rect(wall === '#c9a77a' ? '#efe6d2' : '#6a4a3a', wx + 6, top + 16, 2, 14);
      cottages.rect('#4f7a56', wx - 4, top + 16, 4, 14);
      cottages.rect('#4f7a56', wx + 14, top + 16, 4, 14);
    }
    cottages.rect('#6a4a3a', x + w / 2 - 7, 112, 14, 38);
  }
  for (const [x, radius] of [[120, 22], [272, 18], [392, 20]]) {
    // Lindens between the houses.
    cottages.rect('#5a4434', x - 2, 70, 5, 80);
    disc(cottages, '#5f9450', x, 58, radius);
    disc(cottages, '#73a85e', x - 5, 52, Math.round(radius * 0.6));
  }
  // A picket fence and grass with crocuses.
  cottages.rect('#7fb066', 0, 130, 512, 20);
  cottages.rect('#c8b48c', 0, 120, 512, 2);
  for (let x = 0; x < 512; x += 6) cottages.rect('#d8c7a6', x, 112, 3, 18);
  for (let x = 3; x < 512; x += 11) cottages.rect(['#a070d0', '#f0eef4', '#ffd447'][x % 3], x, 136 + (x % 7), 2, 2);
}
raise(cottages, 60, '#7fb066').save('assets/backgrounds/village-houses.png');

const barn = new Bitmap(256, 270);
barn.rect('#7a5a3e', 0, 0, 256, 270);
for (let x = 0; x < 256; x += 12) barn.rect('#6a4c34', x, 0, 2, 270);
for (const y of [40, 150]) {
  barn.rect('#5a3e2a', 0, y, 256, 10);
  barn.rect('#86644a', 0, y, 256, 2);
}
for (const x of [0, 128]) {
  // A small window, a lantern on a beam and hay bales.
  barn.rect('#3a2a20', x + 20, 70, 30, 26);
  barn.rect('#8fb4cc', x + 23, 73, 24, 20);
  barn.rect('#3a2a20', x + 34, 73, 2, 20);
  barn.rect('#3a3a3a', x + 84, 50, 2, 14);
  barn.rect('#ffc96a', x + 81, 64, 8, 10);
  barn.rect('#5a3e2a', x + 80, 62, 10, 2);
  for (const [dx, dy] of [[10, 230], [46, 230], [28, 206]]) {
    barn.rect('#d8b860', x + dx, dy, 34, 24);
    barn.rect('#b8983e', x + dx, dy + 8, 34, 2);
    barn.rect('#b8983e', x + dx, dy + 16, 34, 2);
  }
}
barn.save('assets/backgrounds/village-room.png');

// ---- Textures for painting terrain and backdrops: sixteen tiles each, like the terrain. ----

function texture(id, draw) {
  const sheet = new Bitmap(16 * 16, 16);
  for (let mask = 0; mask < 16; mask++) {
    const tile = new Bitmap(16, 16);
    draw(tile, { top: mask & 1, right: mask & 2, bottom: mask & 4, left: mask & 8 });
    sheet.paste(tile, mask * 16, 0);
  }
  sheet.save(`assets/sprites/texture-${id}.png`);
}
const edges = (tile, { top, right, bottom, left }, light, dark) => {
  if (left) tile.rect(dark, 0, 0, 1, 16);
  if (right) tile.rect(dark, 15, 0, 1, 16);
  if (bottom) tile.rect(dark, 0, 15, 16, 1);
  if (top) {
    tile.rect(light, 0, 0, 16, 2);
    tile.rect(dark, 0, 2, 16, 1);
  }
};
const bricks = (base, joint, light, dark) => (tile, mask) => {
  tile.rect(base, 0, 0, 16, 16);
  for (let y = 3; y < 16; y += 4) tile.rect(joint, 0, y, 16, 1);
  for (let y = 0; y < 16; y += 8) {
    tile.rect(joint, 7, y, 1, 3);
    tile.rect(joint, 3, y + 4, 1, 3);
    tile.rect(joint, 11, y + 4, 1, 3);
  }
  tile.rect(light, 8, 1, 4, 1);
  tile.rect(dark, 4, 9, 3, 1);
  edges(tile, mask, light, dark);
};
const plaster = (base, light, dark) => (tile, mask) => {
  tile.rect(base, 0, 0, 16, 16);
  for (const [x, y, w] of [[3, 4, 2], [11, 9, 3], [6, 13, 1]]) tile.rect(dark, x, y, w, 1);
  for (const [x, y, w] of [[9, 3, 2], [2, 10, 2]]) tile.rect(light, x, y, w, 1);
  edges(tile, mask, light, dark);
};
const blocks = (base, light, dark) => (tile, mask) => {
  tile.rect(base, 0, 0, 16, 16);
  for (const y of [0, 8]) tile.rect(light, 0, y, 16, 1);
  for (const y of [7, 15]) tile.rect(dark, 0, y, 16, 1);
  tile.rect(dark, 15, 0, 1, 8);
  tile.rect(dark, 7, 8, 1, 8);
  edges(tile, mask, light, dark);
};
const roof = (base, light, dark) => (tile, mask) => {
  tile.rect(base, 0, 0, 16, 16);
  for (let y = 0; y < 16; y += 4) {
    tile.rect(dark, 0, y + 3, 16, 1);
    for (let x = (y / 4) % 2 ? 0 : 4; x < 16; x += 8) {
      tile.rect(dark, x, y, 1, 3);
      tile.rect(light, x + 1, y, 2, 1);
    }
  }
  if (mask.bottom) {
    tile.rect(dark, 0, 13, 16, 3);
    for (let x = 1; x < 16; x += 4) tile.rect(light, x, 13, 2, 2);
  }
  edges(tile, { ...mask, bottom: 0 }, light, dark);
};
const planks = (base, light, dark) => (tile, mask) => {
  tile.rect(base, 0, 0, 16, 16);
  for (const x of [3, 7, 11, 15]) tile.rect(dark, x, 0, 1, 16);
  for (const x of [0, 8]) tile.rect(light, x, 0, 1, 16);
  tile.rect(dark, 5, 6, 1, 2);
  tile.rect(dark, 13, 11, 1, 2);
  edges(tile, mask, light, dark);
};
const stripes = (one, two, dark) => (tile, mask) => {
  tile.rect(one, 0, 0, 16, 16);
  tile.rect(two, 4, 0, 4, 16);
  tile.rect(two, 12, 0, 4, 16);
  if (mask.top) tile.rect(dark, 0, 0, 16, 1);
  if (mask.bottom) {
    tile.rect(dark, 0, 15, 16, 1);
    for (const x of [1, 5, 9, 13]) tile.rect(dark, x, 13, 2, 3);
  }
};
const pane = (glass, shine, frame, dark) => (tile, { top, right, bottom, left }) => {
  tile.rect(glass, 0, 0, 16, 16);
  tile.rect(shine, 4, 5, 2, 4);
  tile.rect(shine, 6, 4, 1, 3);
  // Bars where panes meet.
  tile.rect(frame, 0, 0, 1, 16);
  tile.rect(frame, 0, 0, 16, 1);
  if (left) tile.rect(dark, 0, 0, 1, 16), tile.rect(frame, 1, 0, 2, 16);
  if (right) tile.rect(frame, 13, 0, 2, 16), tile.rect(dark, 15, 0, 1, 16);
  if (top) tile.rect(frame, 0, 1, 16, 2), tile.rect(dark, 0, 0, 16, 1);
  if (bottom) tile.rect(frame, 0, 12, 16, 3), tile.rect(dark, 0, 15, 16, 1);
};
const gate = (base, light, dark) => (tile, { top, right, bottom, left }) => {
  planks(base, light, dark)(tile, {});
  if (top) tile.rect(dark, 0, 0, 16, 2), tile.rect(light, 2, 3, 12, 1);
  if (left) tile.rect(dark, 0, 0, 2, 16);
  if (right) tile.rect(dark, 14, 0, 2, 16), tile.rect('#ffc233', 11, 7, 2, 2);
  if (bottom) tile.rect(dark, 0, 14, 16, 2);
};
const opening = (dark, frame) => (tile, { top, right, left }) => {
  tile.rect(dark, 0, 0, 16, 16);
  if (top) tile.rect(frame, 0, 0, 16, 2);
  if (left) tile.rect(frame, 0, 0, 2, 16);
  if (right) tile.rect(frame, 14, 0, 2, 16);
  if (top && left) tile.rect(frame, 2, 2, 3, 2), tile.rect(frame, 2, 4, 1, 2);
  if (top && right) tile.rect(frame, 11, 2, 3, 2), tile.rect(frame, 13, 4, 1, 2);
};
texture('wall-brick', bricks('#b0604a', '#8a4436', '#c67a60', '#7a3a30'));
texture('wall-plaster-yellow', plaster('#e6b768', '#f2cd88', '#c99548'));
texture('wall-plaster-pink', plaster('#de8f94', '#eeadae', '#bd6c78'));
texture('wall-plaster-blue', plaster('#6fb7bd', '#93d2d4', '#4c929c'));
texture('wall-sandstone', blocks('#d8a66c', '#ecc592', '#b07c48'));
texture('wall-marble', blocks('#e4dce0', '#f6f0f2', '#bfb2bc'));
texture('wall-grey', plaster('#89858c', '#9b979e', '#6f6b72'));
texture('wall-grey-brick', bricks('#7d7980', '#646068', '#928e95', '#57535a'));
texture('wall-grey-color', plaster('#e8c48a', '#f6dca8', '#c99a5c'));
texture('wall-grey-brick-color', bricks('#b0604a', '#8a4436', '#c67a60', '#7a3a30'));
texture('wall-cellar', blocks('#5f3a56', '#75506b', '#452840'));
texture('planks', planks('#a8703c', '#c48c54', '#7a4c26'));
texture('roof-red', roof('#b8453a', '#d8685a', '#8a2e2c'));
texture('roof-teal', roof('#2b9a94', '#5fc4b8', '#1a706e'));
texture('roof-grey', roof('#68656c', '#827f86', '#4d4a51'));
texture('roof-grey-color', roof('#b8453a', '#d8685a', '#8a2e2c'));
// Wooden shingles of an old church, dark with weather: small overlapping boards with rounded ends, rows staggered.
texture('shingles', (tile, mask) => {
  const base = '#7a5a40', light = '#9a7656', dark = '#4e3624';
  tile.rect(base, 0, 0, 16, 16);
  for (let y = 0; y < 16; y += 4) {
    const shift = (y / 4) % 2 ? 2 : 0;
    tile.rect(dark, 0, y + 3, 16, 1);
    for (let x = shift; x < 16 + shift; x += 4) {
      tile.rect(dark, x % 16, y, 1, 3);
      tile.rect(light, (x + 1) % 16, y, 2, 1);
      tile.rect(base, (x + 3) % 16, y + 3, 1, 1);
    }
  }
  edges(tile, mask, light, dark);
});
texture('cloth-red', stripes('#e2246f', '#fff1d6', '#9c1650'));
texture('cloth-teal', stripes('#19a39a', '#ffe08a', '#0f6f6c'));
texture('cloth-purple', stripes('#6b3aa0', '#ffc233', '#452468'));
texture('window', pane('#7fb4c8', '#c8e6ee', '#f0e2c8', '#5d4a44'));
texture('window-lit', pane('#ffd469', '#fff1b0', '#8a5228', '#5a3018'));
texture('window-grey', pane('#59565e', '#75727a', '#a8a5aa', '#45424a'));
texture('window-grey-color', pane('#7fb4c8', '#c8e6ee', '#f0e2c8', '#5d4a44'));
// A stained-glass window of a village chapel, lit from inside: diamonds of yellow and red glass in lead, a stone frame.
texture('window-stained', (tile, { top, right, bottom, left }) => {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const lead = Math.abs(y - x) < 1 || Math.abs(y + x - 15) < 1;
      const vertical = (y < x && y < 15 - x) || (y > x && y > 15 - x);
      tile.rect(lead ? '#2a2030' : vertical ? '#ffc233' : '#c2203c', x, y, 1, 1);
    }
  }
  tile.rect('#fff1a0', 7, 2, 2, 2);
  tile.rect('#e2246f', 2, 7, 2, 2);
  if (left) tile.rect('#a8a5b8', 0, 0, 2, 16);
  if (right) tile.rect('#a8a5b8', 14, 0, 2, 16);
  if (top) tile.rect('#a8a5b8', 0, 0, 16, 2);
  if (bottom) tile.rect('#a8a5b8', 0, 14, 16, 2);
});
texture('door', gate('#8a5228', '#a86c3c', '#4d2a14'));
texture('door-grey', gate('#68656b', '#7f7c82', '#45424a'));
texture('door-grey-color', gate('#8a5228', '#a86c3c', '#4d2a14'));
texture('hedge', (tile, { top, right, bottom, left }) => {
  tile.rect('#47704f', 0, 0, 16, 16);
  for (const [x, y] of [[1, 2], [6, 1], [11, 3], [3, 6], [9, 7], [14, 8], [0, 10], [5, 11], [12, 12], [8, 14], [2, 14]]) {
    tile.rect('#5f8c60', x, y, 2, 1);
    tile.rect('#365a42', x, y + 1, 2, 1);
  }
  if (top) tile.rect('#7aa874', 0, 1, 16, 2);
  if (top) tile.rect('#2b1326', 0, 0, 16, 1);
  if (bottom) tile.rect('#2b1326', 0, 15, 16, 1);
  if (right) tile.rect('#2b1326', 15, 0, 1, 16);
  if (left) tile.rect('#2b1326', 0, 0, 1, 16);
});
texture('water', (tile, { top }) => {
  tile.rect('#3f8ea0', 0, 0, 16, 16);
  for (const [x, y, w] of [[1, 4, 6], [10, 7, 5], [4, 11, 7], [12, 14, 4], [0, 14, 2]]) tile.rect('#63b0ba', x, y, w, 1);
  if (top) {
    tile.rect('#bfe6e2', 0, 1, 16, 1);
    tile.rect('#86c8cc', 0, 2, 16, 2);
    for (const x of [2, 10]) tile.rect('#bfe6e2', x, 0, 4, 1);
    for (const x of [0, 6, 14]) tile.rect('#86c8cc', x, 1, 2, 1);
  }
});
texture('opening', opening('#2d1526', '#8a5a68'));

// ---- Decors: they stand on their bottom edge. ----

const decor = (name, width, height, list) => save(`decor-${name}`, width, height, (bitmap) => rects(bitmap, list));
const stallDecor = (color, stripe, goods) => [
  ['#7a4420', 4, 18, 3, 45, 57, 18, 3, 45], ['#9c5a2a', 2, 42, 60, 20], ['#6f3a1c', 2, 50, 60, 2],
  [color, 6, 4, 52, 4, 4, 8, 56, 5, 2, 13, 60, 4], [stripe, 14, 4, 8, 13, 30, 4, 8, 13, 46, 4, 8, 13, 2, 17, 6, 4, 14, 17, 6, 4, 26, 17, 6, 4, 38, 17, 6, 4, 50, 17, 6, 4],
  ...goods.map((good, i) => [good, 6 + i * 11, 36, 9, 6, 8 + i * 11, 33, 5, 3]),
];
decor('stall-red', 64, 64, stallDecor('#e2246f', '#fff1d6', ['#ffc233', '#7ad04a', '#ff7a3d', '#e8e0c8', '#c2203c']));
decor('stall-teal', 64, 64, stallDecor('#19a39a', '#ffe08a', ['#e2246f', '#ffc233', '#6b3aa0', '#ff7a3d', '#38c6d9']));
decor('spices', 48, 24, [['#8a5228', 1, 14, 14, 9, 17, 14, 14, 9, 33, 14, 14, 9], ['#ffc233', 2, 10, 12, 4, 5, 7, 6, 3], ['#c2203c', 18, 10, 12, 4, 21, 7, 6, 3], ['#7aa03a', 34, 10, 12, 4, 37, 7, 6, 3]]);
decor('pots', 32, 24, [['#c9772e', 2, 10, 12, 12, 5, 6, 6, 4], ['#19838a', 17, 13, 12, 9, 20, 10, 6, 3], ['#8f4a1c', 4, 14, 8, 1, 19, 17, 8, 1], ['#ffc233', 4, 5, 8, 1]]);
decor('charpai', 48, 24, [['#7a4420', 2, 8, 3, 15, 43, 8, 3, 15, 2, 14, 44, 3], ['#e2246f', 4, 10, 40, 4], ['#ffc233', 8, 10, 3, 4, 18, 10, 3, 4, 28, 10, 3, 4, 38, 10, 3, 4], ['#fff1d6', 4, 7, 10, 3]]);
decor('lantern', 16, 32, [['#5d2a2a', 7, 0, 2, 8], ['#ffc233', 4, 8, 8, 3, 5, 24, 6, 2], ['#ff7a3d', 3, 11, 10, 13], ['#ffe08a', 6, 14, 4, 7], ['#e2246f', 7, 26, 2, 5]]);
decor('boat', 64, 32, [['#7a4a2e', 4, 18, 56, 9, 8, 26, 48, 5, 0, 13, 8, 7, 56, 13, 8, 7], ['#a8703c', 6, 18, 52, 3], ['#e2246f', 14, 23, 6, 3, 30, 23, 6, 3, 46, 23, 6, 3], ['#5d342a', 30, 2, 3, 17], ['#ff9e12', 20, 2, 22, 5], ['#ffe08a', 22, 2, 18, 1]]);
decor('parasol', 48, 64, [['#7a4a2e', 23, 14, 3, 49], ['#ff9e12', 4, 12, 40, 5, 10, 7, 28, 5, 17, 3, 14, 4], ['#e2246f', 12, 12, 8, 5, 28, 12, 8, 5, 18, 7, 12, 5], ['#fff1d6', 4, 17, 4, 2, 12, 17, 4, 2, 20, 17, 4, 2, 28, 17, 4, 2, 36, 17, 4, 2]]);
decor('marigolds', 32, 16, [['#7a4a2e', 4, 10, 24, 5], ['#ff9e12', 3, 6, 6, 5, 11, 4, 6, 6, 19, 6, 6, 5, 24, 8, 5, 3], ['#ffc233', 5, 7, 2, 2, 13, 5, 2, 2, 21, 7, 2, 2], ['#4d9a3a', 9, 8, 2, 2, 17, 8, 2, 2]]);
decor('chhatri', 64, 64, [['#e0b48c', 8, 26, 6, 36, 50, 26, 6, 36, 29, 28, 5, 34], ['#cc9878', 4, 60, 56, 3, 6, 24, 52, 4], ['#e8c49c', 12, 18, 40, 6, 17, 12, 30, 6, 23, 7, 18, 5, 30, 2, 4, 5], ['#ff9e12', 14, 22, 36, 2]]);
decor('diyas', 32, 16, [['#c9772e', 2, 11, 7, 4, 13, 11, 7, 4, 23, 11, 7, 4], ['#ff7a1a', 4, 6, 3, 5, 15, 6, 3, 5, 25, 6, 3, 5], ['#ffe08a', 5, 8, 1, 3, 16, 8, 1, 3, 26, 8, 1, 3]]);
decor('spotlight', 32, 64, [['#2a2030', 15, 18, 3, 40, 8, 58, 17, 3, 10, 55, 3, 5, 20, 55, 3, 5], ['#3a3042', 7, 4, 18, 14], ['#ffe9a8', 3, 6, 5, 10], ['#57485c', 10, 6, 12, 3]]);
decor('film-camera', 32, 48, [['#2a2030', 15, 24, 3, 20, 8, 30, 3, 17, 22, 30, 3, 17, 10, 26, 4, 5, 19, 26, 4, 5], ['#3a3042', 7, 12, 18, 13], ['#57485c', 9, 2, 9, 9, 19, 4, 8, 8], ['#8fd8ff', 2, 15, 5, 7], ['#e2246f', 20, 15, 2, 2]]);
decor('director-chair', 32, 32, [['#7a4a2e', 6, 18, 3, 13, 23, 18, 3, 13, 8, 24, 16, 2, 6, 4, 2, 16, 24, 4, 2, 16], ['#57525a', 7, 17, 18, 4, 6, 4, 20, 7], ['#c9c4c4', 10, 6, 12, 2]]);
decor('poster', 32, 48, [['#c9962a', 1, 1, 30, 46], ['#e2246f', 3, 3, 26, 42], ['#ffb31a', 5, 5, 22, 18], ['#19838a', 8, 12, 7, 16], ['#6b3aa0', 17, 14, 7, 14], ['#d9ab83', 9, 8, 5, 5, 18, 10, 5, 5], ['#fff1d6', 5, 32, 22, 5, 8, 39, 16, 2]]);
decor('scaffold', 64, 64, [['#8a5a30', 4, 2, 3, 61, 57, 2, 3, 61, 2, 2, 60, 3, 2, 32, 60, 3], ['#6d4424', ...Array.from({ length: 12 }, (_, i) => [8 + i * 4, 6 + i * 2, 4, 2]).flat(), ...Array.from({ length: 12 }, (_, i) => [8 + i * 4, 60 - i * 2, 4, 2]).flat()]]);
decor('clapper', 32, 24, [['#1f1a24', 3, 9, 26, 14], ['#fff1d6', 3, 4, 26, 4, 6, 12, 14, 1, 6, 16, 18, 1], ['#1f1a24', 7, 4, 4, 4, 15, 4, 4, 4, 23, 4, 4, 4]]);
decor('curtain', 32, 64, [['#8f1433', 2, 4, 28, 59], ['#c2203c', 4, 4, 5, 57, 13, 4, 5, 57, 22, 4, 5, 57], ['#ffc233', 0, 0, 32, 5, 2, 59, 28, 2]]);
// A rangoli seen from the side, drawn step by step: empty, a dot, petals of chalk, then colours.
const rangoliSheet = (name, stages) => {
  const sheet = new Bitmap(48 * stages.length, 32);
  stages.forEach((stage, index) => {
    const frame = new Bitmap(48, 32);
    const around = (count, rx, ry, draw) => {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + Math.PI / 2;
        draw(Math.round(24 + Math.cos(angle) * rx), Math.round(20 + Math.sin(angle) * ry), i);
      }
    };
    const colored = stage >= 4;
    if (stage >= 6) ellipse(frame, '#6b3aa0', 24, 20, 22, 10);
    if (stage >= 5) around(16, 20, 9, (x, y, i) => ellipse(frame, i % 2 ? '#19a39a' : '#ffc233', x, y, 2, 1));
    else around(28, 20, 9, (x, y) => frame.rect('#fffaf2', x, y, 2, 1));
    if (stage >= 2) around(8, 11, 5, (x, y, i) => {
      if (stage === 2 && i > 3) return;
      ellipse(frame, colored ? '#8f1433' : '#8f888b', x, y, 5, 3);
      ellipse(frame, colored ? (stage > 4 && i % 2 ? '#e2246f' : '#ff9e12') : '#d8d1d3', x, y, 4, 2);
    });
    if (stage >= 1) ellipse(frame, colored ? '#ffe08a' : '#f3eef0', 24, 20, stage === 1 ? 2 : 4, stage === 1 ? 1 : 2);
    sheet.paste(frame, index * 48, 0);
  });
  sheet.save(`assets/sprites/decor-${name}.png`);
};
rangoliSheet('rangoli', [0, 1, 2, 3, 4, 5, 6]);
rangoliSheet('rangoli-done', [6]);
decor('bechehra-point', 32, 32, [['#4a2b20', 10, 28, 4, 3, 15, 28, 4, 3], ['#2b2632', 7, 2, 14, 14], ['#3a3542', 8, 15, 12, 14, 6, 17, 16, 5, 20, 17, 9, 3], ['#57505f', 13, 16, 2, 12], ['#8d8494', 10, 6, 10, 9, 28, 17, 3, 3], ['#6f6678', 11, 8, 8, 6]]);
save('book', 16, 16, (bitmap) => rects(bitmap, [['#7a1f3a', 2, 5, 12, 9], ['#a8324f', 3, 5, 10, 7], ['#fff1d6', 3, 12, 11, 2], ['#ffd54a', 5, 7, 6, 1, 7, 9, 2, 1], ['#fff8e6', 11, 10, 2, 5], ['#c79bc4', 11, 13, 2, 1]]));
decor('fountain', 64, 48, [['#a8a5b8', 4, 36, 56, 11, 26, 18, 12, 20, 14, 16, 36, 5, 28, 6, 8, 11], ['#c9c6d4', 4, 36, 56, 2, 14, 16, 36, 2], ['#86c8cc', 8, 34, 48, 2, 31, 1, 2, 6, 18, 14, 28, 2, 16, 21, 2, 13, 46, 21, 2, 13]]);
decor('topiary', 32, 48, [['#8a8794', 9, 38, 14, 9, 7, 36, 18, 3], ['#5d4433', 14, 28, 4, 8], ['#47704f', 8, 12, 16, 17, 6, 15, 20, 11, 11, 3, 10, 10], ['#6f9a74', 9, 13, 6, 3, 12, 4, 4, 2]]);
decor('urn', 16, 32, [['#a8a5b8', 4, 12, 8, 12, 2, 10, 12, 3, 6, 24, 4, 3, 3, 27, 10, 4], ['#6f6788', 4, 9, 8, 2]]);
decor('papers', 32, 24, [['#fff8e6', 3, 12, 12, 11, 17, 6, 12, 17, 5, 8, 11, 4], ['#b5adc0', 3, 15, 12, 1, 3, 19, 12, 1, 17, 9, 12, 1, 17, 13, 12, 1, 17, 17, 12, 1], ['#c2173f', 21, 4, 4, 3]]);
decor('statue', 32, 64, [['#8a8794', 6, 50, 20, 13, 4, 47, 24, 4], ['#a8a5b8', 11, 20, 10, 28, 8, 24, 16, 10, 12, 9, 8, 10, 11, 6, 10, 4], ['#c9c6d4', 12, 9, 4, 4, 21, 14, 3, 12]]);
decor('palace-gate', 64, 64, [['#6f6788', 2, 8, 14, 55, 48, 8, 14, 55, 0, 4, 64, 6, 14, 0, 36, 5], ['#2f3346', 16, 12, 32, 51], ['#d9a03a', 18, 14, 2, 49, 24, 14, 2, 49, 30, 12, 4, 51, 38, 14, 2, 49, 44, 14, 2, 49, 16, 30, 32, 2], ['#c2173f', 28, 5, 8, 8]]);
decor('throne', 64, 64, [['#c08a2a', 14, 6, 36, 57], ['#ffc933', 12, 2, 6, 60, 46, 2, 6, 60, 18, 4, 28, 4], ['#8c1d3a', 20, 12, 24, 28, 16, 42, 32, 8], ['#c2173f', 22, 14, 20, 3, 18, 42, 28, 2], ['#e2246f', 30, 5, 4, 4], ['#6b4a1a', 14, 56, 8, 7, 42, 56, 8, 7]]);
decor('paper-tower', 32, 64, [['#fff8e6', 5, 8, 20, 55], ['#b5adc0', 5, 12, 20, 1, 5, 18, 20, 1, 5, 24, 20, 1, 5, 30, 20, 1, 5, 36, 20, 1, 5, 42, 20, 1, 5, 48, 20, 1, 5, 54, 20, 1], ['#e6dccf', 7, 2, 20, 8, 3, 34, 4, 6], ['#c2173f', 19, 1, 5, 4]]);
decor('banner', 32, 64, [['#c08a2a', 2, 2, 28, 4], ['#8c1d3a', 5, 6, 22, 44, 8, 50, 16, 5, 12, 55, 8, 4], ['#ffc933', 13, 18, 6, 14, 9, 22, 14, 6]]);
decor('kiosk', 64, 64, [['#8d6a3a', 4, 20, 56, 43], ['#5a4426', 8, 46, 48, 3], ['#3a2d22', 10, 24, 44, 20], ['#ffb31a', 2, 8, 60, 12], ['#c2203c', 2, 8, 8, 12, 18, 8, 8, 12, 34, 8, 8, 12, 50, 8, 8, 12], ['#fff1d6', 14, 50, 36, 10], ['#d9922e', 16, 53, 32, 4], ['#fff8e6', 18, 53, 4, 2, 28, 53, 5, 2, 40, 53, 4, 2]]);
decor('lamp', 16, 64, [['#4a474d', 7, 10, 2, 53, 4, 60, 8, 3], ['#59565e', 4, 2, 8, 9], ['#c9c6ca', 6, 4, 4, 5]]);
decor('bench', 32, 16, [['#59565e', 3, 6, 3, 9, 26, 6, 3, 9], ['#6d6a71', 1, 6, 30, 3, 1, 1, 30, 2]]);
decor('painting', 32, 32, [['#57545a', 1, 1, 30, 26], ['#a8a5aa', 4, 4, 24, 20], ['#8a878c', 4, 15, 24, 9, 8, 9, 7, 6], ['#c0bdc1', 18, 7, 5, 5]]);
decor('desk', 48, 32, [['#4d4246', 2, 14, 44, 4, 4, 18, 4, 13, 40, 18, 4, 13, 26, 18, 14, 10], ['#cfcccf', 8, 6, 14, 8, 10, 2, 11, 4], ['#b5b2b6', 8, 8, 14, 1, 8, 11, 14, 1], ['#c2203c', 32, 9, 4, 5]]);
save('portal-city-color', 32, 48, (bitmap) => rects(bitmap, [['#6b3a20', 3, 2, 26, 46], ['#a86c3c', 6, 5, 20, 43], ['#8a5228', 9, 9, 6, 14, 17, 9, 6, 14, 9, 27, 6, 16, 17, 27, 6, 16], ['#ffc233', 22, 26, 2, 3]]));
decor('lamp-color', 16, 64, [['#2d3a3a', 7, 10, 2, 53, 4, 60, 8, 3], ['#3d4f4c', 4, 2, 8, 9], ['#ffd469', 6, 4, 4, 5]]);
decor('bench-color', 32, 16, [['#2d3a3a', 3, 6, 3, 9, 26, 6, 3, 9], ['#a86c3c', 1, 6, 30, 3, 1, 1, 30, 2]]);
// Trytytka's Półmaska, cracked in two, lying on the Lipnica bench: same frame as the bench, so it sits on its seat.
decor('half-mask', 32, 16, [['#a8a5aa', 10, 5, 4, 1, 28, 5, 4, 1], ['#3a3442', 14, 3, 6, 3, 13, 4, 1, 1, 22, 4, 6, 2], ['#5c5666', 15, 3, 3, 1, 23, 4, 3, 1], ['#c9c6d4', 16, 4, 2, 2, 25, 5, 2, 1]]);
// Ozdoby of the Krainy: those that hang are held by their top edge, right under a block.
/** A cord from corner to corner, lowest in the middle. */
const sag = (color, width, depth) => [[color, ...Array.from({ length: width / 2 }, (_, i) => [i * 2, Math.round(depth * (1 - ((i * 4) / width - 1) ** 2)), 2, 1]).flat()]];
const ring = (x, y, r) => Array.from({ length: 24 }, (_, i) => [Math.round(x + Math.cos((i / 12) * Math.PI) * r), Math.round(y + Math.sin((i / 12) * Math.PI) * r), 2, 2]).flat();
const hungLantern = (main, light, trim) => [['#5d2a2a', 7, 0, 2, 22], [trim, 4, 21, 8, 3, 5, 38, 6, 2, 7, 40, 2, 6], [main, 3, 24, 10, 14], [light, 6, 27, 4, 8]];
decor('lantern-long', 16, 48, hungLantern('#ff7a3d', '#ffe08a', '#e2246f'));
decor('lantern-pink', 16, 48, hungLantern('#e2246f', '#ffb0d8', '#ffc233'));
decor('lantern-teal', 16, 48, hungLantern('#19a39a', '#c8fff0', '#ffc233'));
decor('lantern-row', 64, 32, [...sag('#5d2a2a', 64, 7), ['#e2246f', 11, 9, 8, 9], ['#ff7a3d', 28, 12, 8, 9], ['#19a39a', 45, 9, 8, 9], ['#ffe08a', 13, 11, 4, 5, 30, 14, 4, 5, 47, 11, 4, 5], ['#ffc233', 12, 8, 6, 1, 12, 18, 6, 1, 29, 11, 6, 1, 29, 21, 6, 1, 46, 8, 6, 1, 46, 18, 6, 1]]);
decor('bunting', 48, 16, [...sag('#7a4420', 48, 3), ...['#e2246f', '#ffc233', '#19a39a', '#ff7a3d', '#6b3aa0'].map((color, i) => [color, 2 + i * 9, 3 + [0, 2, 2, 2, 0][i], 7, 3, 3 + i * 9, 6 + [0, 2, 2, 2, 0][i], 5, 2, 5 + i * 9, 8 + [0, 2, 2, 2, 0][i], 1, 2])]);
decor('toran', 48, 16, [['#4d9a3a', 0, 0, 48, 3], ['#ff9e12', ...[2, 8, 14, 20, 26, 32, 38, 44].flatMap((x, i) => [x - 1, 3, 4, 4 + [6, 3, 1, 3, 3, 1, 3, 6][i]])], ['#ffc233', ...[2, 8, 14, 20, 26, 32, 38, 44].flatMap((x, i) => [x - 1, 5 + [6, 3, 1, 3, 3, 1, 3, 6][i], 4, 3])]]);
decor('ivy', 32, 48, [['#47704f', 2, 0, 28, 5, 4, 5, 3, 24, 11, 5, 3, 36, 18, 5, 3, 18, 25, 5, 3, 29], ['#6f9a74', 2, 8, 3, 3, 6, 15, 3, 3, 2, 23, 3, 3, 9, 11, 3, 3, 13, 20, 3, 3, 9, 30, 3, 3, 13, 38, 3, 3, 16, 9, 3, 3, 20, 17, 3, 3, 23, 12, 3, 3, 27, 21, 3, 3, 23, 30, 3, 3], ['#ff9ecb', 12, 26, 2, 2, 5, 28, 2, 2, 26, 33, 2, 2]]);
decor('hanging-pot', 32, 32, [['#7a4a2e', 15, 0, 2, 4, 9, 4, 2, 12, 21, 4, 2, 12, 10, 3, 12, 2], ['#c9772e', 8, 16, 16, 8, 10, 24, 12, 3], ['#47704f', 7, 11, 18, 5, 5, 15, 3, 9, 24, 15, 3, 12], ['#ff4f8b', 10, 10, 3, 3, 18, 9, 3, 3], ['#ffc233', 14, 11, 3, 3]]);
decor('lamp-hung', 32, 48, [['#4a474d', 15, 0, 2, 24], ['#6d6a71', 11, 24, 10, 4, 7, 28, 18, 4], ['#ffd469', 11, 32, 10, 3], ['#fff1c0', 13, 32, 6, 2]]);
decor('bulb', 16, 32, [['#4a474d', 7, 0, 2, 17], ['#6d6a71', 6, 17, 4, 3], ['#ffd469', 5, 20, 6, 6, 6, 26, 4, 1], ['#fff8e6', 6, 21, 2, 3]]);
decor('chandelier', 48, 48, [['#c08a2a', 23, 0, 2, 20, 6, 26, 36, 3, 19, 18, 10, 12, 21, 30, 6, 5, 6, 20, 2, 7, 40, 20, 2, 7, 13, 21, 2, 6, 33, 21, 2, 6], ['#ffc933', 21, 20, 3, 8], ['#fff8e6', 5, 15, 4, 5, 39, 15, 4, 5, 12, 16, 4, 5, 32, 16, 4, 5], ['#ff9e12', 6, 12, 2, 3, 40, 12, 2, 3, 13, 13, 2, 3, 33, 13, 2, 3], ['#8fe8f0', 10, 30, 2, 4, 36, 30, 2, 4, 23, 36, 2, 4]]);
decor('drape', 48, 32, [['#c08a2a', 0, 0, 48, 3], ['#c2203c', 1, 3, 46, 5, 5, 8, 16, 5, 27, 8, 16, 5, 9, 13, 8, 3, 31, 13, 8, 3, 1, 8, 4, 17, 43, 8, 4, 17, 22, 8, 4, 11], ['#8f1433', 8, 6, 10, 2, 30, 6, 10, 2], ['#ffc233', 1, 25, 4, 2, 43, 25, 4, 2, 22, 19, 4, 2]]);
decor('cables', 48, 24, [...sag('#2a2030', 48, 9), ...sag('#57485c', 48, 4), ['#2a2030', 30, 6, 2, 13], ['#c2203c', 29, 18, 4, 3]]);
decor('birdcage', 16, 48, [['#c08a2a', 7, 0, 2, 20, 4, 20, 8, 2, 2, 22, 2, 16, 12, 22, 2, 16, 6, 22, 1, 16, 9, 22, 1, 16, 2, 38, 12, 3], ['#38c6d9', 6, 31, 4, 4], ['#ffc233', 10, 32, 1, 1]]);
decor('cobweb', 32, 16, [['#d8d0e0', 1, 0, 30, 1, 15, 0, 1, 13, 6, 1, 1, 6, 25, 1, 1, 6, 7, 6, 8, 1, 16, 6, 9, 1, 11, 3, 10, 1]]);
decor('barrel', 24, 24, [['#8a5228', 5, 4, 14, 19, 4, 8, 16, 11], ['#a86c3c', 7, 4, 3, 19, 13, 4, 3, 19], ['#57525a', 4, 8, 16, 2, 4, 17, 16, 2]]);
decor('sacks', 32, 24, [['#c9a878', 2, 11, 14, 12, 4, 9, 10, 2, 17, 13, 13, 10, 19, 11, 9, 2], ['#a88858', 6, 7, 6, 2, 21, 9, 5, 2, 2, 20, 14, 2], ['#e2246f', 6, 15, 5, 4], ['#ffc233', 21, 16, 5, 3]]);
decor('basket', 24, 16, [['#a8703c', 3, 8, 18, 7], ['#7a4420', 3, 11, 18, 1], ['#ff9e12', 4, 4, 5, 4, 14, 4, 5, 4], ['#c2203c', 9, 3, 5, 5], ['#4d9a3a', 6, 3, 2, 1, 11, 2, 2, 1]]);
decor('books', 32, 16, [['#7a1f3a', 3, 11, 16, 4], ['#19838a', 5, 7, 14, 4], ['#ffc233', 4, 4, 13, 3], ['#6b3aa0', 21, 4, 3, 11], ['#c2203c', 24, 3, 3, 12], ['#fff1d6', 17, 12, 2, 2, 17, 8, 2, 2]]);
decor('bookcase', 48, 64, [['#6b4428', 2, 2, 44, 61], ['#2e1c14', 5, 5, 38, 15, 5, 23, 38, 15, 5, 41, 38, 18], ...[8, 26, 45].flatMap((y, row) => ['#c2203c', '#19838a', '#ffc233', '#6b3aa0', '#fff1d6', '#7aa03a', '#e2246f'].map((color, i) => [color, 6 + i * 5 + (i > 3 ? row : 0), y + ((i + row) % 3), 4, 12 - ((i + row) % 3)]))]);
decor('flowerpot', 16, 24, [['#c9772e', 4, 15, 8, 8, 3, 14, 10, 3], ['#4d9a3a', 7, 6, 2, 8, 4, 10, 3, 2, 9, 9, 3, 2], ['#ff4f8b', 5, 2, 6, 5], ['#ffc233', 7, 4, 2, 2]]);
decor('bush', 32, 24, [['#47704f', 3, 10, 26, 13, 7, 6, 18, 5, 12, 3, 9, 4], ['#6f9a74', 6, 11, 5, 3, 14, 5, 5, 2, 20, 12, 5, 3], ['#ff9ecb', 10, 15, 3, 3, 23, 9, 3, 3, 17, 18, 3, 3]]);
decor('fern', 24, 24, [['#8a8794', 7, 17, 10, 6], ['#47704f', 11, 5, 2, 12, 6, 8, 5, 2, 13, 8, 5, 2, 3, 10, 4, 5, 17, 10, 4, 5, 7, 12, 10, 4], ['#6f9a74', 8, 6, 3, 2, 14, 6, 3, 2]]);
decor('cat', 24, 16, [['#e08a3c', 4, 8, 15, 7, 2, 7, 7, 6, 2, 5, 2, 2, 7, 5, 2, 2, 19, 11, 3, 4], ['#c2682a', 11, 8, 2, 4, 15, 8, 2, 4], ['#1b0b1e', 3, 10, 2, 1, 6, 10, 2, 1]]);
decor('pigeons', 32, 16, [['#8f8a96', 4, 7, 9, 6, 3, 4, 4, 5, 19, 8, 9, 5, 25, 5, 4, 5], ['#5f8a80', 4, 7, 3, 2, 25, 8, 3, 2], ['#ff9e12', 1, 6, 2, 1, 29, 7, 2, 1, 7, 13, 1, 2, 10, 13, 1, 2, 22, 13, 1, 2, 25, 13, 1, 2]]);
decor('candles', 24, 24, [['#fff1d6', 4, 13, 4, 10, 10, 8, 4, 15, 16, 15, 4, 8], ['#ff9e12', 5, 9, 2, 4, 11, 4, 2, 4, 17, 11, 2, 4], ['#ffe08a', 5, 11, 1, 2, 11, 6, 1, 2, 17, 13, 1, 2], ['#c08a2a', 2, 21, 20, 2]]);
decor('vase', 24, 32, [['#2a66b8', 6, 15, 12, 13, 8, 28, 8, 3, 9, 11, 6, 4], ['#fff1d6', 6, 19, 12, 2, 8, 23, 2, 2, 14, 23, 2, 2], ['#4d9a3a', 11, 4, 1, 7, 7, 5, 1, 6, 16, 5, 1, 6], ['#ff4f8b', 9, 1, 5, 4], ['#ffc233', 5, 3, 4, 3, 15, 2, 4, 4]]);
decor('reels', 32, 24, [['#57485c', 3, 9, 14, 14, 5, 7, 10, 2, 18, 13, 12, 10], ['#2a2030', 6, 11, 3, 3, 11, 11, 3, 3, 6, 17, 3, 3, 11, 17, 3, 3, 21, 15, 2, 2, 25, 15, 2, 2, 21, 19, 2, 2, 25, 19, 2, 2]]);
decor('bicycle', 48, 32, [['#4a474d', ...ring(11, 22, 8), ...ring(36, 22, 8)], ['#c2203c', 12, 20, 13, 2, 16, 11, 2, 9, 16, 12, 16, 2, 25, 13, 2, 8, 32, 8, 2, 14], ['#2a2030', 13, 8, 8, 3, 29, 6, 8, 2]]);
decor('sconce', 16, 24, [['#c08a2a', 6, 12, 4, 10, 4, 11, 8, 3], ['#ff7a1a', 5, 4, 6, 7, 7, 2, 2, 2], ['#ffe08a', 7, 6, 2, 5]]);
decor('shelf', 48, 32, [['#8a5a30', 2, 25, 44, 4, 6, 29, 3, 3, 39, 29, 3, 3], ['#c9772e', 5, 16, 8, 9], ['#19838a', 16, 13, 7, 12], ['#fff1d6', 26, 18, 6, 7], ['#c2203c', 35, 12, 3, 13], ['#ffc233', 39, 14, 3, 11], ['#4d9a3a', 7, 11, 2, 5, 10, 13, 2, 3]]);
decor('clock', 32, 32, [['#8a5228', 4, 4, 24, 24, 8, 2, 16, 28, 2, 8, 28, 16], ['#fff1d6', 7, 7, 18, 18], ['#2a2030', 15, 9, 2, 8, 16, 15, 6, 2, 15, 8, 2, 1, 15, 23, 2, 1, 8, 15, 1, 2, 23, 15, 1, 2]]);
decor('tapestry', 32, 48, [['#c08a2a', 1, 1, 30, 3], ['#6b3aa0', 3, 4, 26, 38], ['#ffc233', 5, 6, 22, 2, 5, 36, 22, 2, 14, 14, 4, 16, 8, 20, 16, 4], ['#e2246f', 11, 17, 10, 10], ['#fff1d6', 14, 20, 4, 4], ['#ffc233', 4, 42, 2, 4, 9, 42, 2, 4, 14, 42, 2, 4, 19, 42, 2, 4, 24, 42, 2, 4]]);
decor('painting-color', 32, 32, [['#b8872c', 1, 1, 30, 26], ['#8fd0f0', 4, 4, 24, 20], ['#4d9a3a', 4, 15, 24, 9], ['#e2246f', 8, 9, 7, 6], ['#ffc233', 18, 7, 5, 5]]);

// ---- Wspólnota, a village in France at night ----
// Garlic ("ail") the community hides in its beds: shoots, white bulbs and a tag on a stake.
decor('garlic-bed', 48, 16, [['#5a4030', 1, 10, 46, 5], ['#6e4e38', 2, 9, 44, 2],
  ['#5f9a48', ...[4, 12, 20, 28, 36].flatMap((x) => [x, 3, 1, 7, x + 2, 4, 1, 6])], ['#86c25e', ...[4, 12, 20, 28, 36].flatMap((x) => [x + 1, 2, 1, 8])],
  ['#f4ead0', ...[4, 12, 20, 28, 36].flatMap((x) => [x, 9, 3, 2])], ['#8a6a4a', 43, 4, 1, 6], ['#f4ead0', 41, 3, 5, 3]]);
// A wayside cross under a little roof, flowers and a votive candle at its foot.
decor('wayside-cross', 32, 64, [['#8a8794', 8, 54, 16, 9], ['#a8a5b8', 10, 51, 12, 4], ['#6a4a3a', 15, 6, 3, 46, 7, 16, 19, 3],
  ['#4a3a34', 10, 3, 13, 2, 12, 1, 9, 2], ['#a070d0', 9, 49, 2, 2, 21, 49, 2, 2], ['#f0eef4', 12, 50, 2, 1], ['#c2203c', 19, 47, 4, 4], ['#ffc233', 20, 44, 2, 3]]);
// A stand of votive candles; the flames flicker.
{
  const lower = [4, 9, 14, 19, 24], upper = [8, 13, 18, 23];
  const rack = (flicker) => [['#3a3442', 4, 20, 2, 11, 26, 20, 2, 11, 2, 18, 28, 2, 5, 10, 22, 2, 15, 12, 2, 8],
    ['#f4ead0', ...lower.flatMap((x) => [x, 14, 2, 4]), ...upper.flatMap((x) => [x, 6, 2, 4])],
    ['#ffc233', ...lower.flatMap((x, i) => [x, 12 - ((i + flicker) % 2), 2, 2]), ...upper.flatMap((x, i) => [x, 4 - ((i + flicker + 1) % 2), 2, 2])],
    ['#fff1a0', ...lower.filter((_, i) => (i + flicker) % 3 === 0).flatMap((x) => [x, 12, 1, 1])]];
  saveSheet('decor-votive-rack', 32, 32, [rack(0), rack(1)]);
}
// A water wheel of the mill on its post; four frames of turning.
{
  const sheet = new Bitmap(48 * 4, 48);
  for (let frame = 0; frame < 4; frame++) {
    const wheel = new Bitmap(48, 48);
    wheel.rect('#5a3e2a', 21, 24, 6, 24);
    disc(wheel, '#6a4a3a', 24, 22, 20);
    disc(wheel, '#2a1e18', 24, 22, 16);
    for (let k = 0; k < 8; k++) {
      const angle = (k / 8 + frame / 32) * Math.PI * 2;
      for (let t = 3; t < 17; t++) wheel.rect('#8a6a4a', Math.round(24 + Math.cos(angle) * t), Math.round(22 + Math.sin(angle) * t), 2, 2);
      wheel.rect('#a8845a', Math.round(24 + Math.cos(angle) * 19) - 2, Math.round(22 + Math.sin(angle) * 19) - 2, 4, 4);
    }
    disc(wheel, '#4a3a34', 24, 22, 3);
    wheel.rect('#86c8cc', 12 + frame * 2, 40, 3, 2);
    wheel.rect('#c8e6ee', 30 - frame * 2, 38, 2, 2);
    sheet.paste(wheel.shade().outline(OUTLINE), frame * 48, 0);
  }
  sheet.save('assets/sprites/decor-mill-wheel.png');
}
// A stone well with a little roof, a crank and a bucket.
decor('well', 32, 48, [['#8a8794', 3, 32, 26, 15], ['#6f6b78', 3, 38, 26, 1, 3, 43, 26, 1, 10, 32, 1, 6, 20, 38, 1, 5, 14, 43, 1, 4],
  ['#6a4a3a', 5, 10, 2, 22, 25, 10, 2, 22], ['#5e4a44', 2, 8, 28, 3, 6, 5, 20, 3, 10, 2, 12, 3], ['#4a3a34', 7, 17, 18, 2],
  ['#c8b48c', 16, 19, 1, 4], ['#8a6a4a', 14, 23, 5, 5], ['#a8845a', 14, 23, 5, 1]]);

// ---- Lipnica, a plein-air in a Polish village in spring ----
// Crocuses in the grass: purple, white and yellow cups on thin stems.
{
  const cups = [[3, 5, '#a070d0', '#6b3aa0'], [9, 7, '#f0eef4', '#c8c0d8'], [14, 4, '#a070d0', '#6b3aa0'], [20, 6, '#ffd447', '#e8a020'], [25, 5, '#a070d0', '#6b3aa0']];
  decor('crocuses', 32, 16, [['#5f9a48', 2, 13, 28, 2, ...cups.flatMap(([x, y]) => [x - 1, y + 6, 1, 9 - y, x + 3, y + 7, 1, 8 - y])],
    ['#4d9a3a', ...cups.flatMap(([x, y]) => [x + 1, y + 4, 1, 11 - y])],
    ...cups.map(([x, y, color]) => [color, x, y, 3, 4]), ...cups.map(([x, y, , dark]) => [dark, x, y + 3, 3, 1, x + 1, y, 1, 1]),
    ['#ff9e12', ...cups.map(([x, y]) => [x + 1, y + 1, 1, 1]).flat()]]);
}
// A Lipnica Easter palm: a tall pole wound with paper flowers in bands, a crown of box and ribbons.
{
  const bands = ['#ffc233', '#e2246f', '#19a39a', '#a070d0', '#c2203c', '#f0eef4', '#ffc233', '#e2246f', '#19a39a'];
  decor('easter-palm', 16, 64, [['#8a6a4a', 7, 44, 2, 20], ['#6a4a3a', 5, 62, 6, 2],
    ...bands.map((color, i) => [color, 5, 8 + i * 4, 6, 4]),
    ['#f0eef4', ...bands.flatMap((_, i) => [6 + (i % 3), 9 + i * 4, 1, 1])], ['#4d9a3a', 4, 44, 8, 1],
    ['#5f9a48', 4, 3, 8, 6], ['#86c25e', 5, 3, 3, 2], ['#e2246f', 6, 0, 4, 3], ['#ffc233', 7, 1, 2, 1],
    ['#ffc233', 3, 8, 1, 12], ['#e2246f', 12, 8, 1, 15], ['#19a39a', 11, 9, 1, 8]]);
}
// A wooden folding chair for the audience of the ceremony.
decor('folding-chair', 16, 32, [['#7a4c26', 3, 11, 2, 20, 11, 11, 2, 20, 5, 25, 6, 1], ['#a8703c', 3, 10, 10, 2, 3, 13, 10, 2],
  ['#c48c54', 2, 19, 12, 3]]);
// The mayor's lectern: the commune's red shield with a gold crown, a microphone and many, many sheets of paper.
decor('lectern', 32, 32, [['#6a3e20', 6, 29, 20, 3], ['#8a5228', 8, 12, 16, 17], ['#a86c3c', 6, 9, 20, 4],
  ['#f4ead0', 8, 5, 10, 4], ['#c8b48c', 8, 7, 10, 1, 9, 5, 1, 1], ['#c2203c', 13, 16, 6, 7, 14, 23, 4, 1], ['#ffc233', 15, 18, 2, 3],
  ['#3a3442', 21, 4, 1, 6], ['#57525a', 20, 1, 3, 3]]);
// A wayside shrine on a whitewashed pillar: Mary in blue in a glazed niche, a tin roof, a gold cross, flowers at its foot.
decor('shrine', 16, 48, [['#8a8794', 3, 42, 10, 6], ['#e8e0d0', 4, 20, 8, 22, 2, 8, 12, 13], ['#c8c0b0', 4, 26, 8, 1, 2, 20, 12, 1],
  ['#2a3a5a', 4, 11, 8, 8], ['#7fb4c8', 6, 13, 4, 6], ['#f0d8b8', 7, 12, 2, 2], ['#ffc233', 7, 0, 2, 4, 6, 1, 4, 1, 11, 39, 2, 2],
  ['#4d4a51', 1, 5, 14, 3, 3, 3, 10, 2], ['#a070d0', 3, 39, 2, 2], ['#4d9a3a', 3, 41, 2, 1, 11, 41, 2, 1]]);
// An open paint box beside an easel: the lid up, the colours in a row, a jar of brushes.
decor('paint-box', 32, 16, [['#a86c3c', 3, 1, 18, 8], ['#f4ead0', 5, 2, 14, 6], ['#8fd0f0', 6, 3, 5, 2], ['#86c25e', 11, 5, 6, 2],
  ['#8a5228', 3, 10, 18, 5], ['#6a3e20', 3, 9, 18, 1],
  ['#c2203c', 5, 10, 3, 2], ['#ffc233', 9, 10, 3, 2], ['#19a39a', 13, 10, 3, 2], ['#e2246f', 17, 10, 3, 2],
  ['#c8e6ee', 24, 8, 5, 7], ['#8a6a4a', 25, 2, 1, 6, 27, 3, 1, 5], ['#e2246f', 25, 1, 1, 1], ['#ffc233', 27, 2, 1, 1]]);

// ---- Restauracja, a dinner in an old restaurant at night ----
// The table for two: a white cloth to the floor, two candles, two places laid, two glasses of red.
decor('table-for-two', 48, 32, [['#4a3a34', 8, 24, 2, 8, 38, 24, 2, 8], ['#f4ead0', 3, 13, 42, 12],
  ['#c8b8a0', 3, 22, 42, 3, 10, 15, 1, 9, 24, 15, 1, 9, 37, 15, 1, 9], ['#a8a5b8', 7, 11, 8, 2, 33, 11, 8, 2], ['#f0eef4', 8, 11, 6, 1, 34, 11, 6, 1],
  ['#f0eef4', 20, 5, 2, 8, 26, 5, 2, 8], ['#ffc233', 20, 2, 2, 3, 26, 2, 2, 3], ['#b8872c', 19, 12, 4, 1, 25, 12, 4, 1],
  ['#c2203c', 16, 9, 2, 4, 30, 9, 2, 4]]);
// Another table of the restaurant: a white cloth, one candle, two plates.
decor('dining-table', 32, 32, [['#4a3a34', 6, 24, 2, 8, 24, 24, 2, 8], ['#f4ead0', 2, 13, 28, 12],
  ['#c8b8a0', 2, 22, 28, 3, 9, 15, 1, 9, 22, 15, 1, 9], ['#a8a5b8', 4, 11, 7, 2, 21, 11, 7, 2], ['#f0eef4', 5, 11, 5, 1, 22, 11, 5, 1],
  ['#f0eef4', 15, 6, 2, 7], ['#ffc233', 15, 3, 2, 3], ['#b8872c', 14, 12, 4, 1]]);
// A bentwood chair with a red seat, its back to the left.
decor('bistro-chair', 16, 32, [['#5a3220', 3, 6, 2, 25, 3, 6, 9, 2, 10, 6, 2, 12, 11, 20, 2, 11, 5, 25, 8, 1],
  ['#c2203c', 2, 18, 12, 3], ['#e2246f', 3, 18, 5, 1]]);
// The swinging doors of the kitchen, light behind their round windows: Trytytka comes out of here.
decor('kitchen-door', 32, 48, [['#3a2c36', 1, 2, 30, 46], ['#8a5a34', 3, 6, 12, 42, 17, 6, 12, 42], ['#a86c3c', 4, 7, 2, 40, 18, 7, 2, 40],
  ['#b8872c', 6, 10, 6, 10, 5, 11, 8, 8, 4, 12, 10, 6, 20, 10, 6, 10, 19, 11, 8, 8, 18, 12, 10, 6],
  ['#ffd469', 7, 11, 4, 8, 6, 12, 6, 6, 5, 13, 8, 4, 21, 11, 4, 8, 20, 12, 6, 6, 19, 13, 8, 4], ['#fff1b0', 7, 13, 2, 2, 21, 13, 2, 2],
  ['#a8a5b8', 12, 26, 2, 6, 18, 26, 2, 6], ['#2a2030', 6, 2, 20, 3], ['#ffc233', 8, 3, 1, 1, 11, 3, 1, 1, 14, 3, 1, 1, 17, 3, 1, 1, 20, 3, 1, 1, 23, 3, 1, 1]]);
// A chalk menu board on its legs: the soup of the day in yellow, the dishes and prices in chalk.
decor('menu-board', 32, 48, [['#6a4a3a', 3, 3, 26, 33, 5, 36, 2, 12, 25, 36, 2, 12, 7, 40, 18, 1], ['#2e3e38', 5, 5, 22, 29],
  ['#ffc233', 8, 8, 16, 2], ['#f0eef4', 8, 13, 12, 1, 8, 17, 14, 1, 8, 21, 10, 1, 8, 25, 13, 1, 8, 29, 9, 1], ['#e2246f', 22, 13, 2, 1, 23, 17, 2, 1, 22, 21, 2, 1]]);
// A coat rack by the door: a teal coat, a yellow scarf, a hat on top.
decor('coat-rack', 16, 48, [['#5a3220', 7, 3, 2, 42, 4, 6, 8, 1], ['#4a3a34', 3, 44, 10, 4], ['#19a39a', 2, 7, 5, 20], ['#0f6f6c', 2, 7, 5, 2],
  ['#ffc233', 9, 7, 2, 12], ['#3a3442', 4, 0, 8, 2, 5, 2, 6, 2]]);
// A grand piano, its lid up and a page of music on the stand.
decor('piano', 48, 32, [['#3a2c44', 2, 10, 44, 10, 12, 8, 34, 2, 18, 6, 26, 2, 24, 4, 18, 2, 30, 2, 10, 2, 4, 20, 3, 12, 40, 20, 3, 12, 24, 20, 2, 12],
  ['#4f3f5a', 3, 11, 42, 1, 13, 8, 32, 1], ['#b8872c', 22, 4, 1, 6, 23, 28, 4, 1, 2, 18, 44, 1],
  ['#f0eef4', 2, 12, 10, 3], ['#2a2030', 3, 12, 1, 2, 5, 12, 1, 2, 8, 12, 1, 2, 10, 12, 1, 2], ['#f4ead0', 7, 6, 4, 4]]);
save('portal-city', 32, 48, (bitmap) => rects(bitmap, [['#57545a', 3, 2, 26, 46], ['#79757c', 6, 5, 20, 43], ['#68656b', 9, 9, 6, 14, 17, 9, 6, 14, 9, 27, 6, 16, 17, 27, 6, 16], ['#c9c6ca', 22, 26, 2, 3]]));

const food = [['#c98432', 2, 6, 20, 5], ['#e8b45c', 2, 6, 20, 2], ['#c2203c', 4, 5, 3, 2, 12, 5, 4, 2], ['#fff8e6', 7, 5, 3, 2, 16, 5, 3, 2, 10, 7, 2, 1], ['#4d9a3a', 9, 4, 2, 2, 17, 4, 2, 1]];
/** Bitten from the side of the mouth. */
saveSheet('zapiekanka', 24, 16, [0, 6, 11, 16].map((eaten) => food.map(([color, ...boxes]) => [
  color,
  ...Array.from({ length: boxes.length / 4 }, (_, i) => boxes.slice(i * 4, i * 4 + 4)).flatMap(([x, y, w, h]) => {
    const left = Math.max(x, 2 + eaten);
    return left < x + w ? [left, y, x + w - left, h] : [];
  }),
])));

for (const [name, [width, height, list]] of Object.entries(placeholders)) {
  save(name, width, height, (bitmap) => rects(bitmap, list));
}

/** Furnishings of Lomdi's room. */
const furnish = (name, width, height, list) => {
  const bitmap = new Bitmap(width, height);
  rects(bitmap, list);
  bitmap.shade().outline('#1b0b1e').save(`assets/room/${name}.png`);
};
furnish('bed', 64, 48, [['#8c1d3a', 2, 2, 60, 8], ['#c2173f', 4, 2, 56, 4], ['#ffc933', 2, 9, 60, 2, 6, 11, 3, 3, 16, 11, 3, 3, 26, 11, 3, 3, 36, 11, 3, 3, 46, 11, 3, 3, 55, 11, 3, 3], ['#6b4428', 3, 10, 3, 37, 58, 10, 3, 37, 6, 24, 52, 8], ['#fff1d6', 8, 26, 14, 7], ['#19a39a', 6, 33, 52, 10], ['#ffb31a', 22, 33, 3, 10, 34, 33, 3, 10, 46, 33, 3, 10], ['#6b4428', 4, 42, 56, 3]]);
furnish('desk', 48, 32, [['#8d5a32', 2, 14, 44, 4, 4, 18, 4, 13, 40, 18, 4, 13, 26, 18, 14, 10], ['#e0b24c', 32, 22, 3, 2], ['#fff1d6', 8, 7, 14, 7], ['#e2246f', 10, 9, 4, 3], ['#19a39a', 15, 8, 4, 4], ['#c2173f', 34, 8, 5, 6], ['#ffb31a', 35, 3, 1, 5], ['#4d9a3a', 37, 4, 1, 4]]);
furnish('rug', 64, 32, [['#c2173f', 2, 1, 60, 30], ['#ffb31a', 5, 4, 54, 24], ['#8c1d3a', 8, 6, 48, 20], ['#19a39a', 22, 9, 20, 14], ['#ffc933', 28, 12, 8, 8, 13, 13, 4, 6, 47, 13, 4, 6], ['#e2246f', 30, 14, 4, 4]]);
furnish('floor-lamp', 16, 48, [['#e2246f', 4, 2, 8, 4, 2, 6, 12, 7], ['#ffc933', 2, 13, 2, 3, 5, 13, 2, 3, 9, 13, 2, 3, 12, 13, 2, 3], ['#6b4428', 7, 14, 2, 30], ['#8d5a32', 4, 44, 8, 3]]);
furnish('lantern', 16, 24, [['#6b4428', 7, 0, 2, 5], ['#c08a2a', 5, 5, 6, 2, 5, 19, 6, 2], ['#ff8a1a', 3, 7, 10, 12], ['#ffe08a', 6, 9, 4, 8], ['#c2173f', 7, 21, 2, 3]]);
furnish('plant', 32, 32, [['#b4513a', 10, 22, 12, 9, 9, 21, 14, 3], ['#2f7a3f', 14, 10, 3, 12, 5, 8, 9, 7, 18, 6, 9, 8, 11, 2, 9, 8], ['#4d9a3a', 6, 9, 6, 2, 20, 7, 5, 2, 13, 3, 5, 2]]);
furnish('garland', 48, 16, [['#4d9a3a', 2, 3, 44, 1], ['#ff8a1a', 2, 2, 5, 5, 9, 5, 5, 5, 16, 8, 5, 5, 26, 8, 5, 5, 33, 5, 5, 5, 41, 2, 5, 5], ['#ffc933', 6, 4, 4, 4, 13, 7, 4, 4, 21, 9, 5, 5, 30, 7, 4, 4, 37, 4, 4, 4]]);
furnish('garlic-braid', 16, 32, [['#8d5a32', 7, 1, 2, 28], ['#c9b98a', 6, 2, 4, 4], ['#fff1d6', 2, 6, 6, 6, 8, 9, 6, 6, 2, 14, 6, 6, 8, 17, 6, 6, 5, 23, 6, 7], ['#c79bc4', 4, 7, 1, 4, 11, 10, 1, 4, 4, 15, 1, 4, 11, 18, 1, 4, 8, 24, 1, 4]]);
// Over the door, for Fala 25 reached in Fale (docs/Fale-multiplayer.md §15.1).
furnish('garlic-wreath', 32, 32, [['#4d9a3a', 6, 4, 20, 4, 4, 8, 4, 16, 24, 8, 4, 16, 6, 24, 20, 4], ['#2f7a3f', 8, 6, 2, 2, 22, 6, 2, 2, 6, 22, 2, 2, 24, 22, 2, 2], ['#fff1d6', 5, 3, 4, 4, 23, 3, 4, 4, 3, 13, 4, 4, 25, 13, 4, 4, 5, 23, 4, 4, 23, 23, 4, 4, 14, 2, 4, 4, 14, 25, 4, 4], ['#c79bc4', 6, 5, 1, 2, 24, 5, 1, 2, 4, 15, 1, 2, 26, 15, 1, 2, 15, 4, 1, 2, 15, 27, 1, 2], ['#c2173f', 13, 27, 6, 3, 14, 30, 1, 2, 17, 30, 1, 2]]);
furnish('diya', 16, 16, [['#b4513a', 2, 10, 12, 3, 4, 13, 8, 2], ['#ffc933', 7, 4, 3, 6], ['#ff8a1a', 8, 7, 1, 3]]);
furnish('grey-mirror', 16, 48, [['#6b4428', 2, 2, 12, 38, 6, 40, 4, 5, 3, 45, 10, 2], ['#8d5a32', 3, 3, 10, 36], ['#a8a5b8', 4, 4, 8, 34], ['#c9c6d4', 5, 6, 2, 12, 8, 20, 2, 8], ['#e6e3ec', 5, 7, 1, 5]]);

// ---- Paintings of the street artist: parodies, each in a frame. ----

/** A head of garlic, 3 pixels wide. */
const bulb = (x, y) => [['#fff8e6', x + 1, y, 1, 1, x, y + 1, 3, 3], ['#c79bc4', x + 1, y + 2, 1, 2]];
/** A pale vampire face, 4 pixels wide, with fangs below it. */
const fangs = (x, y) => [['#1d1216', x, y - 1, 4, 1], ['#cfc3d9', x, y, 4, 4], ['#e0122f', x, y + 1, 1, 1, x + 3, y + 1, 1, 1], ['#ffffff', x + 1, y + 4, 1, 1, x + 2, y + 4, 1, 1]];
const smallBat = (x, y) => [['#1b0b1e', x, y, 2, 1, x + 2, y + 1, 1, 1, x + 3, y, 2, 1]];
const PAINTING_SCENES = {
  vase: [24, 30, [['#e8c34a', 0, 0, 18, 24], ['#c98432', 0, 18, 18, 6], ['#4d9a3a', 6, 7, 1, 7, 9, 5, 1, 9, 12, 8, 1, 6], ['#e0a83a', 5, 13, 8, 7], ['#2a66b8', 5, 15, 8, 1], ...bulb(4, 4), ...bulb(8, 2), ...bulb(12, 5), ...bulb(2, 9), ...bulb(13, 10)]],
  eaters: [32, 24, [['#3a2a1a', 0, 0, 26, 18], ['#ffc933', 12, 1, 2, 2], ['#6b4428', 3, 12, 20, 6], ['#8a7a4a', 2, 6, 4, 4, 9, 5, 4, 4, 18, 6, 4, 4], ['#4a3a24', 1, 10, 6, 4, 8, 9, 6, 4, 17, 10, 6, 4], ['#c9b98a', 10, 13, 6, 2], ...bulb(11, 10), ...bulb(14, 11)]],
  son: [24, 30, [['#8fb5d9', 0, 0, 18, 24], ['#e8eef5', 2, 3, 5, 2, 11, 6, 4, 2], ['#6b6a70', 0, 18, 18, 6], ['#1d1d26', 4, 10, 10, 14, 6, 1, 6, 2, 5, 3, 8, 1], ['#cfc3d9', 6, 4, 6, 6], ['#c2173f', 8, 14, 2, 4], ['#fff8e6', 7, 4, 4, 5, 8, 3, 2, 1], ['#c79bc4', 8, 6, 1, 3, 10, 6, 1, 2], ['#4d9a3a', 9, 2, 1, 1]]],
  gothic: [24, 30, [['#cfe2e8', 0, 0, 18, 24], ['#efe2c8', 4, 1, 10, 7], ['#8a3f3a', 3, 1, 1, 6, 14, 1, 1, 6], ['#6b8a9a', 8, 2, 2, 4], ['#1d1d26', 1, 15, 7, 9, 10, 15, 7, 9], ['#efe2c8', 3, 15, 3, 4, 12, 15, 3, 3], ...fangs(2, 10), ...fangs(11, 11), ['#8d5a32', 8, 9, 1, 15], ['#fff8e6', 7, 11, 3, 2, 7, 14, 3, 2, 7, 17, 3, 2]]],
  square: [24, 24, [['#f0ece0', 0, 0, 18, 18], ['#141018', 3, 3, 12, 12], ['#e0122f', 6, 7, 2, 1, 10, 7, 2, 1], ['#ffffff', 7, 11, 1, 2, 10, 11, 1, 2]]],
  sunrise: [32, 24, [['#7a96b0', 0, 0, 26, 18], ['#5d7a96', 0, 9, 26, 9], ['#9ab0c4', 0, 12, 26, 1, 3, 15, 20, 1], ['#ff6a1a', 16, 5, 4, 3, 17, 4, 2, 1], ['#ff9e12', 16, 10, 3, 1, 17, 12, 3, 1, 16, 14, 2, 1], ['#2a3442', 6, 12, 5, 2, 8, 10, 1, 2, 2, 15, 3, 1], ...smallBat(3, 3), ...smallBat(8, 1)]],
  wanderer: [24, 30, [['#b9c8d4', 0, 0, 18, 24], ['#dfe8ee', 0, 0, 18, 6], ['#c8f58a', 0, 12, 18, 4, 0, 17, 6, 3, 13, 15, 5, 3], ['#9ad46a', 2, 13, 6, 1, 10, 14, 5, 1], ['#4a4048', 5, 18, 9, 6, 7, 16, 5, 2], ['#1d1216', 8, 8, 3, 8, 7, 10, 5, 4], ['#5a3a2a', 8, 6, 3, 2], ...bulb(14, 9)]],
  composition: [24, 24, [['#f0ece0', 0, 0, 18, 18], ['#d3122f', 0, 0, 10, 10], ['#2a66b8', 0, 13, 4, 5], ['#ffc233', 15, 15, 3, 3], ['#141018', 10, 0, 1, 18, 0, 10, 18, 1, 4, 10, 1, 8, 14, 10, 1, 8, 10, 14, 8, 1], ...bulb(15, 2)]],
  nighthawks: [32, 20, [['#1d2a2a', 0, 0, 26, 14], ['#2f4a3a', 0, 0, 26, 3], ['#e8e0a0', 3, 4, 21, 7], ['#a8703c', 3, 9, 21, 2], ['#1d1216', 6, 6, 2, 3, 12, 6, 2, 3, 19, 6, 2, 3], ['#cfc3d9', 6, 5, 2, 1, 12, 5, 2, 1, 19, 5, 2, 1], ['#e0122f', 7, 5, 1, 1, 13, 5, 1, 1], ['#fff8e6', 16, 8, 1, 1], ['#3a4a42', 0, 11, 26, 3]]],
  memory: [32, 24, [['#5d8ab8', 0, 0, 26, 8], ['#e8c08a', 0, 8, 26, 4], ['#4a7a9a', 18, 9, 8, 2], ['#c9a060', 0, 12, 26, 6], ['#6b4428', 4, 6, 1, 7, 4, 6, 8, 1], ['#fff8e6', 8, 7, 5, 2, 10, 9, 2, 4, 15, 13, 6, 2, 19, 15, 2, 3], ['#c79bc4', 9, 8, 1, 1, 11, 10, 1, 2, 17, 13, 1, 2], ['#8a6a40', 2, 15, 6, 1]]],
  starry: [32, 24, [['#1f3a8a', 0, 0, 26, 18], ['#3a6ac4', 6, 4, 12, 1, 9, 6, 10, 1, 4, 9, 8, 1, 14, 10, 9, 1], ['#8fb5e6', 10, 5, 4, 1, 16, 9, 3, 1], ['#ffe08a', 21, 2, 3, 3, 8, 2, 1, 1, 15, 3, 1, 1, 12, 8, 1, 1, 19, 7, 1, 1], ['#3a5a3a', 0, 14, 26, 4], ['#1d3a24', 2, 4, 3, 14, 3, 1, 1, 3], ['#e8e0a0', 10, 15, 1, 1, 16, 15, 1, 1], ...smallBat(13, 1), ...smallBat(18, 12), ...smallBat(6, 11)]],
  scream: [24, 30, [['#e8622a', 0, 0, 18, 6], ['#ff9e12', 0, 2, 18, 2], ['#c2203c', 0, 6, 18, 2], ['#2a4a8a', 0, 8, 18, 7], ['#8d5a32', 0, 15, 18, 9], ['#6b4428', 0, 13, 18, 1, 4, 14, 14, 1], ['#3a2a2a', 6, 17, 6, 7], ['#cfc3d9', 6, 10, 6, 7], ['#1d1216', 8, 12, 1, 2, 10, 12, 1, 2, 8, 15, 3, 2], ['#ffffff', 8, 15, 1, 1, 10, 15, 1, 1], ['#cfc3d9', 4, 11, 2, 5, 12, 11, 2, 5], ...bulb(14, 18)]],
  pearl: [24, 30, [['#141018', 0, 0, 18, 24], ['#2a66b8', 5, 2, 9, 5, 3, 4, 4, 4], ['#ffc233', 3, 7, 4, 9, 12, 1, 3, 3], ['#e9ccae', 7, 7, 7, 9], ['#4a2413', 10, 9, 1, 1, 13, 9, 1, 1], ['#c2203c', 11, 13, 2, 1], ['#8a6a3a', 5, 16, 11, 8], ['#fff8e6', 7, 15, 2, 1, 8, 14, 1, 1], ['#c79bc4', 8, 16, 1, 1]]],
  kiss: [24, 24, [['#d9b040', 0, 0, 18, 18], ['#4d9a3a', 0, 15, 18, 3], ['#ffe08a', 2, 2, 1, 1, 15, 3, 1, 1, 3, 12, 1, 1], ['#1d1216', 4, 2, 6, 3], ['#cfc3d9', 5, 4, 4, 3], ['#e0122f', 8, 5, 1, 1], ['#e8e0d0', 4, 7, 6, 9], ['#141018', 5, 8, 2, 2, 7, 11, 2, 2, 5, 13, 2, 2], ['#e9ccae', 9, 5, 4, 4], ['#c2203c', 9, 8, 1, 1], ['#e2246f', 9, 9, 6, 7], ['#19a39a', 10, 10, 2, 2, 13, 12, 1, 1], ['#ffc233', 12, 14, 2, 1], ['#2a1420', 12, 3, 3, 3]]],
  wave: [32, 24, [['#efe2c8', 0, 0, 26, 18], ['#2a4a8a', 0, 9, 26, 9, 2, 4, 9, 5, 9, 2, 5, 3], ['#4a7ac4', 4, 6, 5, 4, 0, 12, 26, 2], ['#fff8e6', 3, 3, 2, 1, 6, 2, 2, 1, 9, 1, 2, 1, 13, 2, 1, 1, 15, 8, 4, 1, 20, 11, 3, 1], ['#c79bc4', 4, 3, 1, 1, 10, 1, 1, 1], ['#7a8aa0', 18, 7, 5, 2, 19, 6, 3, 1], ['#ffffff', 20, 6, 1, 1], ['#c9a060', 6, 14, 6, 1, 15, 15, 6, 1]]],
  supper: [40, 20, [['#c9b08a', 0, 0, 34, 14], ['#8fb5d9', 9, 1, 4, 5, 15, 1, 4, 5, 21, 1, 4, 5], ['#6b4428', 0, 0, 34, 1], ['#1d1216', 2, 5, 3, 5, 6, 6, 3, 4, 10, 5, 3, 5, 16, 5, 3, 5, 21, 5, 3, 5, 25, 6, 3, 4, 29, 5, 3, 5], ['#cfc3d9', 2, 4, 3, 2, 6, 5, 3, 2, 10, 4, 3, 2, 16, 4, 3, 2, 21, 4, 3, 2, 25, 5, 3, 2, 29, 4, 3, 2], ['#c2173f', 16, 6, 3, 4], ['#efe2c8', 1, 9, 32, 3], ['#6b4428', 1, 12, 32, 2], ...bulb(13, 7), ...bulb(19, 7), ['#fff8e6', 6, 9, 2, 1, 26, 9, 2, 1]]],
  creation: [40, 20, [['#d9c4a0', 0, 0, 34, 14], ['#8fb5d9', 0, 0, 34, 5], ['#7a9a6a', 0, 9, 14, 5], ['#cfc3d9', 2, 8, 8, 2, 9, 7, 5, 1], ['#1d1216', 1, 6, 3, 2], ['#cfc3d9', 1, 7, 3, 2], ['#e0122f', 3, 7, 1, 1], ['#e8e0d0', 20, 2, 13, 8], ['#c2203c', 21, 3, 11, 6], ['#e9ccae', 17, 6, 5, 1, 24, 4, 3, 3], ['#e8e0d0', 25, 3, 3, 1], ...bulb(15, 4)]],
  grunwald: [40, 24, [['#8a8a96', 0, 0, 34, 7], ['#6b6070', 0, 7, 34, 11], ['#8d5a32', 0, 15, 34, 3], ['#c2173f', 3, 8, 3, 5, 14, 9, 3, 5, 26, 8, 3, 5], ['#2a66b8', 8, 9, 3, 5, 20, 8, 3, 5, 30, 9, 3, 5], ['#c9c4d0', 4, 6, 2, 2, 9, 7, 2, 2, 15, 7, 2, 2, 21, 6, 2, 2, 27, 6, 2, 2, 31, 7, 2, 2], ['#6b4428', 5, 1, 1, 7, 18, 0, 1, 9, 25, 2, 1, 6], ['#ffc233', 19, 0, 6, 4], ...bulb(20, 0), ['#1d1216', 11, 12, 3, 3, 23, 12, 3, 3], ['#cfc3d9', 11, 11, 2, 1, 23, 11, 2, 1], ...smallBat(28, 2), ...smallBat(1, 3)]],
  mona: [24, 30, [['#7a8a5a', 0, 0, 18, 24], ['#a8b07a', 0, 3, 18, 3], ['#5a6a8a', 0, 7, 5, 2, 13, 6, 5, 2], ['#2a1a14', 4, 4, 10, 20], ['#3a2a1a', 3, 14, 12, 10], ['#cfc3d9', 6, 5, 6, 8, 6, 20, 6, 2], ['#1d1216', 5, 3, 8, 3, 5, 5, 1, 7, 12, 5, 1, 7], ['#e0122f', 7, 8, 1, 1, 10, 8, 1, 1], ['#a84a55', 7, 11, 4, 1], ['#ffffff', 7, 12, 1, 1, 10, 12, 1, 1], ['#8a6a3a', 6, 15, 6, 1]]],
  lady: [24, 30, [['#141018', 0, 0, 18, 24], ['#c2203c', 4, 14, 11, 10], ['#2a66b8', 4, 14, 3, 10], ['#ffc233', 7, 14, 5, 1], ['#e9ccae', 7, 4, 6, 9, 8, 13, 4, 2], ['#3a2a1a', 6, 3, 8, 2, 6, 5, 1, 6], ['#4a2413', 9, 7, 1, 1, 12, 7, 1, 1], ['#c2203c', 10, 10, 2, 1], ['#1b0b1e', 8, 16, 4, 4, 3, 15, 5, 2, 12, 15, 5, 2, 9, 15, 1, 1, 11, 15, 1, 1], ['#e0122f', 9, 17, 1, 1, 11, 17, 1, 1], ['#e9ccae', 7, 19, 3, 2]]],
  // Chapter II: Kraków, France and Lipnica.
  boznanska: [24, 30, [['#5a5048', 0, 0, 18, 24], ['#3a2a24', 5, 3, 8, 5, 4, 5, 2, 8, 12, 5, 2, 8], ['#e9d6c0', 6, 5, 6, 7], ['#2a1a18', 7, 7, 1, 1, 10, 7, 1, 1], ['#b07a70', 8, 10, 2, 1], ['#e8e0d4', 4, 12, 10, 12], ['#c8beb0', 4, 12, 1, 12, 13, 12, 1, 12], ['#4d9a3a', 7, 13, 1, 2, 10, 14, 1, 2], ...bulb(6, 15), ...bulb(9, 16)]],
  gossamer: [32, 24, [['#c8dce8', 0, 0, 26, 7], ['#d9b85a', 0, 7, 26, 11], ['#b8943a', 0, 12, 26, 6], ['#fff8e6', 2, 4, 6, 1, 20, 2, 5, 1], ['#e8d090', 3, 9, 8, 1, 15, 8, 6, 1], ['#3a2a2a', 8, 12, 3, 2], ['#e9ccae', 10, 12, 2, 2], ['#e8e0d0', 12, 13, 9, 2], ['#5a3a2a', 20, 13, 3, 2], ...smallBat(17, 3)]],
  hunters: [32, 24, [['#a8b8b4', 0, 0, 26, 6], ['#f2f2ee', 0, 6, 26, 12], ['#8fb0b0', 12, 11, 14, 3], ['#3a2a24', 2, 4, 1, 6, 6, 5, 1, 5, 22, 2, 1, 8], ['#2a1a18', 3, 9, 2, 4, 7, 10, 2, 4, 10, 9, 2, 4], ['#1d1d26', 14, 12, 2, 1, 18, 12, 2, 1, 21, 13, 1, 1], ...bulb(4, 5), ...smallBat(16, 2)]],
  planty: [24, 30, [['#8aa0c0', 0, 0, 18, 8], ['#c8b8d0', 0, 8, 18, 3], ['#5a6a80', 0, 11, 18, 13], ['#3a4a60', 0, 18, 18, 6], ['#d8c070', 2, 9, 4, 12, 11, 8, 4, 13], ['#b89a48', 3, 9, 1, 12, 13, 8, 1, 13], ['#e0122f', 3, 12, 1, 1, 5, 12, 1, 1, 12, 11, 1, 1, 14, 11, 1, 1], ['#2a2a3a', 8, 10, 1, 12], ['#ffe08a', 7, 9, 3, 1]]],
  picnic: [32, 24, [['#3a5a3a', 0, 0, 26, 18], ['#5a8a4a', 0, 0, 26, 4, 18, 4, 8, 6], ['#7aa070', 0, 13, 26, 5], ['#1d1d26', 3, 7, 4, 6, 14, 6, 4, 7], ['#cfc3d9', 4, 5, 2, 2], ['#e0122f', 4, 5, 1, 1], ['#e9ccae', 15, 4, 2, 2, 9, 6, 3, 2], ['#e8e0d0', 8, 8, 5, 5], ['#a8703c', 19, 13, 5, 3], ...bulb(20, 10)]],
  afternoon: [32, 24, [['#9ac4e0', 0, 0, 26, 6], ['#3a8ab0', 0, 6, 26, 4], ['#5aa04a', 0, 10, 26, 8], ['#8ac070', 0, 12, 26, 1, 3, 15, 8, 1, 14, 16, 9, 1], ['#1d1216', 5, 9, 2, 7, 14, 10, 2, 6, 20, 8, 2, 8], ['#e8e0d0', 4, 7, 4, 1, 19, 6, 4, 1], ['#c2203c', 13, 9, 4, 1], ['#e9ccae', 5, 8, 2, 1, 14, 9, 2, 1, 20, 7, 2, 1], ['#ffe08a', 2, 2, 1, 1, 9, 3, 1, 1, 16, 1, 1, 1, 23, 4, 1, 1, 11, 13, 1, 1, 18, 15, 1, 1], ...bulb(9, 13)]],
  ball: [32, 24, [['#4a6a5a', 0, 0, 26, 18], ['#6a8a6a', 0, 0, 26, 4], ['#ffe08a', 3, 1, 2, 2, 10, 1, 2, 2, 18, 1, 2, 2], ['#6b4428', 0, 4, 26, 1], ['#e8c090', 0, 14, 26, 4], ['#2a3a6a', 4, 9, 3, 7, 13, 10, 3, 6], ['#e8a0b0', 7, 9, 3, 7, 16, 10, 3, 6, 21, 11, 3, 5], ['#e9ccae', 4, 7, 3, 2, 7, 7, 3, 2, 13, 8, 3, 2, 16, 8, 3, 2, 21, 9, 3, 2], ['#fff8e6', 2, 12, 1, 1, 11, 13, 1, 1, 24, 10, 1, 1], ...bulb(0, 5), ...bulb(23, 5)]],
  stanczyk: [24, 30, [['#2a2030', 0, 0, 18, 24], ['#8a6a3a', 11, 2, 6, 10], ['#ffe08a', 12, 3, 4, 8], ['#e8a0b0', 13, 6, 1, 3, 15, 7, 1, 3], ['#c2173f', 3, 9, 7, 12, 2, 4, 6, 3], ['#ffc233', 2, 4, 1, 1, 7, 4, 1, 1], ['#e9ccae', 3, 6, 4, 4], ['#2a1a18', 4, 7, 1, 1, 6, 7, 1, 1], ['#6b4428', 2, 20, 10, 4], ['#e8e0d0', 10, 15, 3, 1], ...bulb(12, 18)]],
  liberty: [40, 20, [['#a89a7a', 0, 0, 34, 14], ['#d8c8a0', 10, 0, 14, 6], ['#6a5a4a', 0, 7, 34, 7], ['#6b4428', 19, 0, 1, 6], ['#ffffff', 20, 0, 3, 3], ['#4d9a3a', 23, 0, 2, 3], ['#c79bc4', 21, 1, 1, 1], ['#e8e0d0', 15, 4, 4, 6], ['#e9ccae', 16, 2, 2, 2, 19, 1, 1, 3], ['#2a2a3a', 4, 6, 3, 8, 9, 7, 3, 7, 24, 6, 3, 8, 28, 7, 3, 7], ['#2a66b8', 25, 8, 2, 3], ['#c2173f', 10, 9, 2, 2], ['#e9ccae', 5, 5, 2, 1, 10, 6, 2, 1, 25, 5, 2, 1, 29, 6, 2, 1], ...smallBat(3, 1), ...smallBat(29, 2)]],
  overcity: [24, 30, [['#3a4a8a', 0, 0, 18, 24], ['#5a6ab0', 0, 0, 18, 8], ['#6a8a5a', 0, 18, 18, 6], ['#c8a070', 1, 15, 4, 5, 7, 16, 4, 4, 13, 14, 4, 6], ['#6b4428', 1, 14, 4, 1, 7, 15, 4, 1, 13, 13, 4, 1], ['#ffe08a', 2, 17, 1, 1, 8, 17, 1, 1, 14, 16, 1, 1, 2, 2, 1, 1, 16, 10, 1, 1], ['#1d1d26', 3, 6, 9, 2], ['#e9ccae', 12, 5, 2, 2, 9, 3, 2, 2], ['#2a8a5a', 7, 3, 3, 4], ...bulb(14, 1)]],
  // Oblężenie: only for Fale reached (docs/Fale-multiplayer.md §15.1), never from the street artist.
  'siege-gate': [32, 24, [['#2a2040', 0, 0, 26, 18], ['#8d5a32', 4, 6, 18, 12], ['#6b4428', 9, 9, 8, 9], ['#ffc233', 4, 5, 18, 1], ...bulb(6, 7), ...bulb(18, 7), ...smallBat(3, 1), ...smallBat(10, 2), ...smallBat(19, 1), ['#e0122f', 1, 14, 1, 1, 3, 14, 1, 1, 23, 13, 1, 1, 25, 13, 1, 1]]],
  'siege-wall': [24, 30, [['#3a3050', 0, 0, 18, 24], ['#a89a8a', 0, 10, 18, 14], ['#8a7a6a', 0, 13, 18, 1, 0, 17, 18, 1, 0, 21, 18, 1, 5, 10, 1, 3, 12, 14, 1, 3, 6, 18, 1, 3], ['#4d9a3a', 2, 8, 6, 2, 10, 8, 6, 2], ...bulb(3, 5), ...bulb(11, 5), ['#ffe08a', 14, 2, 2, 2], ...smallBat(5, 1)]],
  'siege-night': [32, 24, [['#141018', 0, 0, 26, 18], ['#2a2040', 0, 12, 26, 6], ['#e0122f', 2, 4, 1, 1, 4, 4, 1, 1, 8, 7, 1, 1, 10, 7, 1, 1, 15, 3, 1, 1, 17, 3, 1, 1, 21, 8, 1, 1, 23, 8, 1, 1, 5, 10, 1, 1, 7, 10, 1, 1], ['#ffc233', 12, 13, 2, 3], ['#ff8a1a', 12, 12, 2, 1], ['#e9ccae', 13, 14, 1, 1]]],
  'siege-dawn': [32, 24, [['#ff9e5a', 0, 0, 26, 8], ['#ffd08a', 0, 8, 26, 4], ['#5a3a4a', 0, 12, 26, 6], ['#ffe08a', 11, 9, 5, 3], ...smallBat(2, 2), ...smallBat(6, 1), ...smallBat(20, 3), ['#2a66b8', 9, 13, 2, 4, 15, 13, 2, 4], ['#c2203c', 12, 13, 2, 4], ['#e9ccae', 9, 12, 2, 1, 12, 12, 2, 1, 15, 12, 2, 1]]],
  'siege-team': [32, 24, [['#4a6a8a', 0, 0, 26, 10], ['#c9a060', 0, 10, 26, 8], ['#FDB51E', 3, 8, 3, 6], ['#4DA3FF', 9, 8, 3, 6], ['#8FE0B0', 15, 8, 3, 6], ['#FF4F8B', 21, 8, 3, 6], ['#e9ccae', 3, 6, 3, 2, 9, 6, 3, 2, 15, 6, 3, 2, 21, 6, 3, 2], ['#2a1420', 3, 5, 3, 1, 9, 5, 3, 1, 15, 5, 3, 1, 21, 5, 3, 1], ...bulb(11, 1), ...bulb(13, 2)]],
};
for (const [name, [width, height, list]] of Object.entries(PAINTING_SCENES)) {
  const canvas = new Bitmap(width - 6, height - 6);
  rects(canvas, list);
  const framed = new Bitmap(width, height);
  framed.rect('#8d5a32', 0, 0, width, height);
  framed.rect('#e0b24c', 1, 1, width - 2, height - 2);
  framed.rect('#6b4428', 2, 2, width - 4, height - 4);
  framed.paste(canvas, 3, 3);
  framed.outline(OUTLINE).save(`assets/room/paintings/${name}.png`);
}

for (const size of [180, 192, 512]) {
  const icon = new Bitmap(size, size);
  icon.rect('#ffad70', 0, 0, size, size);
  const scale = Math.floor(size / 36);
  const margin = Math.floor((size - 32 * scale) / 2);
  icon.paste(frames[0], margin, margin, scale);
  icon.save(`icons/icon-${size}.png`);
}

// ---- Flat: a friend's flat in the evening, where Lomdi looks after the cats. No plants: the cats would eat them. ----

terrainSheet('flat', { base: '#6b5663', joint: '#574452', light: '#7b6572', dark: '#5f4b58', edge: OUTLINE, top: '#c48a48', topLight: '#e0aa62', topDark: '#94602e', drop: ['#d49a54', '#b07a3c', '#d49a54', '#a06c34'] });

const flatWall = new Bitmap(256, 270);
flatWall.rect('#4d5b76', 0, 0, 256, 270);
// Striped wallpaper with small diamonds, the cornice and the wainscot.
for (let x = 0; x < 256; x += 16) {
  flatWall.rect('#53627f', x, 0, 8, 270);
  for (let y = 30 + (x % 32 ? 12 : 0); y < 190; y += 24) {
    flatWall.rect('#61718e', x + 3, y, 2, 4);
    flatWall.rect('#61718e', x + 2, y + 1, 4, 2);
  }
}
flatWall.rect('#76809a', 0, 14, 256, 6);
flatWall.rect('#3c475e', 0, 20, 256, 2);
flatWall.rect('#414d66', 0, 198, 256, 72);
flatWall.rect('#76809a', 0, 195, 256, 4);
for (let x = 0; x < 256; x += 32) {
  flatWall.rect('#39445b', x + 4, 206, 24, 52);
  flatWall.rect('#465370', x + 6, 208, 20, 48);
}
// A wide window: the city in the evening, curtains on both sides.
flatWall.rect('#2c3042', 20, 46, 76, 118);
flatWall.rect('#2f3966', 24, 50, 68, 110);
flatWall.rect('#4a4a80', 24, 96, 68, 30);
flatWall.rect('#7a5a86', 24, 118, 68, 12);
for (const [x, y, w] of [[24, 122, 14], [38, 110, 12], [50, 128, 16], [66, 104, 12], [78, 118, 14]]) {
  flatWall.rect('#232a48', x, y, w, 160 - y);
  for (let j = y + 4; j < 154; j += 8) for (let i = x + 2; i < x + w - 3; i += 5) if ((i * 7 + j * 3) % 5 < 2) flatWall.rect('#e8b45a', i, j, 2, 3);
}
for (const [x, y, w] of [[76, 59, 5], [78, 60, 5], [79, 61, 5], [80, 62, 4], [80, 63, 4], [80, 64, 4], [79, 65, 5], [78, 66, 5], [76, 67, 5]]) flatWall.rect('#e8e2c8', x, y, w, 1);
flatWall.rect('#8a90a6', 57, 50, 3, 110);
flatWall.rect('#8a90a6', 24, 86, 68, 2);
flatWall.rect('#8a90a6', 14, 164, 88, 5);
flatWall.rect('#a87a40', 8, 40, 100, 3);
for (const x of [10, 86]) {
  flatWall.rect('#96683a', x, 43, 20, 138);
  for (let i = 2; i < 20; i += 6) flatWall.rect('#ae7e48', x + i, 43, 2, 138);
  flatWall.rect('#7c532e', x, 178, 20, 3);
}
// Family pictures, and the pale place where one used to hang.
for (const [x, y, w, h, color] of [[136, 66, 34, 26, '#5a4668'], [178, 60, 22, 32, '#7a5648'], [140, 104, 22, 28, '#48607a']]) {
  flatWall.rect('#a88a52', x, y, w, h);
  flatWall.rect('#d8cdb4', x + 2, y + 2, w - 4, h - 4);
  flatWall.rect(color, x + 5, y + 5, w - 10, h - 10);
}
flatWall.rect('#6c7b98', 174, 102, 32, 26);
flatWall.rect('#39445b', 189, 97, 2, 3);
// A shelf with books and a bowl.
flatWall.rect('#7c5636', 212, 120, 40, 4);
flatWall.rect('#5c3e28', 212, 124, 40, 1);
[['#8a4a5a', 16], ['#a88a52', 13], ['#48708a', 17], ['#6a4a78', 14], ['#8a4a5a', 12]].forEach(([color, h], i) => flatWall.rect(color, 215 + i * 4, 120 - h, 3, h));
flatWall.rect('#b0b6c6', 239, 114, 10, 4);
flatWall.rect('#b0b6c6', 241, 118, 6, 2);
flatWall.save('assets/backgrounds/flat-wall.png');

const flatFront = new Bitmap(384, 230);
{
  // A doorway to the next room with a light on.
  flatFront.rect('#7d879f', 14, 62, 62, 168);
  flatFront.rect('#949db3', 14, 62, 62, 3);
  flatFront.rect('#5e5068', 20, 69, 50, 161);
  flatFront.rect('#8a6a5c', 24, 69, 42, 161);
  flatFront.rect('#a8805e', 34, 92, 24, 138);
  flatFront.rect('#e8b45a', 40, 92, 12, 8);
  flatFront.rect('#5e5068', 45, 69, 2, 23);
  // A radiator.
  flatFront.rect('#7d879f', 110, 190, 58, 30);
  for (let x = 112; x < 168; x += 7) flatFront.rect('#949db3', x, 187, 4, 35);
  for (let x = 116; x < 168; x += 7) flatFront.rect('#5c667e', x, 192, 2, 26);
  // A bookcase to the ceiling.
  flatFront.rect('#5a3f30', 204, 40, 76, 190);
  for (let row = 0; row < 5; row++) {
    const y = 46 + row * 36;
    flatFront.rect('#3e2c2c', 209, y, 66, 31);
    for (let i = 0; i < 11; i++) {
      if ((i * 5 + row * 3) % 9 === 0) continue;
      const h = 18 + ((i * 7 + row * 5) % 10);
      flatFront.rect(['#7d4252', '#8f7444', '#40627a', '#5c4270', '#94755c'][(i * 3 + row) % 5], 210 + i * 6, y + 31 - h, 5, h);
      if ((i + row) % 3 === 0) flatFront.rect('#c9b070', 210 + i * 6, y + 35 - h, 5, 1);
    }
  }
  // An armchair with a blanket.
  flatFront.rect('#70405a', 312, 168, 46, 50);
  flatFront.rect('#825070', 306, 188, 12, 34);
  flatFront.rect('#825070', 352, 188, 12, 34);
  flatFront.rect('#8a5474', 318, 194, 34, 14);
  flatFront.rect('#b08a4a', 324, 168, 16, 30);
  for (let y = 172; y < 198; y += 6) flatFront.rect('#c8a464', 324, y, 16, 2);
  flatFront.rect('#3e2c2c', 310, 222, 4, 8);
  flatFront.rect('#3e2c2c', 356, 222, 4, 8);
}
raise(flatFront, 40, '#414d66').save('assets/backgrounds/flat-front.png');

// The inside of a wardrobe, for hidden rooms: coats on a rail, boxes below.
const closet = new Bitmap(256, 270);
closet.rect('#3a2a2e', 0, 0, 256, 270);
for (let x = 0; x < 256; x += 32) closet.rect('#322428', x, 0, 2, 270);
closet.rect('#8a8494', 0, 50, 256, 4);
['#5a4668', '#7d4252', '#40566e', '#80643c', '#5c4a52', '#6a3a54', '#3f5a66', '#74583e'].forEach((color, i) => {
  const x = i * 32 + 3, h = 100 + ((i * 29) % 40);
  closet.rect('#a8a2b0', x + 12, 46, 2, 14);
  closet.rect(color, x + 4, 60, 18, 6);
  closet.rect(color, x, 66, 26, h);
  closet.rect('#2a1e24', x + 12, 68, 1, h - 4);
  for (let y = 78; y < 140; y += 16) closet.rect('#c9b070', x + 14, y, 2, 2);
});
for (const [x, w, h, color] of [[8, 46, 30, '#7a5a40'], [70, 34, 22, '#6a5670'], [130, 52, 34, '#7a5a40'], [200, 38, 26, '#50607a']]) {
  closet.rect(color, x, 270 - h, w, h);
  closet.rect('#d8cdb4', x + w / 2 - 7, 270 - h + 9, 14, 7);
}
closet.save('assets/backgrounds/flat-room.png');

// Furniture as big as a house: she remembers the flat from a cat's height.
texture('upholstery', (tile, mask) => {
  tile.rect('#a8405f', 0, 0, 16, 16);
  // Quilted: seams cross at a button.
  for (let i = 0; i < 16; i++) {
    tile.rect('#8c3050', i, i, 1, 1);
    tile.rect('#8c3050', 15 - i, i, 1, 1);
  }
  tile.rect('#bc5674', 6, 2, 4, 1);
  tile.rect('#bc5674', 1, 6, 1, 3);
  tile.rect('#ffc233', 7, 7, 2, 2);
  if (mask.top) tile.rect('#d0708a', 0, 1, 16, 3), tile.rect('#8c3050', 0, 4, 16, 1);
  edges(tile, mask, '#d0708a', '#6e2440');
});
texture('drawers', (tile, mask) => {
  tile.rect('#a06c3e', 0, 0, 16, 16);
  tile.rect('#6e4524', 0, 15, 16, 1);
  tile.rect('#6e4524', 15, 0, 1, 16);
  tile.rect('#bc8652', 1, 1, 13, 1);
  tile.rect('#8a5a30', 2, 4, 11, 8);
  tile.rect('#b07a48', 3, 5, 10, 7);
  tile.rect('#ffd98a', 7, 7, 3, 2);
  if (mask.top) tile.rect('#d09a62', 0, 1, 16, 2), tile.rect('#6e4524', 0, 3, 16, 1);
  edges(tile, mask, '#d09a62', '#5a361a');
});
texture('bath-tiles', (tile, mask) => {
  tile.rect('#9cc0d0', 0, 0, 16, 16);
  for (const x of [0, 8]) for (const y of [0, 8]) {
    tile.rect((x + y) % 16 ? '#dcecf0' : '#c6dfe8', x, y, 7, 7);
    tile.rect('#f4fbfb', x + 1, y + 1, 2, 1);
  }
  edges(tile, mask, '#f4fbfb', '#6f98ac');
});
texture('enamel', (tile, mask) => {
  tile.rect('#e6dcc8', 0, 0, 16, 16);
  tile.rect('#f4ecdc', 2, 0, 2, 16);
  tile.rect('#d8ccb6', 13, 0, 1, 16);
  if (mask.top) tile.rect('#fbf6ea', 0, 1, 16, 2);
  if (mask.right) tile.rect('#8a8494', 10, 3, 2, 10);
  if (mask.bottom) tile.rect('#6a6474', 0, 13, 16, 2);
  edges(tile, mask, '#fbf6ea', '#b0a48e');
});
texture('book-row', (tile, mask) => {
  tile.rect('#3e2c2c', 0, 0, 16, 16);
  [['#c2405a', 3, 2], ['#e0a83c', 3, 4], ['#3f86a0', 4, 1], ['#7a4a9a', 3, 3], ['#e8dcc0', 3, 5]].reduce((x, [color, w, y]) => {
    tile.rect(color, x, y, w, 13 - y);
    tile.rect('#3e2c2c', x + w - 1, y, 1, 1);
    tile.rect('#fff1d6', x, y + 3, w - 1, 1);
    return x + w;
  }, 0);
  tile.rect('#a06c3e', 0, 13, 16, 2);
  tile.rect('#6e4524', 0, 15, 16, 1);
  if (mask.top) tile.rect('#bc8652', 0, 0, 16, 3), tile.rect('#6e4524', 0, 3, 16, 1);
  edges(tile, { ...mask, bottom: 0 }, '#bc8652', '#5a361a');
});

// Walls behind her, muted so that nobody takes them for something to stand on.
const wallpaper = (base, stripe, motif) => (tile, mask) => {
  tile.rect(base, 0, 0, 16, 16);
  tile.rect(stripe, 0, 0, 8, 16);
  tile.rect(motif, 3, 5, 2, 4);
  tile.rect(motif, 2, 6, 4, 2);
  if (mask.top) tile.rect(motif, 0, 0, 16, 2);
  if (mask.bottom) tile.rect(motif, 0, 12, 16, 1), tile.rect(stripe, 0, 13, 16, 3);
};
texture('wallpaper-rose', wallpaper('#6b4a62', '#735068', '#855f78'));
texture('wallpaper-ochre', wallpaper('#75614a', '#7d6950', '#937c5c'));
texture('wallpaper-tiles', (tile, mask) => {
  tile.rect('#4f6c82', 0, 0, 16, 16);
  for (const x of [0, 8]) for (const y of [0, 8]) tile.rect((x + y) % 16 ? '#5f7f95' : '#58778d', x, y, 7, 7);
  if (mask.top) tile.rect('#86a3b4', 0, 0, 16, 3);
});
texture('sofa-back', (tile, mask) => {
  tile.rect('#6e3550', 0, 0, 16, 16);
  tile.rect('#5c2a44', 15, 0, 1, 16);
  tile.rect('#ae8a48', 7, 7, 2, 2);
  if (mask.top) tile.rect('#85486a', 0, 0, 16, 4);
});
texture('window-night', pane('#2f3966', '#5a5a90', '#8a90a6', '#2c3042'));

decor('cat-tree', 48, 64, [
  ['#8a6a8a', 3, 58, 42, 5, 1, 34, 22, 5, 22, 14, 25, 5], ['#b492b0', 4, 57, 40, 1, 2, 33, 20, 1, 23, 13, 23, 1],
  ['#d8b27a', 9, 39, 6, 18, 32, 19, 6, 38], ['#b08850', 9, 42, 6, 1, 9, 46, 6, 1, 9, 50, 6, 1, 9, 54, 6, 1, 32, 22, 6, 1, 32, 26, 6, 1, 32, 30, 6, 1, 32, 34, 6, 1, 32, 38, 6, 1, 32, 42, 6, 1, 32, 46, 6, 1, 32, 50, 6, 1, 32, 54, 6, 1],
  ['#8a6a8a', 26, 3, 18, 10, 28, 1, 14, 2], ['#3a2540', 31, 5, 8, 8], ['#fff1d6', 5, 39, 1, 9], ['#e2246f', 3, 48, 5, 5], ['#ff8ab0', 4, 49, 2, 1],
]);
decor('litter-box', 32, 24, [['#3f86a0', 2, 13, 28, 9], ['#67aec4', 1, 11, 30, 3], ['#e8dcc0', 4, 8, 24, 3, 8, 6, 9, 2], ['#c9b890', 11, 8, 2, 1, 19, 9, 2, 1, 23, 8, 2, 1], ['#ffc233', 24, 1, 2, 8, 23, 7, 4, 3]]);
decor('cat-bowls', 32, 16, [['#e2246f', 1, 9, 14, 5], ['#ffc233', 17, 9, 14, 5], ['#8a4a2a', 3, 6, 10, 3], ['#b06a3a', 5, 5, 3, 1, 9, 5, 2, 1], ['#9ad4e4', 19, 8, 10, 1], ['#fff1d6', 6, 11, 4, 2, 22, 11, 4, 2]]);
decor('yarn', 16, 16, [['#c2203c', 5, 4, 6, 11, 4, 5, 8, 9, 3, 6, 10, 7], ['#f06a7c', 6, 5, 3, 1, 5, 6, 2, 1, 4, 7, 1, 2, 5, 10, 3, 1, 8, 11, 3, 1], ['#8a1428', 9, 5, 1, 2, 10, 7, 1, 2, 11, 9, 1, 2, 6, 8, 3, 1, 9, 9, 1, 1], ['#c2203c', 11, 14, 4, 1]]);
decor('carton', 32, 24, [['#b98a56', 4, 8, 24, 15], ['#d4a870', 1, 5, 8, 4, 23, 5, 8, 4], ['#4a2f22', 6, 9, 20, 5], ['#8fd14f', 11, 10, 2, 2, 17, 10, 2, 2], ['#8a6238', 15, 15, 2, 8], ['#e2246f', 6, 17, 5, 2]]);
decor('floor-lamp', 32, 64, [['#5a3f30', 15, 20, 2, 40, 9, 60, 14, 3], ['#ffd98a', 8, 4, 16, 6, 6, 10, 20, 5, 4, 15, 24, 4], ['#fff6d0', 12, 6, 6, 11], ['#c98f3a', 4, 18, 24, 2, 8, 3, 16, 1], ['#e2246f', 21, 20, 1, 7, 20, 27, 3, 2]]);
decor('bathtub', 64, 32, [['#f2ece2', 3, 13, 58, 11, 7, 24, 50, 4], ['#fffaf0', 1, 10, 62, 4], ['#c9dde6', 8, 20, 46, 2], ['#ffc233', 9, 28, 4, 3, 51, 28, 4, 3, 54, 2, 3, 8, 49, 2, 6, 2, 49, 4, 2, 2], ['#bfe6f2', 8, 6, 34, 4, 12, 3, 9, 3, 26, 2, 11, 4], ['#ffffff', 14, 4, 3, 2, 29, 3, 3, 2, 36, 7, 3, 2]]);
decor('washing-machine', 48, 48, [['#ece6dc', 3, 2, 42, 44], ['#cfc6bc', 3, 11, 42, 2], ['#4a5a78', 7, 5, 12, 4], ['#ffc233', 27, 5, 4, 4], ['#e2246f', 35, 5, 4, 4], ['#8a8494', 14, 16, 20, 26, 11, 19, 26, 20], ['#3a5a78', 16, 19, 16, 20, 14, 21, 20, 16], ['#8cc4dc', 15, 29, 18, 7, 18, 36, 12, 2], ['#e2246f', 18, 30, 6, 3], ['#fff1d6', 25, 32, 5, 3], ['#cfe8f0', 17, 22, 5, 2]]);
// Lomdi with both cats, and beside her somebody nobody remembers.
decor('photo-gap', 32, 32, [
  ['#c98f3a', 1, 2, 30, 26], ['#8fb4c8', 4, 5, 24, 20], ['#0f9d9a', 7, 7, 8, 2], ['#2a1620', 7, 9, 8, 7], ['#d8a27a', 9, 10, 5, 5], ['#c2203c', 7, 16, 8, 9],
  ['#6d6a72', 19, 8, 6, 8, 17, 16, 10, 9], ['#85828a', 20, 9, 3, 3], ['#a68e68', 13, 20, 5, 5, 13, 19, 1, 1, 17, 19, 1, 1], ['#e08a3c', 5, 20, 4, 5, 5, 19, 1, 1, 8, 19, 1, 1],
]);

// Kosma, Roma, the catnip, and Trytytka with Kosma in her hair.
await import('./cats.mjs');

// ---- Wyprawa (docs/Wyprawa-multiplayer.md). ----

/** Pictures of Znaleziska and every Broń, 16x16 side by side, in the order of LOOT_FRAMES (src/fale/lootIcons.ts). */
const LOOT = {
  sharp: [['#fff8e6', 6, 3, 2, 3, 5, 6, 5, 7], ['#c79bc4', 7, 7, 1, 5], ['#c9d3e0', 11, 2, 2, 7], ['#7a4420', 11, 9, 2, 4], ['#e0122f', 3, 4, 1, 3]],
  far: [['#4da3ff', 1, 7, 10, 2, 9, 4, 2, 8, 11, 5, 2, 6, 13, 7, 1, 2], ['#bfe0ff', 2, 7, 6, 1]],
  lungs: [['#ff8fa8', 2, 6, 5, 7, 9, 6, 5, 7, 3, 4, 3, 2, 10, 4, 3, 2], ['#e2246f', 7, 2, 2, 7], ['#ffd0da', 3, 6, 2, 3, 10, 6, 2, 3]],
  feet: [['#c2203c', 4, 3, 5, 7, 4, 9, 9, 4], ['#ffc233', 4, 3, 5, 1, 4, 12, 9, 1], ['#ffffff', 1, 4, 2, 1, 1, 7, 2, 1, 1, 10, 2, 1]],
  soles: [['#6b4428', 3, 4, 6, 6, 3, 9, 11, 3], ['#1d1216', 2, 12, 13, 3], ['#d9b07a', 4, 5, 4, 1]],
  socks: [['#e2246f', 5, 2, 5, 8, 5, 9, 8, 4], ['#fff1d6', 5, 4, 5, 1, 5, 7, 5, 1, 11, 9, 2, 4]],
  huntress: [['#ff3d7a', 9, 2, 3, 4], ['#e9e2d2', 8, 6, 4, 2], ['#b0622a', 7, 8, 3, 5], ['#ffc233', 2, 3, 4, 4, 3, 9, 3, 3], ['#fff1a0', 3, 4, 1, 1]],
  chili: [['#d3122f', 4, 5, 4, 3, 5, 7, 5, 3, 7, 9, 5, 2, 10, 11, 3, 2], ['#ff7a8a', 5, 6, 2, 1], ['#4d9a3a', 3, 2, 3, 3]],
  reek: [['#8fc24a', 3, 7, 10, 5, 5, 4, 6, 4, 2, 9, 12, 2], ['#d8f0a0', 6, 5, 2, 2, 4, 8, 2, 2], ['#4d7a2a', 9, 9, 2, 1, 6, 11, 2, 1]],
  leap: [['#38c6d9', 6, 9, 4, 4], ['#8fe8f0', 7, 2, 2, 8, 5, 4, 6, 2, 3, 6, 3, 2, 10, 6, 3, 2], ['#ffffff', 7, 2, 1, 4]],
  spring: [['#c9d3e0', 4, 3, 8, 2, 4, 7, 8, 2, 4, 11, 8, 2], ['#7f8aa0', 10, 5, 2, 2, 4, 9, 2, 2], ['#e2246f', 3, 13, 10, 2, 3, 1, 10, 2]],
  heart: [['#e0122f', 2, 4, 5, 5, 9, 4, 5, 5, 3, 8, 10, 2, 5, 10, 6, 2, 7, 12, 2, 2, 6, 5, 4, 4], ['#ff8a9a', 3, 5, 2, 2]],
  thermos: [['#e2246f', 4, 5, 8, 9], ['#ff8fb8', 5, 6, 2, 6], ['#6b3a1a', 6, 2, 4, 3], ['#fff1d6', 8, 8, 2, 3]],
  push: [['#ffb31a', 2, 6, 6, 5, 7, 5, 3, 7], ['#d9ab83', 10, 5, 3, 7], ['#ffffff', 14, 4, 1, 2, 14, 8, 1, 1, 14, 11, 1, 2]],
  hands: [['#d9ab83', 3, 5, 4, 8, 9, 5, 4, 8, 3, 2, 1, 4, 5, 2, 1, 4, 10, 2, 1, 4, 12, 2, 1, 4], ['#8fe0b0', 7, 6, 2, 6, 6, 8, 4, 2]],
  slayer: [['#c9d3e0', 7, 1, 2, 9], ['#ffffff', 7, 1, 1, 8], ['#ffc233', 4, 9, 8, 2], ['#7a1a3a', 7, 11, 2, 4]],
  onion: placeholders.onion[2],
  vanish: [['#4da3ff', 3, 3, 10, 9, 5, 2, 6, 1], ['#bfe0ff', 4, 4, 3, 3], ['#1b2a5a', 5, 7, 2, 2, 9, 7, 2, 2], ['#4da3ff', 3, 12, 2, 2, 7, 12, 2, 2, 11, 12, 2, 2]],
  shield: [['#4d9a3a', 3, 2, 10, 3, 2, 4, 3, 7, 11, 4, 3, 7, 4, 11, 8, 3], ['#fff8e6', 3, 3, 2, 2, 11, 3, 2, 2, 7, 2, 2, 2, 2, 7, 2, 2, 12, 7, 2, 2, 7, 12, 2, 2]],
  series: [['#fff8e6', 2, 9, 4, 4, 6, 5, 4, 4, 10, 1, 4, 4], ['#c79bc4', 4, 9, 1, 3, 8, 5, 1, 3, 12, 1, 1, 3]],
  garland: [['#4d7a2a', 1, 4, 4, 1, 4, 6, 4, 1, 8, 6, 4, 1, 11, 4, 4, 1], ['#ffe08a', 3, 6, 2, 3, 11, 6, 2, 3], ['#ff7a3d', 7, 8, 2, 3], ['#ff4f8b', 1, 6, 1, 2, 14, 6, 1, 2]],
  mask: [['#2a2a3a', 2, 4, 12, 6, 4, 10, 8, 2], ['#ff3a4a', 4, 6, 3, 2, 9, 6, 3, 2], ['#fff8e6', 7, 2, 2, 4], ['#57525a', 3, 5, 3, 1]],
  tooth: [['#ffc933', 4, 3, 8, 6, 4, 9, 3, 5, 9, 9, 3, 5], ['#fff1a0', 5, 4, 2, 3], ['#ffffff', 13, 2, 1, 3, 12, 3, 3, 1]],
  ghost: [['#dfe8ff', 4, 3, 8, 10, 5, 2, 6, 1, 4, 13, 2, 2, 7, 13, 2, 2, 10, 13, 2, 2], ['#2a2a4a', 6, 6, 1, 2, 9, 6, 1, 2], ['#e2246f', 4, 2, 8, 2]],
  breath: [['#d8f0a0', 1, 5, 6, 6, 6, 4, 5, 8, 11, 6, 3, 4], ['#fff8e6', 3, 6, 3, 3, 8, 6, 2, 3], ['#8fc24a', 5, 10, 4, 1]],
  cloves: [['#fff8e6', 2, 8, 5, 5, 3, 6, 3, 2, 9, 4, 5, 5, 10, 2, 3, 2], ['#c79bc4', 4, 9, 1, 3, 11, 5, 1, 3]],
  knife: [['#c9d3e0', 2, 5, 9, 4, 1, 6, 2, 2], ['#ffffff', 2, 5, 8, 1], ['#7a1a3a', 11, 5, 4, 3], ['#e0122f', 3, 11, 1, 2, 6, 12, 1, 2]],
  paste: [['#8fc24a', 2, 11, 12, 3], ['#d8f0a0', 4, 9, 7, 3, 6, 7, 3, 2], ['#c9c4c4', 9, 1, 5, 6], ['#e2246f', 9, 3, 5, 2]],
  stake: [['#d9b07a', 2, 10, 3, 3, 4, 8, 3, 3, 6, 6, 3, 3, 8, 4, 3, 3], ['#fff1d6', 10, 2, 3, 3, 13, 1, 1, 2], ['#7a4420', 1, 12, 3, 2]],
  bomb: [['#c8702a', 3, 6, 9, 7, 5, 5, 5, 9], ['#f0a050', 5, 7, 2, 3], ['#4d9a3a', 7, 2, 2, 4], ['#ffe14a', 10, 1, 2, 2], ['#ff7a1a', 12, 2, 1, 2]],
  boomerang: [['#4d9a3a', 2, 3, 4, 9, 4, 2, 7, 3, 5, 10, 6, 3], ['#fff8e6', 2, 5, 2, 2, 6, 2, 2, 2, 3, 9, 2, 2, 8, 11, 2, 2], ['#bfe0ff', 11, 6, 3, 1, 12, 8, 2, 1]],
  censer: [['#ffc933', 4, 9, 8, 4, 6, 13, 4, 1, 5, 8, 6, 1], ['#c98432', 5, 11, 6, 1], ['#c9c3d9', 6, 4, 3, 3, 8, 1, 3, 3], ['#ff7a1a', 7, 8, 2, 1]],
  curse: [['#a98bff', 4, 2, 8, 7, 5, 9, 6, 4], ['#2a1240', 5, 5, 2, 3, 9, 5, 2, 3, 7, 10, 1, 2, 9, 10, 1, 2], ['#d8c8ff', 5, 3, 3, 1]],
  oil: [['#ffb31a', 4, 5, 7, 9, 6, 2, 3, 3], ['#ffe08a', 5, 7, 2, 5], ['#7a4420', 6, 1, 3, 2], ['#e0122f', 11, 9, 3, 5, 12, 7, 1, 2], ['#ff8a1a', 12, 11, 1, 3]],
  plate: [['#fff8e6', 3, 2, 10, 8, 4, 10, 8, 2, 6, 12, 4, 2], ['#c9c0d8', 11, 3, 2, 7, 9, 10, 3, 2], ['#c79bc4', 5, 4, 1, 6, 8, 3, 1, 9], ['#4d9a3a', 7, 1, 2, 2]],
  bigfeet: [['#c2203c', 1, 9, 7, 4, 1, 5, 3, 5, 9, 9, 6, 4, 9, 5, 3, 5], ['#ffc233', 1, 12, 7, 1, 9, 12, 6, 1], ['#ff7a8a', 5, 10, 2, 1, 12, 10, 2, 1]],
  crasher: [['#c2203c', 3, 1, 8, 5, 3, 5, 10, 3], ['#ffc233', 3, 7, 10, 1], ['#c9d3e0', 4, 8, 2, 4, 9, 8, 2, 4], ['#ffffff', 4, 12, 1, 2, 9, 12, 1, 2], ['#ffe14a', 1, 13, 2, 1, 7, 13, 1, 2, 13, 13, 2, 1, 1, 9, 1, 1, 14, 9, 1, 1]],
  torch: [['#4dd0c0', 1, 6, 5, 9], ['#bff0e8', 2, 7, 1, 7], ['#c9d3e0', 2, 3, 3, 3], ['#ff7a1a', 7, 2, 6, 5, 9, 1, 6, 4], ['#ffe14a', 8, 3, 4, 3], ['#e0122f', 8, 10, 3, 5]],
  spikes: [['#7a4420', 2, 1, 5, 3, 9, 1, 5, 3], ['#d9b07a', 3, 4, 3, 6, 10, 4, 3, 6], ['#fff1d6', 4, 10, 1, 4, 11, 10, 1, 4], ['#4da3ff', 7, 9, 2, 3]],
  // Odwaga: a medal on a ribbon. Targowanie: a price tag with a cut. Pierwsze wrażenie: a red carpet up to a star.
  courage: [['#c2203c', 4, 1, 3, 6, 9, 1, 3, 6], ['#ff7a8a', 5, 1, 1, 5], ['#ffc233', 4, 7, 8, 7, 5, 6, 6, 9], ['#fff1a0', 6, 8, 3, 2], ['#a86a1a', 7, 10, 2, 3]],
  haggle: [['#d9b07a', 2, 4, 9, 8, 11, 6, 2, 4, 13, 7, 1, 2], ['#fff1d6', 3, 5, 7, 1], ['#1b0b1e', 11, 7, 1, 2], ['#e0122f', 4, 10, 1, 1, 5, 9, 1, 1, 6, 8, 1, 1, 7, 7, 1, 1, 4, 7, 1, 1, 7, 10, 1, 1], ['#ffc233', 9, 12, 5, 2, 10, 11, 3, 4]],
  opener: [['#8a1230', 3, 10, 10, 5], ['#e0122f', 5, 8, 6, 7], ['#ff7a8a', 6, 8, 1, 7], ['#ffe14a', 7, 0, 2, 7, 4, 2, 8, 2, 5, 4, 6, 2], ['#ffffff', 7, 2, 1, 2]],
  // Amok: a heart broken in two, in flames.
  amok: [['#ff7a1a', 2, 2, 2, 4, 12, 1, 2, 5, 7, 0, 2, 4], ['#e0122f', 2, 5, 5, 5, 9, 5, 5, 5, 4, 10, 3, 2, 9, 10, 3, 2, 6, 12, 1, 2, 9, 12, 1, 2], ['#ff7a8a', 3, 6, 2, 2], ['#1b0b1e', 7, 5, 2, 3, 6, 8, 2, 2, 7, 10, 2, 4]],
  // Ognisty ślad: a shoe with fire behind it.
  trail: [['#4d9a9a', 8, 5, 4, 5, 8, 9, 7, 3], ['#bff0e8', 9, 6, 1, 3], ['#1b0b1e', 8, 12, 7, 1], ['#ff7a1a', 1, 8, 7, 4, 3, 6, 4, 2], ['#ffe14a', 4, 9, 4, 2], ['#e0122f', 0, 10, 2, 2]],
  // Masz mój miecz: a sword held out. Wspólny koc: a striped blanket over two.
  oath: [['#c9d3e0', 7, 0, 2, 10], ['#ffffff', 7, 0, 1, 9], ['#ffc233', 3, 10, 10, 2], ['#7a4420', 7, 12, 2, 3], ['#e2246f', 6, 14, 4, 2]],
  blanket: [['#ffd9b0', 3, 1, 4, 4, 9, 1, 4, 4], ['#2a1a2e', 3, 0, 4, 2, 9, 0, 4, 2], ['#c2203c', 1, 5, 14, 10], ['#ffc233', 1, 7, 14, 1, 1, 12, 14, 1], ['#4dd0c0', 1, 9, 14, 2], ['#8a1230', 7, 5, 1, 10]],
  // Inspiracja: a lamp lit. Anioł stróż: wings and a halo.
  inspire: [['#ffe14a', 4, 1, 8, 7, 5, 0, 6, 9], ['#ffffff', 6, 2, 2, 3], ['#ff4f8b', 7, 5, 2, 4], ['#c9d3e0', 6, 10, 4, 4], ['#6b5a7a', 6, 11, 4, 1, 6, 13, 4, 1], ['#ffc233', 1, 3, 2, 1, 13, 3, 2, 1, 2, 9, 1, 1, 13, 9, 1, 1]],
  guardian: [['#ffe14a', 5, 0, 6, 1, 4, 1, 1, 1, 11, 1, 1, 1, 5, 2, 6, 1], ['#ffffff', 0, 5, 5, 5, 11, 5, 5, 5, 1, 10, 4, 2, 11, 10, 4, 2, 2, 12, 2, 1, 12, 12, 2, 1], ['#bcd0ff', 1, 8, 4, 1, 11, 8, 4, 1], ['#ff4f8b', 6, 6, 2, 4, 8, 6, 2, 4, 7, 10, 2, 2], ['#ffb0d8', 6, 6, 1, 2]],
  // Bollywoodzki finał: curtains and a dancer. Ostatnia scena: one spot of light on a stage.
  finale: [['#c2203c', 0, 0, 4, 14, 12, 0, 4, 14, 0, 0, 16, 3], ['#8a1230', 2, 3, 1, 11, 13, 3, 1, 11], ['#ffc233', 0, 3, 16, 1, 0, 14, 16, 2], ['#ffd9b0', 7, 4, 2, 2, 4, 6, 2, 1, 10, 5, 2, 1], ['#ff4f8b', 6, 6, 4, 4, 5, 10, 6, 3]],
  lastScene: [['#3a2338', 0, 0, 16, 16], ['#8a7a4a', 6, 0, 4, 4, 5, 4, 6, 4, 4, 8, 8, 4], ['#ffe08a', 7, 0, 2, 4, 6, 4, 4, 4, 5, 8, 6, 4, 2, 12, 12, 2], ['#c2203c', 7, 7, 2, 5], ['#ffd9b0', 7, 5, 2, 2], ['#7a4420', 0, 14, 16, 2]],
  // Miecz dwuręczny: a long blade across, a wide guard, a red grip.
  sword: [['#c9d3e0', 12, 1, 3, 2, 10, 2, 4, 3, 8, 4, 4, 3, 6, 6, 4, 3], ['#ffffff', 12, 1, 2, 1, 10, 2, 2, 1, 8, 4, 2, 1, 6, 6, 2, 1], ['#ffc233', 3, 6, 2, 3, 4, 8, 3, 2, 6, 10, 3, 2], ['#7a1a3a', 3, 10, 2, 2, 2, 11, 2, 2], ['#ffc233', 1, 13, 2, 2]],
};
saveSheet('run-loot', 16, 16, Object.values(LOOT));

/** Skrzynki: closed and open of each kind. */
const chest = (wood, dark, metal, open, big) => {
  const [x, w, h] = big ? [2, 28, 13] : [6, 20, 10];
  const top = 31 - h;
  return [
    ...(open ? [[dark, x, top - 9, w, 6], [wood, x + 1, top - 10, w - 2, 3], ['#1b0b1e', x + 1, top - 2, w - 2, 3]] : [[wood, x, top - 6, w, 7, x + 1, top - 7, w - 2, 1], [dark, x, top, w, 1]]),
    [wood, x, top + 1, w, h],
    [dark, x, top + Math.floor(h / 2) + 1, w, 1],
    [metal, x, top + 1, 2, h, x + w - 2, top + 1, 2, h, 14, top + (open ? 2 : -1), 4, 5],
    ...(open ? [] : [['#1b0b1e', 15, top + 1, 2, 2]]),
    ...(big && !open ? [[metal, x, top - 6, 2, 6, x + w - 2, top - 6, 2, 6, x + 7, top - 6, 2, 6, x + w - 9, top - 6, 2, 6]] : []),
  ];
};
/** Depozyt: a jar of brushes; empty once opened. */
const jar = (open) => [
  ...(open ? [] : [['#d9b07a', 11, 12, 2, 10, 15, 9, 2, 12, 19, 13, 2, 9], ['#ff4f8b', 11, 9, 2, 4], ['#ffc233', 15, 6, 2, 4], ['#4dd0c0', 19, 10, 2, 4]]),
  ['#e8dcc8', 9, 20, 14, 11], ['#b8a890', 9, 20, 14, 2, 21, 22, 2, 9], ['#2a66b8', 9, 25, 14, 2], ...(open ? [['#1b0b1e', 10, 20, 12, 1]] : []),
];
saveSheet('run-chest', 32, 32, [
  chest('#a8703c', '#6b4428', '#c9c4c4', false, false), chest('#a8703c', '#6b4428', '#c9c4c4', true, false),
  chest('#c2203c', '#7a1230', '#ffc933', false, true), chest('#c2203c', '#7a1230', '#ffc933', true, true),
  chest('#4a2a6b', '#2a1240', '#a98bff', false, true), chest('#4a2a6b', '#2a1240', '#a98bff', true, true),
  jar(false), jar(true),
]);

/** Posąg: a bat of stone with a crown on a plinth; its eyes light up, then it has colours. */
const statueOf = (stone, light, dark, eyes, crown) => [
  [dark, 6, 54, 36, 9, 10, 50, 28, 4], [stone, 8, 55, 32, 3], [stone, 18, 22, 12, 28, 14, 30, 20, 16], [light, 19, 23, 4, 20],
  [stone, 4, 20, 8, 20, 36, 20, 8, 20, 11, 26, 5, 14, 32, 26, 5, 14], [dark, 7, 26, 2, 14, 39, 26, 2, 14, 13, 32, 2, 8, 33, 32, 2, 8],
  [stone, 16, 10, 16, 13, 15, 5, 4, 6, 29, 5, 4, 6], [light, 17, 11, 5, 4], [eyes, 19, 15, 3, 3, 26, 15, 3, 3], ['#fff8e6', 21, 21, 1, 3, 26, 21, 1, 3],
  [crown, 18, 6, 12, 3, 18, 3, 2, 3, 23, 2, 2, 4, 28, 3, 2, 3], [dark, 21, 59, 6, 2],
];
saveSheet('run-statue', 48, 64, [statueOf('#8f8a96', '#aaa6b4', '#5f5a68', '#4a4650', '#a39e9e'), statueOf('#8f8a96', '#aaa6b4', '#5f5a68', '#ff1a2e', '#ffc933'), statueOf('#b06a4a', '#e0a070', '#6b3a2a', '#ffe08a', '#ffc933')]);

/** Bramy: an arch with a light turning in it. */
const gateOf = (stone, trim, glow, core, sign, turn) => [
  [stone, 4, 14, 8, 49, 36, 14, 8, 49, 8, 8, 32, 8, 14, 4, 20, 5], [trim, 4, 20, 8, 2, 36, 20, 8, 2, 4, 40, 8, 2, 36, 40, 8, 2, 10, 14, 28, 2, 2, 60, 12, 3, 34, 60, 12, 3],
  [glow, 12, 16, 24, 47], [core, 18 - turn, 24 + turn * 2, 12, 26, 15 + turn, 32, 18, 12], ['#ffffff', 22 + turn, 34 - turn * 2, 4, 5, 17, 28 + turn * 4, 2, 2, 30, 46 - turn * 4, 2, 2], ...sign,
];
const gateSign = {
  onward: [['#fff8e6', 20, 6, 6, 2, 24, 4, 2, 6, 26, 5, 2, 4]],
  market: [['#ff7a3d', 21, 4, 6, 7], ['#ffe08a', 23, 6, 2, 3]],
  throne: [['#ffc933', 18, 7, 12, 3, 18, 3, 2, 4, 23, 2, 2, 5, 28, 3, 2, 4]],
};
saveSheet('run-gate', 48, 64, [
  ...[0, 3].map((turn) => gateOf('#b06a4a', '#ffc233', '#19838a', '#8fe8f0', gateSign.onward, turn)),
  ...[0, 3].map((turn) => gateOf('#7a3b6b', '#ffc233', '#8a2a6b', '#ffb0d8', gateSign.market, turn)),
  ...[0, 3].map((turn) => gateOf('#5f5a68', '#c2173f', '#3a0f35', '#e0122f', gateSign.throne, turn)),
]);

/** Small things that fly: coin, yarn, wave, then what the players throw. */
saveSheet('run-bits', 16, 16, [
  [['#ffc933', 5, 3, 6, 10, 4, 5, 8, 6], ['#fff1a0', 6, 4, 2, 6]], [['#ffc933', 7, 3, 2, 10], ['#fff1a0', 7, 4, 1, 6]],
  [['#9a94a8', 3, 3, 10, 10, 5, 2, 6, 12, 2, 5, 12, 6], ['#d0c8dc', 4, 5, 8, 1, 3, 8, 9, 1, 5, 11, 6, 1], ['#e2246f', 6, 3, 1, 10]], [['#9a94a8', 3, 3, 10, 10, 5, 2, 6, 12, 2, 5, 12, 6], ['#d0c8dc', 5, 4, 1, 8, 8, 3, 1, 9, 11, 5, 1, 6], ['#e2246f', 3, 9, 10, 1]],
  [['#c9b8a0', 1, 11, 14, 4, 4, 7, 8, 4, 7, 3, 4, 4], ['#fff1d6', 8, 4, 2, 3, 5, 8, 3, 2]], [['#c9b8a0', 1, 12, 14, 3, 3, 9, 9, 3, 6, 6, 5, 3], ['#fff1d6', 7, 7, 2, 2, 11, 12, 3, 1]],
  [['#c9d3e0', 6, 6, 9, 3], ['#ffffff', 6, 6, 8, 1], ['#7a1a3a', 1, 6, 5, 3]],
  [['#d9b07a', 1, 6, 11, 3], ['#fff1d6', 12, 6, 3, 2]],
  LOOT.boomerang.slice(0, 2), LOOT.bomb, placeholders.garlic[2],
  // Ruchome kołki, points down.
  [['#d9b07a', 3, 1, 3, 9, 10, 1, 3, 9], ['#fff1d6', 4, 10, 1, 4, 11, 10, 1, 4], ['#7a4420', 3, 1, 3, 2, 10, 1, 3, 2]],
]);
save('run-stamp', 32, 48, (bitmap) => rects(bitmap, [['#7a4420', 13, 2, 6, 16, 10, 4, 12, 7], ['#a8703c', 14, 3, 2, 14], ['#57525a', 4, 18, 24, 8, 8, 16, 16, 2], ['#c2173f', 2, 26, 28, 6], ['#ff7a8a', 4, 27, 10, 1]]));
const dadiGhost = (dy) => [['#dfe8ff', 7, 4 + dy, 10, 14, 8, 3 + dy, 8, 1, 7, 18 + dy, 2, 2, 11, 18 + dy, 2, 2, 15, 18 + dy, 2, 2], ['#ffffff', 8, 5 + dy, 3, 5], ['#e2246f', 7, 3 + dy, 10, 3, 5, 5 + dy, 3, 8], ['#2a2a4a', 10, 9 + dy, 1, 2, 14, 9 + dy, 1, 2], ['#fff8e6', 17, 10 + dy, 4, 4]];
/** The Miecz in her hands, pointing right; its grip is at the left. */
saveSheet('run-sword', 40, 12, [[['#7a1a3a', 2, 5, 6, 2], ['#ffc233', 1, 4, 2, 4, 8, 1, 2, 10], ['#c9d3e0', 10, 4, 26, 4, 36, 5, 2, 2], ['#ffffff', 10, 4, 25, 1], ['#8f9ab0', 12, 6, 18, 1]]]);
saveSheet('run-ghost', 24, 24, [dadiGhost(0), dadiGhost(1)]);

// Wampirza Prababcia: in a rocking chair, with her knitting.
const granny = ({ rock = 0, arms = 'knit', shawl = false }) => {
  const tilt = rock;
  const list = [
    // The chair: rockers, legs, a high back.
    ['#7a4420', 10 + tilt, 60, 44, 2, 7 + tilt, 57, 5, 3, 52 + tilt, 57, 5, 3, 16, 46, 3, 14, 44, 46, 3, 14, 12, 18 - tilt, 4, 32, 14, 46, 34, 4],
    ['#a8703c', 12, 16 - tilt, 4, 4, 40, 36, 12, 3],
    // Skirt, shoes, blouse.
    ['#4a3a5a', 20, 38, 28, 16, 38, 48, 14, 8], ['#1d1216', 44, 56, 9, 4], ['#6b5a7a', 20, 25 + tilt, 20, 16], ['#8a78a0', 20, 38, 28, 2],
    // Head: a grey bun, glasses, fangs.
    ['#d0cccd', 19, 3 + tilt, 9, 8, 20, 9 + tilt, 18, 9], ['#c9bcd4', 22, 11 + tilt, 17, 14], ['#e8e2e4', 22, 9 + tilt, 14, 4], ['#1b0b1e', 26, 15 + tilt, 6, 5, 34, 15 + tilt, 5, 5, 22, 16 + tilt, 4, 1], ['#ff4a5a', 28, 17 + tilt, 2, 2, 35, 17 + tilt, 2, 2], ['#ffffff', 30, 23 + tilt, 1, 3, 35, 23 + tilt, 1, 3], ['#8a3a5a', 29, 22 + tilt, 8, 1],
  ];
  if (arms === 'knit') list.push(['#6b5a7a', 34, 28 + tilt, 10, 5], ['#c9bcd4', 43, 29 + tilt, 4, 4], ['#e2246f', 42, 33 + tilt, 9, 9], ['#d9d4e0', 40, 26 + tilt, 14, 1, 46, 23 + tilt, 1, 12]);
  if (arms === 'throw') list.push(['#6b5a7a', 34, 25 + tilt, 14, 5], ['#c9bcd4', 47, 24 + tilt, 4, 5], ['#e2246f', 50, 20 + tilt, 9, 9, 52, 18 + tilt, 5, 13], ['#ff8fb8', 52, 21 + tilt, 5, 1, 51, 25 + tilt, 7, 1]);
  if (arms === 'up') list.push(['#6b5a7a', 14, 14 + tilt, 5, 14, 40, 14 + tilt, 5, 14], ['#c9bcd4', 14, 9 + tilt, 5, 5, 40, 9 + tilt, 5, 5], ['#1d1216', 28, 22 + tilt, 8, 4], ['#ffffff', 29, 22 + tilt, 1, 2, 34, 22 + tilt, 1, 2]);
  if (shawl) list.push(['#c2203c', 16, 20, 34, 30, 20, 16, 26, 4], ['#ffc233', 16, 26, 34, 2, 16, 36, 34, 2, 16, 46, 34, 2], ['#8f1433', 18, 50, 3, 4, 26, 50, 3, 4, 34, 50, 3, 4, 42, 50, 3, 4]);
  return list;
};
saveSheet('boss-granny', 64, 64, [granny({}), granny({ rock: 1 }), granny({ rock: 2, arms: 'throw' }), granny({ arms: 'throw' }), granny({ arms: 'up' }), granny({ rock: 1, arms: 'up' }), granny({ shawl: true }), granny({ rock: 1, shawl: true })]);

// Komendant Straży: a wall of a man in plate, with an official's sash.
const commander = ({ dy = 0, step = 0, arms = 'down', bare = false, low = 0 }) => {
  const y = dy + low;
  const plate = bare ? '#7a3a4a' : '#8f98ac';
  const light = bare ? '#9a5060' : '#c9d3e6';
  const list = [
    ['#2a2436', 18 - step, 50 + dy, 10, 11, 36 + step, 50 + dy, 10, 11], ['#1b0b1e', 16 - step, 59 + dy, 13, 4, 35 + step, 59 + dy, 13, 4],
    [plate, 14, 22 + y, 36, 28 - low, 10, 22 + y, 44, 9], [light, 16, 24 + y, 8, 18], ['#c2173f', 14, 44 + y, 36, 5], ['#ffc933', 29, 43 + y, 7, 7],
    ['#c9bcd4', 23, 7 + y, 19, 15], ['#150d22', 21, 3 + y, 23, 6, 19, 8 + y, 27, 3], ['#ffc933', 30, 4 + y, 5, 4], ['#ff1a2e', 28, 13 + y, 3, 2, 36, 13 + y, 3, 2], ['#4a2b20', 27, 17 + y, 14, 2], ['#ffffff', 29, 19 + y, 1, 3, 38, 19 + y, 1, 3],
  ];
  if (!bare) list.push(['#5f6a80', 14, 34 + y, 36, 1, 31, 24 + y, 2, 19], ['#ffc933', 17, 27 + y, 4, 4]);
  else list.push(['#fff8e6', 28, 26 + y, 8, 12], ['#2a2436', 31, 26 + y, 2, 14]);
  for (let i = 0; i < 6; i++) list.push(['#c2173f', 40 - i * 4, 23 + i * 3 + y, 5, 3]);
  if (arms === 'down') list.push([plate, 6, 26 + y, 8, 16, 50, 26 + y, 8, 16], ['#c9bcd4', 6, 42 + y, 8, 6, 50, 42 + y, 8, 6]);
  if (arms === 'up') list.push([plate, 6, 10 + y, 8, 18, 50, 10 + y, 8, 18], ['#c9bcd4', 6, 4 + y, 8, 7, 50, 4 + y, 8, 7]);
  if (arms === 'throw') list.push([plate, 6, 26 + y, 8, 14, 48, 18 + y, 8, 10], ['#c9bcd4', 6, 40 + y, 8, 6, 52, 12 + y, 7, 7], ['#e0a83a', 47, 4 + y, 14, 10], ['#fff8e6', 49, 6 + y, 10, 2]);
  return list;
};
saveSheet('boss-commander', 64, 64, [
  commander({}), commander({ step: 3, dy: 1 }), commander({ low: 7 }), commander({ arms: 'up', step: 2 }), commander({ arms: 'throw' }),
  commander({ bare: true }), commander({ bare: true, step: 3, dy: 1 }), commander({ bare: true, low: 7 }), commander({ bare: true, arms: 'up', step: 2 }), commander({ bare: true, arms: 'throw' }),
]);

// Poborca Barw: thin, in a tall hat, with a sack full of other people's colours.
const collector = ({ dy = 0, step = 0, sack = 'back', stamp = false, coins = false }) => {
  const list = [];
  if (sack === 'back') list.push(['#8a6a4a', 5, 24 + dy, 20, 28, 9, 20 + dy, 12, 5], ['#e2246f', 9, 30 + dy, 5, 5], ['#19a39a', 15, 38 + dy, 5, 5], ['#ffc233', 8, 43 + dy, 5, 4], ['#5d4430', 11, 19 + dy, 8, 3]);
  list.push(
    ['#1d1730', 24 - step, 46 + dy, 6, 15, 35 + step, 46 + dy, 6, 15], ['#1b0b1e', 22 - step, 59 + dy, 10, 4, 34 + step, 59 + dy, 10, 4],
    ['#3f5a4a', 21, 26 + dy, 23, 26], ['#57785f', 23, 28 + dy, 5, 20], ['#ffc933', 32, 30 + dy, 2, 2, 32, 36 + dy, 2, 2, 32, 42 + dy, 2, 2], ['#fff8e6', 30, 26 + dy, 7, 3],
    ['#c9bcd4', 24, 13 + dy, 18, 13], ['#b3a6c0', 40, 18 + dy, 5, 3], ['#1b1b26', 25, 0 + dy, 17, 11, 20, 10 + dy, 27, 4], ['#c2173f', 25, 8 + dy, 17, 2], ['#ff1a2e', 30, 17 + dy, 2, 2, 37, 17 + dy, 2, 2], ['#1b0b1e', 28, 15 + dy, 5, 1, 36, 15 + dy, 5, 1], ['#ffffff', 32, 23 + dy, 1, 3, 38, 23 + dy, 1, 3], ['#8a3a5a', 31, 22 + dy, 9, 1],
  );
  if (sack === 'open') list.push(['#3f5a4a', 42, 28 + dy, 8, 5], ['#c9bcd4', 48, 27 + dy, 4, 6], ['#8a6a4a', 46, 16 + dy, 17, 30], ['#1b0b1e', 58, 20 + dy, 5, 22], ['#b08a60', 47, 18 + dy, 3, 24], ['#e2246f', 50, 36 + dy, 4, 4], ['#19a39a', 51, 26 + dy, 4, 4]);
  else if (stamp) list.push(['#3f5a4a', 42, 16 + dy, 5, 14], ['#c9bcd4', 42, 11 + dy, 5, 6], ['#7a4420', 43, 3 + dy, 3, 8], ['#c2173f', 39, 0 + dy, 11, 5]);
  else if (coins) list.push(['#3f5a4a', 42, 28 + dy, 12, 5], ['#c9bcd4', 53, 26 + dy, 5, 6], ['#ffc933', 54, 19 + dy, 4, 4, 59, 22 + dy, 3, 3, 50, 15 + dy, 3, 3, 58, 13 + dy, 3, 3]);
  else list.push(['#3f5a4a', 42, 29 + dy, 6, 12], ['#c9bcd4', 42, 41 + dy, 6, 5], ['#fff8e6', 45, 36 + dy, 9, 11], ['#8a8a96', 46, 38 + dy, 7, 1, 46, 41 + dy, 7, 1, 46, 44 + dy, 4, 1]);
  return list;
};
saveSheet('boss-collector', 64, 64, [collector({}), collector({ dy: 1, step: 3 }), collector({ sack: 'open', dy: 1 }), collector({ sack: 'open' }), collector({ stamp: true }), collector({ coins: true })]);

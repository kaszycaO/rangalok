/** Cells of the canvas Lomdi paints on: twice the canvas of an easel each way. */
export const WIDTH = 28;
export const HEIGHT = 32;
/** The canvas of an easel, where a drawing is shown at half size. */
export const EASEL_CANVAS = { x: 1, y: 4, width: WIDTH / 2, height: HEIGHT / 2 } as const;
/** The bare canvas, the colour of an empty easel. */
export const BLANK = '#fff0d0';

export const PALETTE: readonly { color: string; name: string }[] = [
  { color: '#1b0b1e', name: 'Czarny' },
  { color: '#ffffff', name: 'Biały' },
  { color: '#d3122f', name: 'Czerwony' },
  { color: '#ffc233', name: 'Żółty' },
  { color: '#2a66b8', name: 'Niebieski' },
  { color: '#4d9a3a', name: 'Zielony' },
  { color: '#e2246f', name: 'Różowy' },
  { color: '#8d5a32', name: 'Brązowy' },
];
/** Brush sizes, as a diameter in cells. */
export const BRUSHES: readonly number[] = [1, 2, 3, 5];
/** How many mixed colours stay at hand. */
export const MIXES = 8;

/** A cell is a colour as `#rrggbb`, or null when it is bare. */
export type Cells = (string | null)[];

export const emptyCells = (): Cells => Array.from({ length: WIDTH * HEIGHT }, () => null);

const rgb = (color: string): [number, number, number] => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as [number, number, number];
const hex = (channels: readonly number[]): string => `#${channels.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;

/** Like paint, not like light: yellow and blue give green. The geometric mean of the channels does it well enough. */
export function mix(a: string, b: string): string {
  const [first, second] = [rgb(a), rgb(b)];
  return hex(first.map((value, index) => Math.sqrt(value * second[index]!)));
}

/** A round dab of the brush at a point given in cells: every cell whose middle is within the brush. */
export function dab(cells: Cells, x: number, y: number, size: number, color: string): void {
  // An odd brush is centred on a cell, an even one on a corner between four.
  const snap = (value: number): number => (size % 2 === 1 ? Math.floor(value) + 0.5 : Math.round(value));
  const [cx, cy, radius] = [snap(x), snap(y), size / 2];
  for (let row = Math.floor(cy - radius); row < cy + radius; row++) {
    for (let column = Math.floor(cx - radius); column < cx + radius; column++) {
      const inside = (column + 0.5 - cx) ** 2 + (row + 0.5 - cy) ** 2 <= radius * radius;
      if (inside && column >= 0 && column < WIDTH && row >= 0 && row < HEIGHT) cells[row * WIDTH + column] = color;
    }
  }
}

/** Dabs all along a line, so that a fast stroke has no gaps. */
export function stroke(cells: Cells, from: { x: number; y: number }, to: { x: number; y: number }, size: number, color: string): void {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))));
  for (let step = 0; step <= steps; step++) {
    dab(cells, from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps, size, color);
  }
}

// ---- The reward ----

export const REWARD = { base: 5, coverage: 10, colors: 5, max: 20 } as const;
/** Less than this is no painting at all. */
export const MIN_COVERAGE = 0.05;
/** The whole bonus for coverage comes with this much of the canvas. */
const FULL_COVERAGE = 0.9;
/** A colour counts only when it covers at least this many cells: a dot is not a colour. */
export const COLOR_MIN_CELLS = 6;

export function coverage(cells: Cells): number {
  return cells.filter((cell) => cell !== null).length / cells.length;
}

/** Colours that really are in the painting. */
export function colorsUsed(cells: Cells): number {
  const counts = new Map<string, number>();
  for (const cell of cells) if (cell !== null) counts.set(cell, (counts.get(cell) ?? 0) + 1);
  return [...counts.values()].filter((count) => count >= COLOR_MIN_CELLS).length;
}

/** Brushes for a painting: 5 for trying, up to 10 more for covering the canvas and up to 5 for every colour after the first. 0 when it is too empty. */
export function rewardFor(cells: Cells): number {
  const covered = coverage(cells);
  if (covered < MIN_COVERAGE) return 0;
  const forCoverage = Math.round(REWARD.coverage * Math.min(1, covered / FULL_COVERAGE));
  const forColors = Math.min(REWARD.colors, Math.max(0, colorsUsed(cells) - 1));
  return Math.min(REWARD.max, REWARD.base + forCoverage + forColors);
}

// ---- Keeping it ----

/** A painting of Lomdi, as kept with the account. */
export interface Drawing {
  /** What Safed asked for. */
  subject: string;
  /** Colours as `#rrggbb`. */
  palette: string[];
  /** One character per cell, row by row: '.' is bare, otherwise the place in the palette in base 36. */
  pixels: string;
}

const CODES = '0123456789abcdefghijklmnopqrstuvwxyz';
const distance = (a: string, b: string): number => rgb(a).reduce((sum, value, index) => sum + (value - rgb(b)[index]!) ** 2, 0);

export function encode(cells: Cells, subject: string): Drawing {
  const counts = new Map<string, number>();
  for (const cell of cells) if (cell !== null) counts.set(cell, (counts.get(cell) ?? 0) + 1);
  // The most used colours keep their place; the rare rest take the nearest.
  const palette = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!).slice(0, CODES.length);
  const index = (color: string): number => {
    const found = palette.indexOf(color);
    if (found >= 0) return found;
    return palette.reduce((best, other, at) => (distance(other, color) < distance(palette[best]!, color) ? at : best), 0);
  };
  return { subject, palette, pixels: cells.map((cell) => (cell === null ? '.' : CODES[index(cell)])).join('') };
}

export function decode({ palette, pixels }: Drawing): Cells {
  return Array.from(pixels, (code) => (code === '.' ? null : (palette[CODES.indexOf(code)] ?? null)));
}

const COLOR = /^#[0-9a-f]{6}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function isDrawing(value: unknown): value is Drawing {
  if (!isRecord(value)) return false;
  const { subject, palette, pixels } = value;
  if (typeof subject !== 'string' || subject.length > 200 || !Array.isArray(palette) || typeof pixels !== 'string') return false;
  if (palette.length > CODES.length || !palette.every((color) => typeof color === 'string' && COLOR.test(color))) return false;
  const codes = CODES.slice(0, palette.length);
  return pixels.length === WIDTH * HEIGHT && Array.from(pixels).every((code) => code === '.' || codes.includes(code));
}

/** The colours of a drawing at half size, for the canvas of an easel; each cell is the average of four, the bare canvas included. */
export function shrink(cells: Cells): string[] {
  const out: string[] = [];
  for (let y = 0; y < HEIGHT; y += 2) {
    for (let x = 0; x < WIDTH; x += 2) {
      const four = [cells[y * WIDTH + x], cells[y * WIDTH + x + 1], cells[(y + 1) * WIDTH + x], cells[(y + 1) * WIDTH + x + 1]].map((cell) => rgb(cell ?? BLANK));
      out.push(hex([0, 1, 2].map((channel) => four.reduce((sum, color) => sum + color[channel]!, 0) / 4)));
    }
  }
  return out;
}

/** The same easel always shows the same drawing, until there are more of them. */
export function drawingForEasel(count: number, levelId: string, easelId: string): number | null {
  if (count === 0) return null;
  let hash = 2166136261;
  for (const char of `${levelId}/${easelId}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % count;
}

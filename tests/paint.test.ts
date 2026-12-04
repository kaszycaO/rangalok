import { describe, expect, it } from 'vitest';
import { newGame, parseSave } from '../src/core/save';
import {
  BLANK,
  colorsUsed,
  dab,
  decode,
  drawingForEasel,
  emptyCells,
  encode,
  HEIGHT,
  isDrawing,
  MIN_COVERAGE,
  mix,
  PALETTE,
  REWARD,
  rewardFor,
  shrink,
  stroke,
  WIDTH,
  type Cells,
} from '../src/paint/drawing';
import { hasCommission, SUBJECTS } from '../src/paint/gallerist';
import { DrawingStore, MAX_DRAWINGS, parseDrawings } from '../src/paint/store';

function memory() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) };
}
const [black, , red, yellow, blue] = PALETTE.map(({ color }) => color) as [string, string, string, string, string];
const painted = (cells: Cells): number => cells.filter((cell) => cell !== null).length;
/** The first `count` cells in one colour each, in rows. */
function fill(stripes: readonly [string, number][]): Cells {
  const cells = emptyCells();
  let at = 0;
  for (const [color, count] of stripes) for (let index = 0; index < count; index++) cells[at++] = color;
  return cells;
}

describe('the brush', () => {
  it('paints one cell, a square of four, or a round dab', () => {
    const one = emptyCells();
    dab(one, 3.7, 4.2, 1, red);
    expect(painted(one)).toBe(1);
    expect(one[4 * WIDTH + 3]).toBe(red);
    const two = emptyCells();
    dab(two, 5.1, 5.1, 2, red);
    expect(painted(two)).toBe(4);
    const three = emptyCells();
    dab(three, 10.5, 10.5, 3, red);
    expect(painted(three)).toBe(9);
    const five = emptyCells();
    dab(five, 10.5, 10.5, 5, red);
    // Round: the corners of the 5x5 square stay bare.
    expect(painted(five)).toBe(21);
  });

  it('stays on the canvas at its edges', () => {
    const cells = emptyCells();
    dab(cells, 0, 0, 5, red);
    dab(cells, WIDTH, HEIGHT, 5, red);
    expect(cells).toHaveLength(WIDTH * HEIGHT);
    expect(painted(cells)).toBeGreaterThan(0);
  });

  it('leaves no gaps in a fast stroke', () => {
    const cells = emptyCells();
    stroke(cells, { x: 0.5, y: 3.5 }, { x: WIDTH - 0.5, y: 3.5 }, 1, blue);
    expect(cells.slice(3 * WIDTH, 4 * WIDTH).every((cell) => cell === blue)).toBe(true);
  });
});

describe('mixing', () => {
  it('works like paint: yellow and blue give green, red and yellow orange', () => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(mix(yellow, blue).slice(at, at + 2), 16)) as [number, number, number];
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
    const orange = [1, 3, 5].map((at) => parseInt(mix(red, yellow).slice(at, at + 2), 16));
    expect(orange[0]).toBeGreaterThan(orange[1]!);
    expect(orange[1]).toBeGreaterThan(orange[2]!);
    expect(mix(red, red)).toBe(red);
  });
});

describe('the reward', () => {
  const total = WIDTH * HEIGHT;

  it('is nothing for an almost empty canvas', () => {
    expect(rewardFor(emptyCells())).toBe(0);
    expect(rewardFor(fill([[red, Math.floor(total * MIN_COVERAGE) - 1]]))).toBe(0);
  });

  it('is 5 to 20 and grows with the canvas covered and the colours used', () => {
    const little = rewardFor(fill([[red, Math.ceil(total * MIN_COVERAGE)]]));
    expect(little).toBeGreaterThanOrEqual(REWARD.base);
    const half = rewardFor(fill([[red, total / 2]]));
    expect(half).toBeGreaterThan(little);
    const colorful = rewardFor(fill([[red, total / 8], [yellow, total / 8], [blue, total / 8], [black, total / 8]]));
    expect(colorful).toBe(half + 3);
    const everything = fill(PALETTE.map(({ color }) => [color, total / PALETTE.length]));
    expect(rewardFor(everything)).toBe(REWARD.max);
  });

  it('counts a mixed colour, but not a single dot of one', () => {
    expect(colorsUsed(fill([[red, 100], [mix(red, yellow), 100]]))).toBe(2);
    expect(colorsUsed(fill([[red, 100], [blue, 2]]))).toBe(1);
  });
});

describe('a drawing', () => {
  it('is kept small and comes back the same', () => {
    const cells = fill([[red, 300], [mix(blue, yellow), 200], [black, 10]]);
    const drawing = encode(cells, SUBJECTS[0]!);
    expect(isDrawing(drawing)).toBe(true);
    expect(drawing.palette[0]).toBe(red);
    expect(decode(drawing)).toEqual(cells);
    expect(JSON.stringify(drawing).length).toBeLessThan(1100);
  });

  it('takes the nearest colour when there are too many', () => {
    const cells = emptyCells();
    for (let index = 0; index < 40; index++) cells[index] = `#${(index * 6).toString(16).padStart(2, '0')}0000`;
    const drawing = encode(cells, 'x');
    expect(drawing.palette).toHaveLength(36);
    expect(isDrawing(drawing)).toBe(true);
    expect(decode(drawing).filter((cell) => cell !== null)).toHaveLength(40);
  });

  it('is shown on an easel at half size, mixed with the bare canvas', () => {
    const cells = emptyCells();
    cells[0] = black;
    cells[1] = black;
    cells[WIDTH] = black;
    cells[WIDTH + 1] = black;
    cells[2] = black;
    const small = shrink(cells);
    expect(small).toHaveLength((WIDTH / 2) * (HEIGHT / 2));
    expect(small[0]).toBe(black);
    expect(small[1]).not.toBe(black);
    expect(small[1]).not.toBe(BLANK);
    expect(small[2]).toBe(BLANK);
  });

  it('refuses damaged data', () => {
    const drawing = encode(fill([[red, 100]]), 'x');
    expect(isDrawing({ ...drawing, pixels: drawing.pixels.slice(1) })).toBe(false);
    expect(isDrawing({ ...drawing, pixels: `1${drawing.pixels.slice(1)}` })).toBe(false);
    expect(isDrawing({ ...drawing, palette: ['red'] })).toBe(false);
    expect(isDrawing(null)).toBe(false);
  });
});

describe('the easels', () => {
  it('always show the same drawing, and every drawing may be shown', () => {
    expect(drawingForEasel(0, 'bazar', 'main/easel-1')).toBeNull();
    expect(drawingForEasel(5, 'bazar', 'main/easel-1')).toBe(drawingForEasel(5, 'bazar', 'main/easel-1'));
    const shown = new Set(Array.from({ length: 60 }, (_, index) => drawingForEasel(5, 'bazar', `main/easel-${index}`)));
    expect(shown).toEqual(new Set([0, 1, 2, 3, 4]));
  });
});

describe('the drawings kept', () => {
  it('outlive the page and keep only the newest', () => {
    const storage = memory();
    const store = new DrawingStore(storage);
    const one = encode(fill([[red, 100]]), 'pierwszy');
    expect(store.add(one)).toBe(true);
    expect(new DrawingStore(storage).all).toEqual([one]);
    for (let index = 0; index < MAX_DRAWINGS + 3; index++) store.add(encode(fill([[blue, 100 + index]]), `${index}`));
    expect(store.all).toHaveLength(MAX_DRAWINGS);
    expect(store.all.at(-1)!.subject).toBe(`${MAX_DRAWINGS + 2}`);
  });

  it('do not change when they cannot be saved, and damaged ones are left out', () => {
    const store = new DrawingStore({ getItem: () => null, setItem: () => { throw new Error('full'); } });
    expect(store.add(encode(fill([[red, 100]]), 'x'))).toBe(false);
    expect(store.all).toEqual([]);
    const good = encode(fill([[red, 100]]), 'x');
    expect(parseDrawings(JSON.stringify([good, { subject: 1 }, 'x']))).toEqual([good]);
    expect(parseDrawings('{')).toEqual([]);
  });
});

describe('the commission', () => {
  it('is one per level in a game and older saves have none done', () => {
    const save = newGame('easy', 'bazar');
    expect(hasCommission(save, 'bazar')).toBe(true);
    save.commissions.push('bazar');
    expect(hasCommission(save, 'bazar')).toBe(false);
    expect(hasCommission(save, 'ghaty')).toBe(true);
    expect(parseSave(JSON.stringify(save))?.commissions).toEqual(['bazar']);
    const { commissions: _, ...old } = save;
    expect(parseSave(JSON.stringify(old))?.commissions).toEqual([]);
    expect(parseSave(JSON.stringify({ ...save, commissions: [7] }))).toBeNull();
  });
});

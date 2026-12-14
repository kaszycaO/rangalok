import { describe, expect, it } from 'vitest';
import { vampiresOf } from '../src/core/colors';
import { dybukStart, dybukStep } from '../src/core/dybuk';
import type { Level } from '../src/level/types';
import { validateLevel } from '../src/level/validate';

const distance = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
/** A random that gives these values in turn, again from the start. */
const cycle = (...values: number[]) => {
  let index = 0;
  return () => values[index++ % values.length]!;
};

describe('Dybuk', () => {
  const home = { x: 100, y: 100 };

  it('comes out within its radius, away from the heroine', () => {
    const random = cycle(0.13, 0.71, 0.42, 0.05, 0.9, 0.33);
    for (let index = 0; index < 50; index++) {
      const start = dybukStart(home, 80, home, 32, random);
      expect(distance(start, home)).toBeLessThanOrEqual(80);
      expect(distance(start, home)).toBeGreaterThanOrEqual(32);
    }
  });

  it('comes out as far from her as it can when its circle is too small', () => {
    // She stands at its block and the circle is smaller than the distance it keeps.
    const start = dybukStart(home, 16, home, 32, cycle(0.25, 0.99));
    expect(distance(start, home)).toBeGreaterThan(15);
    expect(distance(start, home)).toBeLessThanOrEqual(16);
  });

  it('flies at her slowly and waits at the edge of its circle', () => {
    const near = dybukStep({ x: 100, y: 100 }, { x: 110, y: 100 }, home, 80, 4);
    expect(near).toEqual({ x: 104, y: 100 });
    expect(dybukStep({ x: 100, y: 100 }, { x: 102, y: 100 }, home, 80, 4)).toEqual({ x: 102, y: 100 });
    // She has run away to the right: it stops at the edge.
    let at = { x: 170, y: 100 };
    for (let index = 0; index < 10; index++) at = dybukStep(at, { x: 400, y: 100 }, home, 80, 4);
    expect(at.x).toBeCloseTo(180);
    expect(at.y).toBeCloseTo(100);
  });

  it('is not counted among the vampires of a level', () => {
    const level = { main: { objects: [{ id: 'd1', type: 'dybukBlock', x: 8, y: 16, radius: 5 }, { id: 'v1', type: 'vampling', x: 40, y: 16 }] }, hiddenRooms: [] } as unknown as Level;
    expect(vampiresOf(level)).toEqual(['v1']);
  });

  it('needs a radius the editor offers', () => {
    const level = (radius: unknown): unknown => ({
      formatVersion: 1,
      id: 'test-1',
      name: 'Test',
      main: {
        id: 'main',
        name: 'Main',
        terrain: Array.from({ length: 14 }, (_, row) => (row >= 12 ? '#' : '.').repeat(40)),
        objects: [
          { id: 'start', type: 'start', x: 24, y: 192 },
          { id: 'finish', type: 'finish', x: 616, y: 192 },
          { id: 'c1', type: 'checkpoint', x: 192, y: 192 },
          { id: 'c2', type: 'checkpoint', x: 384, y: 192 },
          { id: 'c3', type: 'checkpoint', x: 568, y: 192 },
          { id: 'd1', type: 'dybukBlock', x: 200, y: 176, radius },
        ],
      },
      hiddenRooms: [],
    });
    expect(validateLevel(level(5)).errors).toEqual([]);
    for (const wrong of [1, 13, 4.5, '5', undefined]) expect(validateLevel(level(wrong)).errors.join()).toContain('radius');
  });
});

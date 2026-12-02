import { describe, expect, it } from 'vitest';
import { Patrol } from '../src/core/patrol';

const walk = (canStand: (x: number) => boolean): number[] => {
  const patrol = new Patrol({ speed: 20, range: 40, turnEvery: [1000, 3000] }, () => 0.7);
  patrol.start(100);
  return Array.from({ length: 2000 }, () => {
    patrol.update(16, canStand);
    return patrol.x;
  });
};

describe('Patrol', () => {
  it('walks both ways but stays near its home', () => {
    const path = walk(() => true);
    expect(Math.min(...path)).toBeGreaterThanOrEqual(60);
    expect(Math.min(...path)).toBeLessThan(65);
    expect(Math.max(...path)).toBeLessThanOrEqual(140);
    expect(Math.max(...path)).toBeGreaterThan(135);
  });

  it('turns back where it cannot stand', () => {
    expect(Math.max(...walk((x) => x < 110))).toBeLessThan(110);
  });

  it('stays in place when there is no room at all', () => {
    expect(new Set(walk(() => false))).toEqual(new Set([100]));
  });
});

import { describe, expect, it } from 'vitest';
import { FollowAxis } from '../src/core/follow';

const STEPS: Record<string, number[]> = {
  '60 Hz': [1000 / 60],
  '144 Hz': [1000 / 144],
  'uneven frames': [16, 17, 33, 16, 8, 25],
};

describe('FollowAxis', () => {
  it.each(Object.entries(STEPS))('keeps a running target still on the screen at %s', (_name, steps) => {
    const axis = new FollowAxis(0.12);
    axis.snap(0);
    const onScreen = new Set<number>();
    for (let time = 0, x = 0, i = 0; time < 3000; i++) {
      const delta = steps[i % steps.length]!;
      time += delta;
      x += 0.13 * delta;
      const view = axis.update(x, 36, delta);
      if (time > 1500) onScreen.add(Math.round(x) - view);
    }
    expect(onScreen.size).toBe(1);
  });

  it('settles on a resting target with its lead', () => {
    const axis = new FollowAxis(0.12);
    axis.snap(0);
    let view = 0;
    for (let i = 0; i < 200; i++) view = axis.update(100, 36, 16);
    expect(Math.abs(view - 136)).toBeLessThanOrEqual(1);
  });

  it('goes to a new place at once', () => {
    const axis = new FollowAxis(0.12);
    axis.snap(500);
    expect(axis.update(500, 0, 0)).toBe(500);
  });
});

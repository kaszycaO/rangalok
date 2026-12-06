import { describe, expect, it } from 'vitest';
import { WATER_VAMPIRE } from '../src/config/gameplay';
import { LeapBrain } from '../src/core/leap';

const STEP = 10;
/** Runs the brain until the phase changes; returns the time it took. */
function until(brain: LeapBrain, phase: LeapBrain['phase'], inView = true, near = false, limit = 10_000): number {
  let time = 0;
  while (brain.phase !== phase) {
    brain.update(STEP, inView, near);
    time += STEP;
    if (time > limit) return Infinity;
  }
  return time;
}

describe('LeapBrain', () => {
  it('rests, warns, leaps and comes back under the water', () => {
    const brain = new LeapBrain(() => 0.5);
    const rest = until(brain, 'warning');
    expect(rest).toBeGreaterThanOrEqual(WATER_VAMPIRE.rest[0]);
    expect(rest).toBeLessThanOrEqual(WATER_VAMPIRE.rest[1] + STEP);
    expect(brain.rise).toBe(0);
    expect(until(brain, 'leaping')).toBeCloseTo(WATER_VAMPIRE.warningTime, -1);
    let highest = 0;
    let fell = false;
    while (brain.phase === 'leaping') {
      brain.update(STEP, true, false);
      highest = Math.max(highest, brain.rise);
      fell ||= brain.falling;
    }
    expect(highest).toBeCloseTo(WATER_VAMPIRE.leapHeight, 0);
    expect(fell).toBe(true);
    expect(brain.phase).toBe('hidden');
    expect(brain.rise).toBe(0);
  });

  it('leaps sooner when the heroine is near, but not straight after a leap', () => {
    const brain = new LeapBrain(() => 0.5);
    expect(until(brain, 'warning', true, true)).toBe(WATER_VAMPIRE.quiet);
    until(brain, 'hidden', true, true);
    expect(until(brain, 'warning', true, true)).toBe(WATER_VAMPIRE.quiet);
  });

  it('waits out of sight', () => {
    const brain = new LeapBrain(() => 0.5);
    expect(until(brain, 'warning', false, true)).toBe(Infinity);
  });

  it('finishes a leap out of sight', () => {
    const brain = new LeapBrain(() => 0.5);
    until(brain, 'leaping');
    brain.update(STEP, true, false);
    expect(until(brain, 'hidden', false)).toBeLessThanOrEqual(LeapBrain.leapTime);
  });
});

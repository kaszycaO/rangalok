import { describe, expect, it } from 'vitest';
import { ServerClock } from '../src/sim/interpolation';

const STEP = 1000 / 60;

/** Snapshots every 3 steps, each as late as `late` says; the moments they are put at. */
function run(late: (at: number) => number, count = 200): { clock: ServerClock; moments: number[] } {
  const clock = new ServerClock(STEP);
  const moments: number[] = [];
  let before = 0;
  for (let at = 0; at < count; at++) {
    // In order, as over one socket.
    before = Math.max(before, 1000 + at * 3 * STEP + late(at));
    moments.push(clock.arrived(before, at * 3));
  }
  return { clock, moments };
}
const gaps = (moments: readonly number[]): number[] => moments.slice(1).map((moment, at) => moment - moments[at]!);

describe('ServerClock', () => {
  it('puts the snapshots of an even line evenly, not far in the past', () => {
    const { clock, moments } = run(() => 30);
    for (const gap of gaps(moments)) expect(gap).toBeCloseTo(3 * STEP);
    expect(clock.delay).toBeCloseTo(70, 0);
  });

  it('puts them evenly also when they come in bursts, and draws farther in the past', () => {
    const { clock, moments } = run((at) => 30 + (at % 4 === 0 ? 90 : 0));
    // Once it knows how early one can come.
    for (const gap of gaps(moments).slice(10)) expect(gap).toBeCloseTo(3 * STEP);
    expect(clock.delay).toBeGreaterThan(110);
    expect(clock.delay).toBeLessThanOrEqual(240);
  });

  it('one late snapshot in a hundred does not move everyone into the past', () => {
    expect(run((at) => (at % 100 === 60 ? 400 : 20)).clock.delay).toBeLessThan(240);
  });

  it('comes back to a short delay when the line is well again', () => {
    expect(run((at) => (at < 150 ? (at % 3) * 60 : 20), 500).clock.delay).toBeLessThan(80);
  });
});

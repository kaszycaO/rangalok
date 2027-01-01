import { describe, expect, it } from 'vitest';
import { LateTap } from '../src/core/lateTap';
import { parseSettings } from '../src/core/settings';
import { clashes, mirrored, parseLayout } from '../src/core/touchLayout';

describe('buttons put where the player wants them', () => {
  it('keeps what is usable of a stored layout', () => {
    expect(parseLayout({ jump: { x: 0.5, y: 0.25 }, block: { x: 2, y: 0 }, dash: { x: '1', y: 0 }, swap: null, other: { x: 0, y: 0 } })).toEqual({ jump: { x: 0.5, y: 0.25 } });
    for (const broken of [null, undefined, 7, 'x', []]) expect(parseLayout(broken)).toEqual({});
    expect(parseSettings('{"layout":{"wheel":{"x":0.1,"y":0.2}}}').layout).toEqual({ wheel: { x: 0.1, y: 0.2 } });
  });

  it('goes over to the other side for the other hand', () => {
    expect(mirrored({ jump: { x: 0.75, y: 0.3 } })).toEqual({ jump: { x: 0.25, y: 0.3 } });
  });

  it('finds those lying on one another, not those side by side', () => {
    const box = (left: number, top: number) => ({ left, right: left + 10, top, bottom: top + 10 });
    expect([...clashes([['a', box(0, 0)], ['b', box(5, 5)], ['c', box(15, 5)]])]).toEqual(['a', 'b']);
  });
});

describe('a tap too early', () => {
  const run = (tap: LateTap, steps: number, pressed: boolean, waiting: boolean): boolean[] => Array.from({ length: steps }, () => tap.step(pressed, waiting, 50));

  it('waits for its moment, but not for long', () => {
    const tap = new LateTap(250);
    expect(run(tap, 1, true, true)).toEqual([true]);
    expect(run(tap, 6, false, true)).toEqual([true, true, true, true, false, false]);
  });

  it('is forgotten once used, and when nothing holds it back', () => {
    const tap = new LateTap(250);
    run(tap, 1, true, true);
    expect(run(tap, 1, false, false)).toEqual([false]);
    run(tap, 1, true, true);
    tap.clear();
    expect(run(tap, 1, false, true)).toEqual([false]);
  });

  it('is only a fresh one: a button held for long and let go asks for nothing more', () => {
    const tap = new LateTap(250);
    run(tap, 10, true, true);
    expect(run(tap, 1, false, true)).toEqual([false]);
  });
});

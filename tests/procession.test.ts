import { describe, expect, it } from 'vitest';
import { TILE } from '../src/config/gameplay';
import { fallsApart, PROCESSION, ProcessionClock, routeGround, stopOfWave, stopsOf, wavesAtHook } from '../src/core/procession';
import type { Area, ProcessionSettings, WaveObject } from '../src/level/types';
import { validateLevel } from '../src/level/validate';
import { readJson, PUBLIC_DIR } from '../tools/lib';

const settings: ProcessionSettings = { choice: 'c', ahead: 'a', scene: 's', time: 10, wreaths: 3 };
const stops = stopsOf(
  [
    { id: 'b', type: 'stop', x: 400, y: 0, time: 5 },
    { id: 'a', type: 'stop', x: 100, y: 0 },
  ] as never,
  settings,
);
const stops3 = [...stops, { id: 'c', x: 700, y: 0, time: 10000 }];
const wave = (x: number, extra: Partial<WaveObject> = {}): WaveObject => ({ id: `w${x}`, type: 'wave', x, y: 0, enemy: 'vampling', count: 2, delay: 1, every: 2, ...extra });
/** Long enough to walk the whole way. */
const walk = (clock: ProcessionClock, ms: number) => {
  const all = { arrived: [] as string[], spawns: 0, done: false, bell: false };
  for (let t = 0; t < ms; t += 100) {
    const events = clock.step(100);
    if (events.arrived) all.arrived.push(events.arrived);
    all.spawns += events.spawns.length;
    all.done ||= events.done === true;
    all.bell ||= events.bell === true;
  }
  return all;
};

describe('Pochód', () => {
  it('stops go left to right and take the level values', () => {
    expect(stops.map(({ id, time }) => [id, time])).toEqual([['a', 10000], ['b', 5000]]);
    expect(stopOfWave(wave(50), stops)).toBe(0);
    expect(stopOfWave(wave(450), stops)).toBe(1);
    expect(stopOfWave(wave(450, { stopId: 'a' }), stops)).toBe(0);
  });

  it('waits for the choice, then walking together it marches at once from stop to stop to the finish', () => {
    const clock = new ProcessionClock(stops3, [wave(200)], null, 3);
    expect(walk(clock, 1000).arrived).toEqual([]);
    expect(clock.head).toBe(100);
    clock.begin(false);
    expect(clock.phase).toBe('march');
    expect(clock.wreaths).toBe(3);
    const all = walk(clock, ((700 - 100) / PROCESSION.speed) * 1000 + 500);
    expect(all.arrived).toEqual(['b', 'c']);
    expect(all.done).toBe(true);
    expect(clock.phase).toBe('done');
    expect(all.spawns).toBe(2);
    // One stock for the whole way.
    expect(clock.wreaths).toBe(3);
  });

  it('going ahead, each stop gives Zapas czasu, rung out by a bell, and she may call them sooner', () => {
    const clock = new ProcessionClock(stops3, [wave(200)], null, 3);
    clock.begin(true);
    expect(clock.phase).toBe('prep');
    const prep = walk(clock, 9000);
    expect(prep.spawns).toBe(0);
    expect(clock.head).toBe(100);
    expect(walk(clock, 1100).bell).toBe(true);
    expect(clock.phase).toBe('march');
    walk(clock, ((400 - 100) / PROCESSION.speed) * 1000);
    expect(clock.phase).toBe('prep');
    expect(clock.call()).toBe(true);
    expect(clock.phase).toBe('march');
  });

  it('begins again at the stop it reached; at the last one it has arrived', () => {
    const clock = new ProcessionClock(stops3, [], 'b', 3);
    expect(clock.head).toBe(400);
    clock.begin(false);
    expect(clock.target).toBe(700);
    const there = new ProcessionClock(stops3, [], 'c', 3);
    there.begin(true);
    expect(there.phase).toBe('done');
  });

  it('a wreath stops the waves by its hook for good, but not the special services', () => {
    const near = wave(200);
    const masked = wave(210, { enemy: 'specialVampire' });
    const far = wave(300);
    expect(wavesAtHook({ x: 200 }, [near, masked, far])).toEqual([near]);
    const clock = new ProcessionClock(stops3, [near, masked, far], null, 2);
    clock.begin(true);
    expect(clock.open(near)).toBe(true);
    expect(clock.open(masked)).toBe(false);
    clock.block([near]);
    expect(clock.wreaths).toBe(1);
    expect(clock.open(near)).toBe(false);
    clock.call();
    // Only the far one and the masked one come out.
    expect(walk(clock, 8000).spawns).toBe(4);
    expect(clock.open(far)).toBe(false);
  });

  it('a wreath hung during the march stops the rest of a wave', () => {
    const near = wave(200, { count: 5, every: 1 });
    const clock = new ProcessionClock(stops3, [near], null, 1);
    clock.begin(false);
    expect(walk(clock, 2100).spawns).toBe(2);
    clock.block([near]);
    expect(walk(clock, 5000).spawns).toBe(0);
  });

  it('waves of segments behind are over when it begins again at a later stop', () => {
    const behind = wave(200);
    expect(new ProcessionClock(stops3, [behind], 'b', 3).open(behind)).toBe(false);
  });

  it('walks over the floor, climbs steps and jumps holes', () => {
    const terrain = ['........', '........', '........', '.....###', '###..###', '########'].map((row) => row.padEnd(8, '.'));
    terrain[5] = '###..###';
    const area: Area = { id: 'main', name: 'm', terrain, objects: [] };
    const ground = routeGround(area, { x: 8, y: 4 * TILE });
    expect(ground(8)).toBe(4 * TILE);
    expect(ground(6 * TILE)).toBe(3 * TILE);
    // Over the hole it is above the floor.
    expect(ground(4 * TILE)).toBeLessThan(4 * TILE);
  });

  it('falls apart when half of those who can be bitten are drained', () => {
    expect(fallsApart(1, 4)).toBe(false);
    expect(fallsApart(2, 4)).toBe(true);
    expect(fallsApart(3, 5)).toBe(true);
  });

  it('the Przenosiny level is a valid procession', () => {
    const { errors, level } = validateLevel(readJson(`${PUBLIC_DIR}levels/przenosiny.json`));
    expect(errors).toEqual([]);
    expect(level?.procession).toBeDefined();
  });
});

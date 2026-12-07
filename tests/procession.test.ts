import { describe, expect, it } from 'vitest';
import { TILE } from '../src/config/gameplay';
import { fallsApart, PROCESSION, ProcessionClock, routeGround, stopOfWave, stopsOf } from '../src/core/procession';
import type { Area, ProcessionSettings, WaveObject } from '../src/level/types';
import { validateLevel } from '../src/level/validate';
import { readJson, PUBLIC_DIR } from '../tools/lib';

const settings: ProcessionSettings = { choice: 'c', ahead: 'a', scene: 's', time: 10, wreaths: 3, ward: 20 };
const stops = stopsOf(
  [
    { id: 'b', type: 'stop', x: 400, y: 0, wreaths: 1 },
    { id: 'a', type: 'stop', x: 100, y: 0 },
  ] as never,
  settings,
);
const stops3 = [...stops, { id: 'c', x: 700, y: 0, time: 10000, wreaths: 2 }];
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
    expect(stops.map(({ id, time, wreaths }) => [id, time, wreaths])).toEqual([['a', 10000, 3], ['b', 10000, 1]]);
    expect(stopOfWave(wave(50), stops)).toBe(0);
    expect(stopOfWave(wave(450), stops)).toBe(1);
    expect(stopOfWave(wave(450, { stopId: 'a' }), stops)).toBe(0);
  });

  it('waits for the choice, then walking together it marches at once from stop to stop to the finish', () => {
    const clock = new ProcessionClock(stops3, [wave(200)], null);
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
    expect(clock.wreaths).toBe(1);
  });

  it('going ahead, each stop gives Zapas czasu, rung out by a bell, and she may call them sooner', () => {
    const clock = new ProcessionClock(stops3, [wave(200)], null);
    clock.begin(true);
    expect(clock.phase).toBe('prep');
    const prep = walk(clock, 9000);
    expect(prep.spawns).toBe(0);
    expect(clock.head).toBe(100);
    expect(clock.wardEnds(0, 20)).toBeNull();
    expect(walk(clock, 1100).bell).toBe(true);
    expect(clock.phase).toBe('march');
    expect(clock.wardEnds(0, 20)).toBe(10000 + 20000);
    walk(clock, ((400 - 100) / PROCESSION.speed) * 1000);
    expect(clock.phase).toBe('prep');
    expect(clock.call()).toBe(true);
    expect(clock.phase).toBe('march');
  });

  it('begins again at the stop it reached; at the last one it has arrived', () => {
    const clock = new ProcessionClock(stops3, [], 'b');
    expect(clock.head).toBe(400);
    clock.begin(false);
    expect(clock.target).toBe(700);
    const there = new ProcessionClock(stops3, [], 'c');
    there.begin(true);
    expect(there.phase).toBe('done');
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

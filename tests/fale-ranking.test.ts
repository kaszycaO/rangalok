import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { createFaleStore, type FaleStore, type TeamMember, type TeamResult } from '../server/fale';
import { openDatabase } from '../server/db';
import { bestUpgrade, formatTime } from '../src/sim/ranking';

let db: DatabaseSync;
let store: FaleStore;
const ids: Record<string, number> = {};

const member = (nick: string, extra: Partial<TeamMember> = {}): TeamMember => ({ id: ids[nick]!, nick, kills: 1, revives: 0, downs: 0, upgrades: {}, feats: [], classes: [], bread: 0, ...extra });
const result = (nicks: string[], wave: number, time: number, points: number, extra: Partial<TeamResult> = {}): TeamResult => ({
  district: 'bazar',
  players: nicks.length,
  wave,
  time,
  points,
  members: nicks.map((nick) => member(nick)),
  at: 1000 + wave,
  ...extra,
});

beforeEach(() => {
  db = openDatabase(':memory:');
  for (const nick of ['Lomdi', 'Ruti', 'Chotu', 'Dadi']) {
    ids[nick] = Number(db.prepare("INSERT INTO accounts (nick, nick_key, password, created_at) VALUES (?, ?, 'x', 0)").run(nick, nick.toLowerCase()).lastInsertRowid);
  }
  store = createFaleStore(db);
});

describe('the Ranking of Fale (§14.1)', () => {
  it('orders by the Fala, the shorter time first, and by Punkty in the other table', () => {
    store.save(result(['Lomdi'], 12, 600_000, 9000));
    store.save(result(['Ruti'], 12, 500_000, 7000));
    store.save(result(['Chotu'], 9, 300_000, 12_000));
    const waves = store.ranking('bazar', 1, 'wave', null);
    expect(waves.top.map(({ nicks, place }) => [place, nicks[0]])).toEqual([
      [1, 'Ruti'],
      [2, 'Lomdi'],
      [3, 'Chotu'],
    ]);
    expect(store.ranking('bazar', 1, 'points', null).top.map(({ nicks }) => nicks[0])).toEqual(['Chotu', 'Lomdi', 'Ruti']);
    // Other numbers of players are other tables.
    expect(store.ranking('bazar', 2, 'wave', null).top).toEqual([]);
  });

  it('saves the time of a match counted in steps of 1000/60 ms', () => {
    store.save(result(['Lomdi'], 3, (1000 / 60) * 1234, 150));
    expect(store.ranking('bazar', 1, 'wave', ids['Lomdi']!).mine).toMatchObject({ place: 1, wave: 3, time: 20_567 });
  });

  it('keeps only the best result of the same team, in any order of its players', () => {
    store.save(result(['Lomdi', 'Ruti'], 5, 100_000, 1000));
    store.save(result(['Ruti', 'Lomdi'], 8, 200_000, 900));
    store.save(result(['Lomdi', 'Chotu'], 6, 100_000, 800));
    const waves = store.ranking('bazar', 2, 'wave', ids['Lomdi']!);
    expect(waves.top.map(({ wave }) => wave)).toEqual([8, 6]);
    expect(waves.mine).toMatchObject({ place: 1, wave: 8 });
    const points = store.ranking('bazar', 2, 'points', ids['Chotu']!);
    expect(points.top.map(({ points }) => points)).toEqual([1000, 800]);
    expect(points.mine).toMatchObject({ place: 2, points: 800 });
    expect(store.ranking('bazar', 2, 'points', ids['Dadi']!).mine).toBeNull();
  });

  it('tells a new result its place, or how many teams it beats', () => {
    for (let at = 0; at < 120; at++) {
      const nick = `p${at}`;
      ids[nick] = Number(db.prepare("INSERT INTO accounts (nick, nick_key, password, created_at) VALUES (?, ?, 'x', 0)").run(nick, nick).lastInsertRowid);
      store.save(result([nick], 2 + (at % 20), 1000, at * 10));
    }
    const first = store.save(result(['Lomdi'], 30, 1, 5000));
    expect(first.wave).toEqual({ place: 1, betterThan: 100 });
    const low = store.save(result(['Ruti'], 2, 999_999, 0));
    expect(low.wave.place).toBeNull();
    expect(low.points.place).toBeNull();
    expect(low.wave.betterThan).toBe(0);
  });

  it('adds up her statistics: matches, kills, the best Fala by players, her favourite Ulepszenie', () => {
    store.save({ ...result(['Lomdi'], 7, 1, 1), members: [member('Lomdi', { kills: 10, revives: 0, downs: 2, upgrades: { far: 2, red: 1 } })] });
    store.save({ ...result(['Lomdi', 'Ruti'], 4, 1, 1), members: [member('Lomdi', { kills: 5, revives: 3, downs: 1, upgrades: { far: 1 } }), member('Ruti')] });
    expect(store.stats(ids['Lomdi']!)).toEqual({ matches: 2, kills: 15, revives: 3, downs: 3, best: { 1: 7, 2: 4 }, favourite: 'Dalej', feats: [], classes: [], sieges: 0 });
    expect(store.stats(ids['Dadi']!)).toEqual({ matches: 0, kills: 0, revives: 0, downs: 0, best: {}, favourite: null, feats: [], classes: [], sieges: 0 });
    // Osiągnięcia and Obrazy of Oblężenie (§15).
    store.save({ ...result(['Lomdi'], 15, 1, 1), members: [member('Lomdi', { feats: ['legendary', 'onions'] })] });
    store.save({ ...result(['Lomdi'], 16, 1, 1), members: [member('Lomdi', { feats: ['onions'] })] });
    expect(store.stats(ids['Lomdi']!)).toMatchObject({ matches: 4, feats: ['legendary', 'onions'], sieges: 2 });
  });

  it('keeps the Klasy she has earned, from one match to the next (§17.4)', () => {
    expect(store.classesOf(ids['Lomdi']!)).toEqual([]);
    store.save({ ...result(['Lomdi'], 3, 1, 1), members: [member('Lomdi', { classes: ['tank'] })] });
    store.save({ ...result(['Lomdi'], 3, 1, 1), members: [member('Lomdi', { classes: ['tank', 'garlicFan'] })] });
    store.save({ ...result(['Lomdi'], 3, 1, 1), members: [member('Lomdi')] });
    expect(store.classesOf(ids['Lomdi']!)).toEqual(['tank', 'garlicFan']);
    expect(store.stats(ids['Lomdi']!).classes).toEqual(['tank', 'garlicFan']);
    expect(store.classesOf(ids['Dadi']!)).toEqual([]);
  });

  it('gives an admin every Klasa, and writes down only the earned ones (§17.4)', () => {
    db.prepare("UPDATE accounts SET admin = 1 WHERE nick = 'Dadi'").run();
    const every = ['medic', 'tank', 'gambler', 'garlicFan', 'foodie', 'fencer'];
    expect(store.stats(ids['Dadi']!).classes).toEqual(every);
    store.save({ ...result(['Dadi'], 3, 1, 1), members: [member('Dadi', { classes: ['tank'] })] });
    expect(store.classesOf(ids['Dadi']!)).toEqual(every);
    db.prepare("UPDATE accounts SET admin = 0 WHERE nick = 'Dadi'").run();
    expect(store.stats(ids['Dadi']!).classes).toEqual(['tank']);
  });

  it('adds the Klasy to a database from before them, keeping what is there', () => {
    store.save({ ...result(['Lomdi'], 9, 1, 1), members: [member('Lomdi', { feats: ['onions'] })] });
    db.exec('ALTER TABLE fale_stats DROP COLUMN classes');
    const again = createFaleStore(db);
    expect(again.stats(ids['Lomdi']!)).toMatchObject({ matches: 1, feats: ['onions'], classes: [] });
  });
});

describe('the summary of a Mecz (§1.1)', () => {
  it('names her best Ulepszenie and writes times shortly', () => {
    expect(bestUpgrade({})).toBeNull();
    expect(bestUpgrade({ far: 3, red: 2, fragile: 1 })).toBe('Czerwień II');
    expect(bestUpgrade({ far: 1, mask: 1 })).toBe('Przez maskę');
    expect(formatTime(754_000)).toBe('12:34');
    expect(formatTime(3_723_000)).toBe('1:02:03');
  });
});

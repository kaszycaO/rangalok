import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../server/db';
import { createExpeditionStore, type ExpeditionStore, type RunTeamResult } from '../server/expedition';
import { createTallyStore, runNumbersVersion } from '../server/tally';
import { achievement } from '../src/core/achievements';
import { runFeats, type RunFeat } from '../src/sim/expedition/records';
import type { LootId } from '../src/sim/expedition/finds';
import { RunTally, tallyReport, type TallyRun } from '../src/sim/expedition/tally';
import { strike, loseHearts } from '../src/sim/expedition/combat';
import { travel } from '../src/sim/expedition/run';
import type { Run } from '../src/sim/expedition/state';
import { createWarden } from '../src/sim/expedition/wardens';
import { characterItem } from '../src/sim/looks';
import { rewardLines, runAchievements, runRewards } from '../src/wyprawa/rewards';
import { foeAt, started as createTestRun } from './expedition-kit';

const MINUTE = 60_000;
let db: DatabaseSync;
let store: ExpeditionStore;
const ids: Record<string, number> = {};
let at = 0;

beforeEach(() => {
  db = openDatabase(':memory:');
  for (const nick of ['Lomdi', 'Chotu', 'Dadi']) {
    ids[nick] = Number(db.prepare("INSERT INTO accounts (nick, nick_key, password, created_at) VALUES (?, ?, 'x', 0)").run(nick, nick.toLowerCase()).lastInsertRowid);
  }
  store = createExpeditionStore(db);
});

const result = (nicks: string[], completed: number, minutes: number, extra: Partial<RunTeamResult> & { feats?: RunFeat[]; left?: number | null } = {}): RunTeamResult => {
  const { feats = [], left = null, ...rest } = extra;
  return {
    completed,
    reached: minutes * MINUTE,
    won: false,
    time: (minutes + 1) * MINUTE,
    beaten: 100,
    at: at++,
    members: nicks.map((nick) => ({ id: ids[nick]!, nick, kills: 10, revives: 1, downs: 2, left, feats, classes: [], bread: 0 })),
    ...rest,
  };
};

describe('the Ranking of the Wyprawa', () => {
  it('puts the most Krainy first, then the shorter time to the last of them', () => {
    store.save(result(['Lomdi'], 3, 20));
    store.save(result(['Chotu'], 3, 15));
    const standing = store.save(result(['Dadi'], 5, 40));
    expect(standing).toEqual({ fastest: null, farthest: { place: 1, betterThan: 100 } });
    const { top, mine } = store.ranking(1, 'farthest', ids['Lomdi']!);
    expect(top.map(({ nicks, completed }) => [nicks[0], completed])).toEqual([['Dadi', 5], ['Chotu', 3], ['Lomdi', 3]]);
    expect(mine).toMatchObject({ place: 3, time: 20 * MINUTE, beaten: 100, won: false });
    expect(store.ranking(2, 'farthest', null).top).toEqual([]);
  });

  it('counts only a victory in the first Pętla as the fastest', () => {
    expect(store.save(result(['Lomdi'], 4, 20)).fastest).toBeNull();
    expect(store.save(result(['Lomdi'], 8, 40, { won: true })).fastest).toBeNull();
    store.save(result(['Chotu'], 4, 22, { won: true }));
    expect(store.save(result(['Lomdi'], 4, 25, { won: true })).fastest).toEqual({ place: 2, betterThan: 0 });
    expect(store.ranking(1, 'fastest', null).top.map(({ nicks, time }) => [nicks[0], time / MINUTE])).toEqual([['Chotu', 23], ['Lomdi', 26]]);
  });

  it('keeps one entry of a team, its best, and none of a Wyprawa without a Kraina', () => {
    store.save(result(['Lomdi', 'Chotu'], 2, 12));
    store.save(result(['Chotu', 'Lomdi'], 4, 20));
    expect(store.save(result(['Dadi', 'Chotu'], 0, 0))).toEqual({ fastest: null, farthest: null });
    const { top } = store.ranking(2, 'farthest', null);
    expect(top).toHaveLength(1);
    expect(top[0]!.completed).toBe(4);
  });

  it('saves times counted in steps of 1000/60 ms', () => {
    expect(() => store.save(result(['Lomdi'], 1, 0, { time: (1000 / 60) * 7, reached: (1000 / 60) * 5 }))).not.toThrow();
  });

  it('adds up her statistics and keeps what she has proven', () => {
    expect(store.stats(ids['Lomdi']!)).toEqual({ runs: 0, wins: 0, kills: 0, revives: 0, downs: 0, farthest: 0, fastest: null, feats: [] });
    store.save(result(['Lomdi'], 4, 24, { won: true, feats: ['firstLand', 'audience'] }));
    store.save(result(['Lomdi'], 4, 20, { won: true, feats: ['firstLand'] }));
    store.save(result(['Lomdi'], 6, 40));
    // Gone before the victory: it is not hers.
    store.save(result(['Lomdi', 'Chotu'], 4, 10, { won: true, left: 2 }));
    expect(store.stats(ids['Lomdi']!)).toEqual({ runs: 4, wins: 2, kills: 40, revives: 4, downs: 8, farthest: 6, fastest: 21 * MINUTE, feats: ['firstLand', 'audience'] });
  });
});

describe('what a Wyprawa proves', () => {
  const won = (change: (run: Run) => void = () => {}): RunFeat[] => {
    const run = createTestRun();
    Object.assign(run, { completed: 4, won: true, time: 30 * MINUTE });
    change(run);
    return runFeats(run, 0);
  };

  it('proves each Osiągnięcie by its own rule', () => {
    expect(runFeats(createTestRun(), 0)).toEqual([]);
    expect(won()).toEqual(['firstLand', 'audience', 'solo']);
    expect(won((run) => (run.time = 24.9 * MINUTE))).toContain('express');
    expect(won((run) => (run.completed = 8))).toContain('secondLap');
    expect(won((run) => (run.players[0]!.curses = { magnet: 2, debt: 1 }))).toContain('cursed');
    expect(won((run) => (run.players[0]!.finds = { sharp: 12, far: 8 }))).toContain('collection');
    expect(won((run) => (run.met = ['collector']))).toEqual(expect.arrayContaining(['taxReturn', 'taxman']));
    expect(won((run) => Object.assign(run, { met: ['collector'], robbed: true }))).not.toContain('taxReturn');
  });

  it('gives who left only the Krainy she walked through', () => {
    expect(won((run) => (run.players[0]!.left = 1))).toEqual(['firstLand']);
    expect(won((run) => (run.players[0]!.left = 0))).toEqual([]);
  });

  it('brings Osiągnięcia and the two characters to her account once', () => {
    const feats: RunFeat[] = ['firstLand', 'audience', 'taxman'];
    expect(runAchievements(feats).map((id) => achievement(id).title)).toEqual(['Pierwsza podróż', 'Audiencja u Rani']);
    expect(runRewards({ feats }, () => false).map(({ item }) => item)).toEqual([characterItem('collector'), characterItem('commander')]);
    expect(runRewards({ feats }, (item) => item === characterItem('collector')).map(({ item }) => item)).toEqual([characterItem('commander')]);
    expect(rewardLines(feats).map(({ title }) => title)).toEqual(['Poborca Barw', 'Komendant Straży', 'Pierwsza podróż', 'Audiencja u Rani']);
  });
});

describe('anonymous numbers for the balance', () => {
  it('counts where and by whom she fell, and what she took', () => {
    const run = createTestRun();
    const tally = new RunTally(run);
    const step = (work: () => void): void => {
      run.events = [];
      work();
      tally.add(run);
    };
    const first = run.land.id;
    step(() => run.events.push({ type: 'taken', player: 0, loot: 'sharp', curse: null }));
    step(() => loseHearts(run, run.players[0]!, 0, 'vampling'));
    run.time = 6 * MINUTE;
    step(() => travel(run));
    expect(run.reached).toBe(6 * MINUTE);
    const second = run.land.id;
    run.players[0]!.hearts = 0.5;
    step(() => loseHearts(run, run.players[0]!, 0, 'mother'));
    const made = tally.result(run);
    expect(made).toMatchObject({ completed: 1, land: second, minutes: 6, path: [{ land: first, minute: 0 }, { land: second, minute: 6 }] });
    expect(made.players[0]).toMatchObject({ hits: { vampling: 1, mother: 1 }, fell: [{ land: second, completed: 1, by: 'mother' }], taken: { sharp: 1 } });

    const tallies = createTallyStore(db);
    tallies.begin(runNumbersVersion(), 1);
    tallies.save(runNumbersVersion(), made, Date.UTC(2026, 11, 25));
    const { runs } = tallies.read();
    expect(runs).toEqual([{ ...made, version: runNumbersVersion(), week: '2026-12-21' }]);
    expect(JSON.stringify(runs)).not.toContain(run.players[0]!.nick);
    const report = tallyReport(runs);
    expect(report).toMatchObject({ runs: 1, wins: 0, completed: 1, loot: [{ loot: 'sharp', taken: 1, perRun: 1 }] });
    expect(report.sources[0]).toEqual({ by: 'mother', hits: 1, downs: 1 });
    // A Kraina walked twice counts twice.
    expect(report.lands.reduce((sum, { entered }) => sum + entered, 0)).toBe(2);
  });

  it('writes down every Strażnik fight: when the Posąg was woken, what the team held, how long it took', () => {
    const run = createTestRun(2);
    const tally = new RunTally(run);
    const step = (work: () => void): void => {
      run.events = [];
      work();
      tally.add(run);
    };
    run.players[0]!.finds = { sharp: 2 };
    run.players[0]!.arms.slots = ['breath', 'knife'];
    run.time = 2.5 * MINUTE;
    step(() => run.events.push({ type: 'woken', player: 0, wardens: ['vladimir'] }));
    step(() => run.events.push({ type: 'downed', player: 1 }));
    run.time += 45_000;
    step(() => run.events.push({ type: 'beaten', warden: 'vladimir', by: 0 }));
    step(() => run.events.push({ type: 'downed', player: 1 }));
    run.time = 6 * MINUTE;
    step(() => travel(run));
    run.time = 7 * MINUTE;
    const [granny, commander] = [createWarden(run, 'granny', 200, 200, [['rest', 100]]), createWarden(run, 'commander', 300, 200, [['rest', 100]])];
    step(() => run.events.push({ type: 'woken', player: 1, wardens: ['granny', 'commander'] }));
    run.foes = run.foes.filter((foe) => foe !== granny);
    step(() => run.events.push({ type: 'beaten', warden: 'granny', by: 0 }));
    commander.life = commander.mostLife / 2;
    const lifeLeft = Math.round((50 * commander.mostLife) / (granny.mostLife + commander.mostLife)) / 100;
    const made = tally.result(run);
    expect(made.fights).toEqual([
      { wardens: ['vladimir'], land: made.path[0]!.land, completed: 0, minute: 2, after: 2.5, standing: 2, held: 1.5, seconds: 45, downs: 1, lifeLeft: 0 },
      { wardens: ['granny', 'commander'], land: made.path[1]!.land, completed: 1, minute: 8, after: 1, standing: 2, held: 1.5, seconds: null, downs: 0, lifeLeft },
    ]);
    // Each who stood there, with what she held, and how she did in it.
    expect(made.players[0]!.sets).toMatchObject([
      { fight: 0, things: { sharp: 2, breath: 1, knife: 1 }, downs: 0 },
      { fight: 1, things: { sharp: 2, breath: 1, knife: 1 }, downs: 0 },
    ]);
    expect(made.players[1]!.sets).toMatchObject([{ fight: 0, things: { breath: 1 }, downs: 1 }, { fight: 1, downs: 0 }]);
    const report = tallyReport([made, { ...made, fights: undefined }]);
    expect(report.fights).toEqual([
      { wardens: 'vladimir', fights: 1, won: 1, after: 2.5, held: 1.5, seconds: 45, downs: 1, ended: 0, lifeLeft: null },
      { wardens: 'granny+commander', fights: 1, won: 0, after: 1, held: 1.5, seconds: 0, downs: 0, ended: 1, lifeLeft },
    ]);
  });

  it('counts what each player took from the vampires, by what, and in which fight', () => {
    const run = createTestRun();
    const tally = new RunTally(run);
    const foe = foeAt(run, 'vampire', 60);
    foe.life = foe.mostLife = 100;
    strike(run, foe, 0, { damage: 30, kind: 'plain', with: 'knife' });
    run.events = [{ type: 'woken', player: 0, wardens: ['vladimir'] }];
    tally.add(run);
    strike(run, foe, 0, { damage: 20, kind: 'plain', with: 'stake' });
    // Only the life that was left counts.
    strike(run, foe, 0, { damage: 500, kind: 'stomp', with: 'stomp' });
    const [player] = tally.result(run).players;
    expect(player).toMatchObject({ dealt: { knife: 30, stake: 20, stomp: 50 }, sets: [{ fight: 0, dealt: 70, kills: 1 }] });
  });

  it('rounds what the Ranking has exactly, so that a record does not lead to its nicks', () => {
    const run = createTestRun();
    Object.assign(run, { time: 12.4 * MINUTE, beaten: 187 });
    run.players[0]!.kills = 143;
    expect(new RunTally(run).result(run)).toMatchObject({ minutes: 12, beaten: 175, players: [{ kills: 150 }] });
  });

  it('puts a thing next to players without it only after as many Krainy, in a team as big', () => {
    const base = new RunTally(createTestRun()).result(createTestRun());
    /** One player alone, one fight. */
    const fought = (completed: number, held: LootId[], won: boolean, downs = 0): TallyRun => ({
      ...base,
      fights: [{ wardens: ['vladimir'], land: 'x', completed, minute: 1, after: 1, standing: 1, held: held.length, seconds: won ? 30 : null, downs }],
      players: [{ ...base.players[0]!, sets: [{ fight: 0, things: Object.fromEntries(held.map((id) => [id, 1])), hits: 1, downs, kills: 0, dealt: 100 }] }],
    });
    const runs = [
      fought(0, ['sharp'], true), fought(0, ['sharp', 'far'], false, 1), fought(0, [], false, 1), fought(0, ['far'], false, 1),
      // Far on everyone holds it: nobody to compare with.
      fought(3, ['sharp', 'far'], true),
      fought(3, ['sharp', 'far'], true),
    ];
    const { things, pairs } = tallyReport(runs);
    expect(things.find(({ things: [id] }) => id === 'sharp')).toMatchObject({ fights: 4, compared: 2, with: { won: 0.5, downs: 0.5 }, without: { won: 0, downs: 1 } });
    expect(pairs).toMatchObject([{ things: ['sharp', 'far'], fights: 3, compared: 1, with: { won: 0 } }]);
    expect(pairs[0]!.without!.won).toBeCloseTo(1 / 3);
  });

  it('keeps one that was stopped, out of every average', () => {
    const run = createTestRun();
    run.time = 5 * MINUTE;
    const made = new RunTally(run).result(run, 'restart');
    expect(made.stopped).toBe('restart');
    expect(tallyReport([made])).toMatchObject({ runs: 0, stopped: { error: 0, restart: 1 }, classes: [], lands: [] });
  });
});

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createBalanceStore, FALE_NUMBERS, numbersVersion, weekOf } from '../server/balance';
import { openDatabase } from '../server/db';
import * as gameplay from '../src/config/gameplay';
import { MATCH } from '../src/config/gameplay';
import { balanceReport, BalanceTally, type BalanceMatch, type BalancePlayer } from '../src/sim/balance';
import type { ClassId } from '../src/sim/classes';
import { createMatch, stepMatch } from '../src/sim/match';
import { NO_INPUT } from '../src/sim/player';
import { createVampire, type WaveVampireType } from '../src/sim/vampire';
import { parseWaves, waveSize } from '../src/sim/waves';
import { drawn } from './drawn';

const WAVES = parseWaves(JSON.parse(readFileSync('public/waves/waves.json', 'utf8')) as unknown);

const player = (classId: ClassId, extra: Partial<BalancePlayer> = {}): BalancePlayer => ({
  classId, left: null, hits: [], drained: 0, downs: 0, outs: 0, revives: 0, kills: 0, breaths: 0, breathHits: 0, earned: 0, bought: { garlic: 0, onion: 0, soup: 0 }, gambles: 0, upgrades: {}, ...extra,
});
const match = (reached: number, players: BalancePlayer[]): BalanceMatch => ({ district: 'bazar', wave: reached - 1, reached, minutes: 5, players });

describe('the numbers for balance (§18)', () => {
  it('counts who hit whom in which Fala, and what it cost', () => {
    const made = createMatch({ district: drawn(['##########', '#........#', '#S.......#', '##########']), waves: WAVES, seed: 1, nicks: ['Lomdi'], classes: ['tank'] });
    const tally = new BalanceTally(1);
    const one = made.players[0]!;
    const step = (): void => {
      stepMatch(made, [NO_INPUT]);
      tally.add(made.wave, made.events);
    };
    while (made.phase !== 'break') step();
    // Nobody comes by themselves: the bites are put on her one by one.
    made.phaseLeft = Infinity;
    made.wave = 4;
    for (let bite = 0; bite < 6; bite++) {
      const { x, y } = one.mover.body;
      made.vampires = [createVampire(made.nextId++, bite === 0 ? 'guardVampire' : 'vampling', x, y, 1, 0)];
      made.vampires[0]!.emergeLeft = 0;
      one.invulnerableLeft = 0;
      step();
    }
    expect(made.phase).toBe('over');
    expect(tally.result(made, 3)).toMatchObject({
      wave: 3,
      reached: 4,
      minutes: Math.round(made.time / 60_000),
      players: [{
        classId: 'tank',
        downs: 1,
        hits: [
          { wave: 4, by: 'guardVampire', garlic: 1, hearts: 0, downs: 0 },
          { wave: 4, by: 'vampling', garlic: 0, hearts: 5, downs: 1 },
        ],
      }],
    });
  });

  it('keeps who came in a Fala bossa, how long the fight took and its Powalenia', () => {
    const tally = new BalanceTally(1);
    tally.add(9, [{ type: 'spawned', id: 4, vampire: 'vampling' }]);
    tally.add(10, [{ type: 'spawned', id: 5, vampire: 'boss', boss: 'granny' }]);
    for (let step = 0; step < 2000 / MATCH.stepMs; step++) tally.add(10, []);
    tally.add(10, [{ type: 'hurt', player: 0, lost: 'heart', by: 'granny' }, { type: 'downed', player: 0 }]);
    tally.add(10, [{ type: 'defeated', id: 5, by: 0, brushes: 20, points: 100 }]);
    tally.add(20, [{ type: 'spawned', id: 9, vampire: 'boss', boss: 'collector' }]);
    const made = createMatch({ district: drawn(['##########', '#........#', '#S.......#', '##########']), waves: WAVES, seed: 1, nicks: ['Lomdi'] });
    made.wave = 20;
    const { bosses } = tally.result(made, 19)!;
    expect(bosses).toEqual([{ wave: 10, boss: 'granny', seconds: 2, downs: 1 }, { wave: 20, boss: 'collector', seconds: null, downs: 0 }]);
    expect(balanceReport([{ ...match(20, [player('basic' as ClassId)]), bosses: bosses! }]).bosses).toContainEqual({ boss: 'granny', fights: 1, won: 1, seconds: 2, downs: 1 });
  });

  it('tells the breaths that hit from those that missed', () => {
    const made = createMatch({ district: drawn(['####################', '#..................#', '#S.................#', '####################']), waves: WAVES, seed: 1, nicks: ['Lomdi'] });
    const one = made.players[0]!;
    while (made.phase !== 'break') stepMatch(made, [NO_INPUT]);
    made.phaseLeft = Infinity;
    one.invulnerableLeft = Infinity;
    /** A whole breath, with these vampires just in front of her, and its cooldown. */
    const breathe = (phase: 'break' | 'wave', types: WaveVampireType[]): void => {
      made.vampires = types.map((type) => createVampire(made.nextId++, type, one.mover.body.x + 24, one.mover.body.y, 0, 0));
      for (const vampire of made.vampires) vampire.emergeLeft = 0;
      made.phase = phase;
      stepMatch(made, [{ ...NO_INPUT, breath: true }]);
      made.phase = 'break';
      for (let step = 0; step < 5000 / MATCH.stepMs; step++) stepMatch(made, [NO_INPUT]);
    };
    made.size = waveSize(WAVES[0]!, 1);
    made.queue = ['vampling'];
    made.spawnLeft = Infinity;
    breathe('break', []);
    expect(one.aim).toMatchObject({ breaths: 0, hits: 0 });
    breathe('wave', []);
    expect(one.aim).toMatchObject({ breaths: 1, hits: 0 });
    // Two at once are one breath that hit; the armour of a guard counts too.
    breathe('wave', ['vampling', 'vampling']);
    expect(one.aim).toMatchObject({ breaths: 2, hits: 1 });
    breathe('wave', ['guardVampire']);
    expect(one.aim).toMatchObject({ breaths: 3, hits: 2 });
    // The mask of Służby keeps it out.
    breathe('wave', ['specialVampire']);
    expect(one.aim).toMatchObject({ breaths: 4, hits: 2 });
    expect(new BalanceTally(1).result({ ...made, wave: 1 }, 0)!.players[0]).toMatchObject({ breaths: 4, breathHits: 2 });
  });

  it('reports for one Fala played, so a longer match does not look like a harder one', () => {
    const bites = (wave: number, count: number) => ({ wave, by: 'vampling' as const, garlic: 0, hearts: count, downs: 1 });
    const report = balanceReport([
      match(4, [player('tank', { hits: [bites(1, 2), bites(4, 6)], downs: 2, breaths: 30, breathHits: 10 }), player('medic', { left: 2, hits: [bites(2, 1)], downs: 1 })]),
      match(6, [player('tank', { hits: [{ wave: 6, by: 'izabela', garlic: 1, hearts: 1, downs: 1 }], downs: 1, breaths: 10, breathHits: 10 })]),
    ]);
    expect(report).toMatchObject({ matches: 2, players: 3 });
    expect(report.classes).toMatchObject([
      // Nobody who stayed: no Fala to speak of.
      { classId: 'medic', players: 1, left: 1, wave: null, hits: 0.5, downs: 0.5, accuracy: null },
      { classId: 'tank', players: 2, left: 0, wave: 4, hits: 1, downs: 0.3, breaths: 4, accuracy: 0.5 },
    ]);
    expect(report.sources).toEqual([
      { by: 'vampling', hits: 9, downs: 3, classes: { medic: 0.5, tank: 0.8 } },
      { by: 'izabela', hits: 2, downs: 1, classes: { medic: 0, tank: 0.2 } },
    ]);
    expect(report.waves.map(({ wave, reached, ended, hits }) => [wave, reached, ended, hits])).toEqual([
      [1, 2, 0, 2 / 3], [2, 2, 0, 1 / 3], [3, 2, 0, 0], [4, 2, 1, 3], [5, 1, 0, 0], [6, 1, 1, 2],
    ]);
    expect(balanceReport([])).toEqual({ bosses: [], matches: 0, stopped: { error: 0, restart: 0 }, players: 0, classes: [], sources: [], waves: [] });
  });

  it('keeps matches by the numbers of the game and the week only', () => {
    expect(weekOf(Date.UTC(2026, 11, 20, 23, 59))).toBe('2026-12-14');
    expect(weekOf(Date.UTC(2026, 11, 14))).toBe('2026-12-14');
    const version = numbersVersion(WAVES);
    expect(version).toBe(numbersVersion(WAVES));
    expect(version).not.toBe(numbersVersion(WAVES.slice(1)));
    const store = createBalanceStore(openDatabase(':memory:'));
    store.begin('old', 1);
    store.begin(version, 2);
    store.begin('old', 3);
    const saved = match(2, [player('tank'), player('medic')]);
    store.save(version, saved, Date.UTC(2026, 11, 16));
    const { versions, matches } = store.read();
    expect(versions).toEqual([{ id: version, since: 2 }, { id: 'old', since: 1 }]);
    expect(matches).toMatchObject([{ version, week: '2026-12-14', reached: 2 }]);
    expect(matches[0]!.players.map(({ classId }) => classId).sort()).toEqual(['medic', 'tank']);
  });

  it('starts a new version for the numbers a Mecz is played with, not for those of the story', () => {
    const version = numbersVersion(WAVES);
    expect(numbersVersion(WAVES, { ...gameplay, NIGHT: { ...gameplay.NIGHT, radius: 1 } } as unknown as typeof gameplay)).toBe(version);
    expect(numbersVersion(WAVES, { ...gameplay, SHOP: { ...gameplay.SHOP, onion: 1 } } as unknown as typeof gameplay)).not.toBe(version);

    // Everything the simulation takes from the config, itself or through what it imports.
    const seen = new Set<string>();
    const used = new Set<string>();
    const follow = (file: string): void => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [, names = '', from = ''] of readFileSync(file, 'utf8').matchAll(/^(?:import|export) (?!type )(?:([^;]*?) from )?'(\.[^']+)'/gm)) {
        const path = resolve(dirname(file), from.endsWith('.ts') ? from : `${from}.ts`);
        if (path.endsWith('config/gameplay.ts')) {
          for (const name of names.replace(/[{}]/g, '').split(',').map((one) => one.trim())) if (name && !name.startsWith('type ')) used.add(name);
        } else if (existsSync(path)) follow(path);
      }
    };
    follow(resolve('src/sim/match.ts'));
    expect([...used].sort()).toEqual([...FALE_NUMBERS].sort());
  });

  it('moves matches kept under an old version to the one of the same numbers', () => {
    const db = openDatabase(':memory:');
    const before = createBalanceStore(db);
    before.begin('ff135486', 5);
    before.begin('dac12739', 9);
    before.begin('other', 7);
    before.save('ff135486', match(2, [player('tank')]), 0);
    before.save('other', match(3, [player('tank')]), 0);
    createBalanceStore(db);
    const { versions, matches } = createBalanceStore(db).read();
    expect(versions).toEqual([{ id: 'other', since: 7 }, { id: expect.any(String), since: 5 }]);
    expect(matches.map(({ version, reached }) => [version, reached]).sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual([[versions[1]!.id, 2], ['other', 3]]);
    expect(versions[1]!.id).not.toMatch(/ff135486|dac12739/);
  });
});

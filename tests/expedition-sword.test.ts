import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../server/db';
import { createExpeditionStore } from '../server/expedition';
import { createFaleStore } from '../server/fale';
import { ExpeditionContest } from '../server/expeditionContest';
import { createTallyStore } from '../server/tally';
import { BLOCK, FIND_EFFECTS, RUN_CLASSES, RUN_STOMP, WEAPONS } from '../src/config/expedition';
import { CLASS_UNLOCKS, MATCH, TILE } from '../src/config/gameplay';
import { runTraits } from '../src/fale/classScreen';
import type { Threat as BossThreat } from '../src/sim/bossAttacks';
import { CLASS_IDS, classIn } from '../src/sim/classes';
import { hurt, strike } from '../src/sim/expedition/combat';
import type { Foe, FoeType } from '../src/sim/expedition/foes';
import { giveLoot } from '../src/sim/expedition/loot';
import { classesEarned, resultOf } from '../src/sim/expedition/result';
import type { Run, RunHitSource } from '../src/sim/expedition/state';
import { RunReceiver, RunSender, sharedOf } from '../src/sim/expedition/wire';
import { InputQueue } from '../src/sim/inputs';
import { characterData, isGuarding, NO_INPUT, type PlayerInput } from '../src/sim/player';
import { Predictor } from '../src/sim/prediction';
import { packInput, parseClientMessage } from '../src/sim/protocol';
import { rewardLines } from '../src/wyprawa/rewards';
import { foeAt, LAND, play, seconds, started } from './expedition-kit';

/** A Szermierz, or with `classId` somebody else who has just found the Miecz. */
function swordsman(players = 1): Run {
  return started(players, { classes: ['fencer', 'basic'] });
}
function found(): Run {
  const run = started();
  giveLoot(run, 0, 'sword');
  run.players[0]!.arms.active = 1;
  return run;
}
const sturdy = (run: Run, dx: number, type: FoeType = 'vampire'): Foe => {
  const foe = foeAt(run, type, dx);
  foe.life = foe.mostLife = 10_000;
  return foe;
};
const has = (events: Run['events'], type: Run['events'][number]['type']): boolean => events.some((event) => event.type === type);
const count = (events: Run['events'], type: Run['events'][number]['type']): number => events.filter((event) => event.type === type).length;
const bites = (run: Run): number => run.players[0]!.maxHearts - run.players[0]!.hearts;
function thrown(run: Run, kind: BossThreat['kind'], owner: number, source: RunHitSource = 'folder'): void {
  const { x, y } = run.players[0]!.mover.body;
  run.threats.push({ id: run.nextId++, kind, owner, source, x, y: y - (kind === 'wave' ? 6 : 14), velocityX: 0, velocityY: 0, gravity: 0, width: 12, height: 12, left: 5000, wait: 0 });
}

describe('Miecz dwuręczny', () => {
  it('cuts everyone in front of her at once, nobody behind or farther than 2 tiles', () => {
    const run = found();
    const front = [20, 30].map((dx) => sturdy(run, dx));
    const [behind, far] = [sturdy(run, -30), sturdy(run, 2 * TILE + 25)];
    play(run, 1, { breath: true });
    for (const foe of front) expect(foe.mostLife - foe.life).toBeCloseTo(WEAPONS.sword.damage);
    for (const foe of [behind, far]) expect(foe.life).toBe(foe.mostLife);
    expect(run.players[0]!.dealt.sword).toBeCloseTo(2 * WEAPONS.sword.damage);
  });

  it('hurts whoever meets the blade on its way down, once in a cut, and nobody after it', () => {
    for (const [after, hit] of [[4, true], [seconds(WEAPONS.sword.swing / 1000) + 2, false]] as const) {
      const run = found();
      const foe = sturdy(run, 120);
      const near = sturdy(run, 20);
      play(run, 1, { breath: true });
      play(run, after - 1);
      foe.body.x = run.players[0]!.mover.body.x + 25;
      play(run, 5);
      expect(foe.mostLife - foe.life).toBeCloseTo(hit ? WEAPONS.sword.damage : 0);
      expect(near.mostLife - near.life).toBeCloseTo(WEAPONS.sword.damage);
    }
  });

  it('hits a vampire where her page still shows it, and stops with the Blok or the Zmień', () => {
    for (const lag of [0, 2]) {
      const run = found();
      run.players[0]!.lag = lag;
      const foe = sturdy(run, 30);
      play(run, 12);
      foe.body.x += 40;
      play(run, 4);
      play(run, 1, { breath: true });
      expect(foe.life < foe.mostLife).toBe(lag > 0);
    }
    for (const input of [{ block: true }, { swap: true }]) {
      const run = found();
      const foe = sturdy(run, 120);
      play(run, 1, { breath: true });
      play(run, 1, input);
      foe.body.x = run.players[0]!.mover.body.x + 25;
      play(run, 3);
      expect(foe.life).toBe(foe.mostLife);
    }
  });

  it('held down cuts every 0.6 s', () => {
    const run = found();
    sturdy(run, 20);
    const steps = seconds(3);
    expect(count(play(run, steps, { breath: true }), 'used')).toBe(Math.ceil((steps * MATCH.stepMs) / WEAPONS.sword.cooldown));
  });

  it('reaches farther with Dalej, and cuts harder with Seria and the Złoty ząbek', () => {
    const far = found();
    const foe = sturdy(far, 2 * TILE + 16);
    play(far, 1, { breath: true });
    expect(foe.life).toBe(foe.mostLife);
    for (let copy = 0; copy < 5; copy++) giveLoot(far, 0, 'far');
    play(far, seconds(0.7), { breath: true });
    expect(foe.life).toBeLessThan(foe.mostLife);

    const hard = found();
    giveLoot(hard, 0, 'series');
    const hit = sturdy(hard, 20);
    play(hard, 1, { breath: true });
    expect(hit.mostLife - hit.life).toBeCloseTo(WEAPONS.sword.damage * (1 + FIND_EFFECTS.series.extra));

    const golden = found();
    giveLoot(golden, 0, 'tooth');
    golden.players[0]!.attacks = FIND_EFFECTS.tooth.every - 1;
    const bled = sturdy(golden, 20);
    play(golden, 1, { breath: true });
    expect(bled.mostLife - bled.life).toBeCloseTo(WEAPONS.sword.damage * FIND_EFFECTS.tooth.times);
  });
});

describe('Blok', () => {
  it('stops the touch and stuns whoever bit, for as long as Kołki; without it she is hurt', () => {
    for (const block of [false, true]) {
      const run = found();
      const foe = sturdy(run, 4);
      const events = play(run, 1, { block });
      expect(has(events, 'parried')).toBe(block);
      expect(bites(run)).toBe(block ? 0 : 0.5);
      expect(foe.stunLeft).toBe(block ? RUN_STOMP.stun : 0);
      // And it does not bite before it comes round, the Blok long over.
      if (block) expect(has(play(run, seconds(RUN_STOMP.stun / 1000) - 2), 'hurt')).toBe(false);
    }
  });

  it('lasts 0.4 s and is back 4 s after that; holding the button does not use it again', () => {
    const run = found();
    const arms = (): Run['players'][number]['arms'] => run.players[0]!.arms;
    let on = 0;
    for (let step = 0; step < seconds((BLOCK.time + BLOCK.cooldown) / 1000) + 60; step++) {
      play(run, 1, { block: true });
      if (isGuarding(arms())) on++;
    }
    expect(Math.abs(on * MATCH.stepMs - BLOCK.time)).toBeLessThan(MATCH.stepMs * 1.5);
    expect(arms().guardWait).toBe(0);
    play(run, 1);
    play(run, 1, { block: true });
    expect(isGuarding(arms())).toBe(true);
    play(run, seconds(BLOCK.time / 1000) + 2);
    expect(isGuarding(arms())).toBe(false);
    play(run, seconds(BLOCK.cooldown / 1000) - 10);
    play(run, 1, { block: true });
    expect(isGuarding(arms())).toBe(false);
  });

  it('stops what is thrown, and stuns who threw it; not the stamp, the wave, nor an attack around a Strażnik', () => {
    for (const kind of ['folder', 'brush', 'coin', 'yarn'] as const) {
      const run = found();
      const clerk = sturdy(run, 200, 'clerkVampire');
      thrown(run, kind, clerk.id);
      const events = play(run, 1, { block: true });
      expect(has(events, 'parried'), kind).toBe(true);
      expect(bites(run), kind).toBe(0);
      expect(run.threats.some((threat) => threat.kind === kind), kind).toBe(false);
      expect(clerk.stunLeft, kind).toBe(RUN_STOMP.stun);
    }
    for (const kind of ['stamp', 'wave'] as const) {
      const run = found();
      thrown(run, kind, -1);
      expect(has(play(run, 1, { block: true }), 'parried'), kind).toBe(false);
      expect(bites(run), kind).toBeGreaterThan(0);
    }
    const run = found();
    play(run, 1, { block: true });
    expect(hurt(run, run.players[0]!, 0, null, 'izabela')).toBe(true);
  });

  it('only takes the touch of a Strażnik away, for half a second', () => {
    const run = found();
    const boss = sturdy(run, 4);
    const brain = { move: 'dash', update: () => false, next: () => undefined, remaining: 1000, pattern: [] };
    Object.assign(boss, { type: 'boss', warden: { id: 'vladimir', brain, plate: 0, mostPlate: 0, stolen: [0], beatLeft: 0, phase: 0, ledge: null, alone: 0 } });
    play(run, 1, { block: true });
    expect(bites(run)).toBe(0);
    expect(boss.stunLeft).toBe(RUN_STOMP.wardenStun);
    expect(boss.restLeft).toBe(0);
  });

  it('is only for the Miecz in her hand, and not in the light or with a HeadCrasher', () => {
    const guards = (change: (run: Run) => void): boolean => {
      const run = found();
      change(run);
      play(run, 1, { block: true });
      return isGuarding(run.players[0]!.arms);
    };
    expect(guards(() => undefined)).toBe(true);
    expect(guards((run) => (run.players[0]!.arms.active = 0))).toBe(false);
    expect(guards((run) => (run.players[0]!.arms.blockedLeft = 500))).toBe(false);
    expect(guards((run) => giveLoot(run, 0, 'crasher'))).toBe(false);
  });

  it('she does not cut while it lasts, and changing the Broń ends it', () => {
    const run = found();
    expect(has(play(run, 10, { block: true, breath: true }), 'used')).toBe(false);
    play(run, 1, { swap: true });
    expect(run.players[0]!.arms.guardLeft).toBe(0);
  });

  it('her page foresees it just as the server has it, and the others see it', () => {
    const run = swordsman(2);
    const predictor = new Predictor(run.ways.grid);
    const player = run.players[0]!;
    predictor.reconcile(0, characterData(player), 1, 'standing', []);
    const script = (step: number): PlayerInput => ({ ...NO_INPUT, direction: step % 50 < 25 ? 1 : -1, breath: step % 90 > 40, block: step % 70 === 5, swap: step % 120 === 7 });
    for (let step = 1; step <= 400; step++) {
      predictor.step(step, script(step), false);
      play(run, 1, script(step));
      const { drift: _, ...own } = predictor.character!.arms!;
      expect(own).toMatchObject({ guardLeft: player.arms.guardLeft, guardWait: player.arms.guardWait, waits: player.arms.waits });
    }
    while (player.arms.guardWait > 0) play(run, 1);
    play(run, 1, { block: true });
    const seen = new RunReceiver(1, ['A', 'B']).read(new RunSender(1).packet(run, sharedOf(run), 0, [])).view.players;
    expect(seen.map(({ sword, guarding, state }) => [sword, guarding, state])).toEqual([[true, true, 'standing'], [false, false, 'standing']]);
  });

  it('its button reaches the server, also in an input folded into the next', () => {
    expect(parseClientMessage(JSON.stringify(packInput(7, { ...NO_INPUT, block: true })))).toMatchObject({ frame: 7, block: true });
    const queue = new InputQueue();
    queue.push(1, { ...NO_INPUT, block: true });
    for (let frame = 2; frame < 12; frame++) queue.push(frame, NO_INPUT);
    expect(queue.next().block).toBe(true);
  });
});

describe('the Szermierz', () => {
  it('starts with the Miecz in place of the breath and a heart more, only in a Wyprawa', () => {
    const [player] = swordsman().players;
    expect(player).toMatchObject({ hearts: 4, maxHearts: 4, arms: { slots: ['sword', null] } });
    expect(classIn('fencer', false)).toBe('basic');
    expect(CLASS_IDS.filter((id) => classIn(id, false) !== id)).toEqual(['fencer']);
    expect(runTraits('fencer').map(({ good, text }) => `${good ? '+' : '-'} ${text}`)).toEqual([
      '+ Na start Miecz dwuręczny zamiast oddechu',
      '+ Serca: 4 zamiast 3',
      '- −50% obrażeń wampirom 4 pola od ciebie i dalej',
    ]);
  });

  it('hits half as hard from 4 tiles away', () => {
    const { from, damage } = RUN_CLASSES.fencer.far;
    for (const [dx, part] of [[from - 20, 1], [from + 20, damage]] as const) {
      const run = swordsman();
      const foe = sturdy(run, dx);
      strike(run, foe, 0, { damage: 10, kind: 'plain', with: 'stake' });
      expect(foe.mostLife - foe.life).toBeCloseTo(10 * part);
    }
  });

  it('is earned with vampires beaten with the Kołki, the Ruchome too, and nothing else', () => {
    const run = started();
    const beat = (type: FoeType, blow: { kind: 'stomp' | 'plain'; with: 'stomp' | 'spikes' | 'knife' }): void => void strike(run, foeAt(run, type, 30), 0, { damage: 9999, ...blow });
    for (let at = 0; at < CLASS_UNLOCKS.fencer; at++) beat('vampire', { kind: 'plain', with: 'knife' });
    expect(resultOf(run).players[0]!.classes).toEqual([]);
    for (let at = 0; at < CLASS_UNLOCKS.fencer - 2; at++) beat('vampling', { kind: 'stomp', with: 'stomp' });
    beat('vampire', { kind: 'stomp', with: 'spikes' });
    expect(classesEarned(run.players[0]!)).toEqual([]);
    const child = foeAt(run, 'vampling', 30);
    child.parent = foeAt(run, 'mother', 90).id;
    strike(run, child, 0, { damage: 9999, kind: 'stomp', with: 'stomp' });
    expect(resultOf(run).players[0]!.classes).toEqual(['fencer']);
  });

  describe('on the server', () => {
    let db: DatabaseSync;
    beforeEach(() => {
      db = openDatabase(':memory:');
      for (const [id, nick] of [[1, 'Lomdi'], [2, 'Chotu']] as const) db.prepare("INSERT INTO accounts (id, nick, nick_key, password, created_at) VALUES (?, ?, ?, 'x', 0)").run(id, nick, nick.toLowerCase());
    });
    afterEach(() => db.close());

    const finish = (spiked: number): ReturnType<ExpeditionContest['finish']> => {
      const contest = new ExpeditionContest({ lands: [LAND], seed: 1, nicks: ['Lomdi', 'Chotu'], classes: ['basic', 'basic'], store: createExpeditionStore(db), tallies: createTallyStore(db), numbers: 'x', now: () => 1 });
      contest.run.players[0]!.spiked = spiked;
      return contest.finish([{ id: 1, nick: 'Lomdi' }, { id: 2, nick: 'Chotu' }], () => null);
    };
    const classes = (message: ReturnType<ExpeditionContest['finish']>): unknown => message?.type === 'runResult' && message.summary.players.map((player) => player.classes);

    it('is kept on the account with the Klasy of Fale, and shown as new once', () => {
      createFaleStore(db);
      db.prepare("INSERT INTO fale_stats (account_id, matches, classes) VALUES (1, 3, '[\"tank\"]')").run();
      expect(classes(finish(CLASS_UNLOCKS.fencer - 1))).toEqual([[], []]);
      expect(classes(finish(CLASS_UNLOCKS.fencer))).toEqual([['fencer'], []]);
      expect(classes(finish(CLASS_UNLOCKS.fencer))).toEqual([[], []]);
      expect(createFaleStore(db).stats(1)).toMatchObject({ matches: 3, classes: ['tank', 'fencer'] });
      expect(createFaleStore(db).classesOf(2)).toEqual([]);
    });

    it('comes also to an account that never played Fale', () => {
      finish(CLASS_UNLOCKS.fencer);
      expect(createFaleStore(db).stats(1)).toMatchObject({ matches: 0, classes: ['fencer'] });
    });
  });

  it('the summary tells of it', () => {
    expect(rewardLines([], ['fencer'])).toEqual([{ kind: 'feat', caption: 'NOWA KLASA', title: 'Szermierz', hint: 'Wybierzesz ją w Poczekalni.' }]);
  });
});

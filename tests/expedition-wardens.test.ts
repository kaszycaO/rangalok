import { describe, expect, it } from 'vitest';
import { EXPEDITION, GATES, WARDEN_RULES, WARDENS } from '../src/config/expedition';
import { BossBrain, type BossMove } from '../src/core/bossBrain';
import { strike } from '../src/sim/expedition/combat';
import { lootOf } from '../src/sim/expedition/finds';
import type { Foe } from '../src/sim/expedition/foes';
import { stepRun } from '../src/sim/expedition/run';
import { difficultyOf, lifeFactor, type Run } from '../src/sim/expedition/state';
import { STATUE_WARDENS, wakeStatue, type WardenId } from '../src/sim/expedition/wardens';
import { NO_INPUT } from '../src/sim/player';
import { drawnLand } from './drawnLand';
import { mute, play, seconds, started } from './expedition-kit';

/** The Posąg touched by the first player, who stands by it; this Strażnik comes out. */
function woken(id: WardenId, players = 1): { run: Run; boss: Foe } {
  const run = started(players);
  const statue = run.statue!;
  run.players.forEach(({ mover: { body } }, at) => Object.assign(body, { x: statue.x - 60 - at * 20, y: statue.y }));
  run.wardensLeft = [id];
  wakeStatue(run, 0);
  return { run, boss: run.foes[0]! };
}
/** Steps until it does this. */
function until(run: Run, boss: Foe, move: BossMove): Run['events'] {
  const events: Run['events'] = [];
  for (let at = 0; at < seconds(30) && boss.warden!.brain.move !== move; at++) {
    for (const player of run.players) player.hearts = player.maxHearts;
    stepRun(run, run.players.map(() => NO_INPUT));
    events.push(...run.events);
  }
  expect(boss.warden!.brain.move).toBe(move);
  return events;
}
const kill = (run: Run, boss: Foe): void => {
  boss.emergeLeft = 0;
  boss.shakenLeft = 0;
  boss.warden!.plate = 0;
  boss.life = 0.5;
  for (let at = 0; at < seconds(20) && boss.life > 0; at++) {
    for (const player of run.players) player.hearts = player.maxHearts;
    if (strike(run, boss, 0, { damage: 5, kind: 'plain', with: 'knife' }) !== 'defeated') stepRun(run, run.players.map(() => NO_INPUT));
  }
  stepRun(run, run.players.map(() => NO_INPUT));
};

describe('Posąg', () => {
  it('is woken with Interakcja, once, and its Strażnik comes out beside it', () => {
    const run = started();
    Object.assign(run.players[0]!.mover.body, { x: run.statue!.x, y: run.statue!.y });
    const events = play(run, 1, { interact: true });
    expect(events.find(({ type }) => type === 'woken')).toMatchObject({ player: 0 });
    expect(run.foes.filter(({ warden }) => warden)).toHaveLength(1);
    play(run, 5);
    play(run, 1, { interact: true });
    expect(run.foes.filter(({ warden }) => warden)).toHaveLength(1);
  });

  it('calls every Strażnik before any comes again', () => {
    const run = started();
    const met: WardenId[] = [];
    for (let at = 0; at < STATUE_WARDENS.length; at++) {
      run.statue!.state = 'idle';
      wakeStatue(run, 0);
      met.push(run.foes[0]!.warden!.id);
      run.foes = [];
    }
    expect(new Set(met)).toEqual(new Set(STATUE_WARDENS));
    expect(met).not.toContain('izabela');
  });

  it('beaten: everybody whole, a Rare or better thing each, and the Bramy open', () => {
    const { run, boss } = woken('vladimir', 3);
    run.players[1]!.hearts = 1;
    kill(run, boss);
    expect(run.statue!.state).toBe('beaten');
    expect(run.players.every(({ hearts, maxHearts }) => hearts === maxHearts)).toBe(true);
    expect(run.drops).toHaveLength(3);
    expect(run.drops.every(({ loot }) => lootOf(loot).quality !== 'common')).toBe(true);
    expect(run.gates.map(({ kind }) => kind)).toContain('onward');
    expect(run.players.every(({ brushes }) => brushes > 0)).toBe(true);
  });

  it('after the 4th Kraina opens the Brama to Rani Izabela too', () => {
    const { run, boss } = woken('masked');
    run.completed = EXPEDITION.stages - 1;
    kill(run, boss);
    expect(run.gates.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['onward', 'throne']));
  });

  it('opens the Nocny targ at least once in four Krainy', () => {
    const { run, boss } = woken('masked');
    run.sinceMarket = GATES.marketEvery - 1;
    kill(run, boss);
    expect(run.gates.map(({ kind }) => kind)).toContain('market');
    expect(run.sinceMarket).toBe(0);
  });

  it('may call two from the second Pętla', () => {
    const run = started();
    run.completed = EXPEDITION.stages;
    let most = 0;
    for (let at = 0; at < 30; at++) {
      run.statue!.state = 'idle';
      wakeStatue(run, 0);
      expect(new Set(run.foes.map(({ warden }) => warden!.id)).size).toBe(run.foes.length);
      most = Math.max(most, run.foes.length);
      run.foes = [];
    }
    expect(most).toBe(2);
  });
});

describe('Strażnicy Krain', () => {
  it('live longer against more players', () => {
    // Life is a whole number: within a few of it.
    expect(Math.abs(woken('granny', 4).boss.mostLife - woken('granny').boss.mostLife * (1 + 3 * WARDEN_RULES.perPlayer))).toBeLessThanOrEqual(3);
  });

  it('have less life in the first Krainy, and all of it from the third', () => {
    const lifeAfter = (completed: number): number => {
      const run = started();
      run.completed = completed;
      run.wardensLeft = ['vladimir'];
      wakeStatue(run, 0);
      return run.foes[0]!.mostLife / lifeFactor(difficultyOf(run));
    };
    const { life } = WARDENS.vladimir;
    // Life is a whole number: within 1 of it.
    [WARDEN_RULES.ease[0]!, WARDEN_RULES.ease[1]!, 1].forEach((ease, completed) => expect(Math.abs(lifeAfter(completed) - life * ease)).toBeLessThanOrEqual(1));
  });

  it('each goes through its whole pattern without a fault', () => {
    for (const id of STATUE_WARDENS) {
      const { run, boss } = woken(id, 2);
      const moves = new Set<BossMove>();
      for (let at = 0; at < seconds(25); at++) {
        for (const player of run.players) player.hearts = player.maxHearts;
        stepRun(run, run.players.map(() => NO_INPUT));
        moves.add(boss.warden!.brain.move);
      }
      expect(moves.size, id).toBe(new Set(boss.warden!.brain.pattern.map(([move]) => move)).size);
    }
  });

  it('the Komendant has to lose his armour first', () => {
    const { run, boss } = woken('commander');
    boss.emergeLeft = 0;
    const { plate } = boss.warden!;
    expect(plate).toBeGreaterThan(0);
    strike(run, boss, 0, { damage: 20, kind: 'plain', with: 'knife' });
    expect(boss.life).toBe(boss.mostLife);
    boss.warden!.plate = 1;
    strike(run, boss, 0, { damage: 20, kind: 'plain', with: 'knife' });
    strike(run, boss, 0, { damage: 20, kind: 'plain', with: 'knife' });
    expect(boss.life).toBeCloseTo(boss.mostLife - 20);
  });

  it('the Komendant comes down with two shockwaves', () => {
    const { run, boss } = woken('commander');
    until(run, boss, 'slam');
    expect(run.threats.filter(({ kind }) => kind === 'wave')).toHaveLength(2);
  });

  it('the shawl of the Prababcia lets nothing through', () => {
    const { run, boss } = woken('granny');
    until(run, boss, 'shawl');
    expect(strike(run, boss, 0, { damage: 20, kind: 'plain', with: 'knife' })).toBe('none');
  });

  it('the Prababcia calls Nietoperki, which go with her', () => {
    const { run, boss } = woken('granny');
    until(run, boss, 'call');
    expect(run.foes.filter(({ type, called }) => type === 'batling' && called).length).toBeGreaterThan(0);
    kill(run, boss);
    expect(run.foes).toHaveLength(0);
  });

  it('the Poborca pulls, takes Pędzle in place of a heart, and gives them back beaten', () => {
    const { run, boss } = woken('collector');
    const player = run.players[0]!;
    player.brushes = 100;
    until(run, boss, 'sack');
    play(run, 2);
    expect(player.arms.drift).not.toBe(0);
    player.mover.body.x = boss.body.x;
    player.mover.body.y = boss.body.y;
    player.invulnerableLeft = 0;
    const events = play(run, 3);
    expect(events.find(({ type }) => type === 'robbed')).toMatchObject({ brushes: 20 });
    expect(player.brushes).toBe(80);
    expect(player.hearts).toBe(player.maxHearts);
    expect(run.robbed).toBe(true);
    const before = player.brushes;
    kill(run, boss);
    expect(player.brushes).toBeGreaterThanOrEqual(before + 20);
  });

  it('his stamp gives time to walk off its mark', () => {
    const { run, boss } = woken('collector');
    until(run, boss, 'stamp');
    const [stamp] = run.threats.filter(({ kind }) => kind === 'stamp');
    expect(stamp!.wait).toBeGreaterThan(700);
  });

  it('none leaves the ledge of its Posąg, wherever the players run', () => {
    const rows = [...Array.from({ length: 14 }, () => '.'.repeat(120)), `${'.'.repeat(8)}S${'.'.repeat(51)}P${'.'.repeat(59)}`, `${'#'.repeat(45)}${'.'.repeat(5)}${'#'.repeat(34)}${'.'.repeat(5)}${'#'.repeat(31)}`, '.'.repeat(120), '#'.repeat(120), '#'.repeat(120)];
    for (const id of STATUE_WARDENS) {
      const run = started(1, { lands: [drawnLand(rows)] });
      const player = run.players[0]!;
      Object.assign(player.mover.body, { x: run.statue!.x, y: run.statue!.y });
      run.wardensLeft = [id];
      wakeStatue(run, 0);
      const boss = run.foes[0]!;
      for (let at = 0; at < seconds(40); at++) {
        player.hearts = player.maxHearts;
        // To and fro over both ends, never away for so long that it waits.
        const side = Math.floor(at / seconds(2)) % 4;
        Object.assign(player.mover.body, { x: side === 0 ? 40 * 16 : side === 2 ? 95 * 16 : run.statue!.x, y: 240 });
        stepRun(run, [NO_INPUT]);
        expect(boss.body.x, id).toBeGreaterThanOrEqual(50 * 16);
        expect(boss.body.x, id).toBeLessThanOrEqual(84 * 16);
        expect(boss.body.y, id).toBeLessThanOrEqual(240 + 1);
        expect(boss.flight, id).toBeNull();
      }
    }
  });

  it('with nobody on its ledge for 3 s nothing hurts it, until somebody comes back', () => {
    const { run, boss } = woken('masked');
    const player = run.players[0]!;
    const home = { x: player.mover.body.x, y: 240 };
    // Behind the Dziura at the right end of the Kraina.
    const away = { x: 110 * 16, y: 240 };
    boss.emergeLeft = 0;
    boss.warden!.brain = new BossBrain([['rest', 100]]);
    const hit = (): string => {
      boss.shakenLeft = 0;
      return strike(run, boss, 0, { damage: 5, kind: 'plain', with: 'knife' });
    };
    Object.assign(player.mover.body, away);
    play(run, seconds(2.8));
    expect(hit()).toBe('hurt');
    play(run, seconds(0.4));
    const { life } = boss;
    boss.burn = { stacks: 3, left: 5000, by: 0 };
    expect(hit()).toBe('none');
    play(run, seconds(2));
    expect(boss.life).toBe(life);
    Object.assign(player.mover.body, home);
    player.hearts = player.maxHearts;
    play(run, 1);
    expect(hit()).toBe('hurt');
  });

  it('Rani Izabela never comes out of a Posąg, but has a life of her own', () => {
    expect(WARDENS.izabela.life).toBeGreaterThan(WARDENS.vladimir.life * 2);
  });
});

describe('Bramy', () => {
  /** Bramy to two places, open; everybody stands. */
  function opened(players: number): Run {
    const run = started(players);
    run.statue!.state = 'beaten';
    run.gates = [
      { id: 501, kind: 'onward', x: 100, y: 240 },
      { id: 502, kind: 'market', x: 160, y: 240 },
    ];
    return run;
  }
  const votes = (run: Run, ...gates: (number | null)[]): void => gates.forEach((gate, at) => (run.players[at]!.vote = gate));

  it('all ready go at once', () => {
    const run = opened(2);
    votes(run, 501, 501);
    play(run, 1);
    expect(run.completed).toBe(1);
  });

  it('half of them wait for the others 30 s, less than half do not count', () => {
    const run = opened(4);
    votes(run, 501);
    play(run, 5);
    expect(run.gateLeft).toBeNull();
    votes(run, 501, 501);
    play(run, 5);
    expect(run.gateLeft).toBeGreaterThan(29_000);
    mute(run);
    play(run, seconds(30));
    expect(run.completed).toBe(1);
  });

  it('as many votes for both: after the countdown the journey goes on', () => {
    const run = opened(2);
    votes(run, 501, 502);
    play(run, 2);
    expect(run.completed).toBe(0);
    run.gateLeft = 1;
    const events = play(run, 2);
    expect(events.some(({ type }) => type === 'land')).toBe(true);
  });

  it('the fallen do not vote, and go along', () => {
    const run = opened(3);
    run.players[2]!.state = 'downed';
    run.players[2]!.downedLeft = 20_000;
    votes(run, 501, 501);
    play(run, 1);
    expect(run.completed).toBe(1);
    expect(run.players[2]!.state).toBe('standing');
  });

  it('Interakcja at a Brama votes, and again takes the vote back', () => {
    const run = opened(2);
    Object.assign(run.players[0]!.mover.body, { x: 100, y: 240 });
    play(run, 1, { interact: true });
    expect(run.players[0]!.vote).toBe(501);
    play(run, 1);
    play(run, 1, { interact: true });
    expect(run.players[0]!.vote).toBeNull();
  });
});

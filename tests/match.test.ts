import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOSS, CLERK_VAMPIRE, MATCH, STOMP, TILE, WAVES, WAVE_REWARDS, WAVE_TRAITS } from '../src/config/gameplay';
import { validateDistrict } from '../src/district/validate';
import { createMatch, stepMatch, vampiresLeft, type Match, type MatchCommand, type MatchEvent } from '../src/sim/match';
import { NO_INPUT, type PlayerInput } from '../src/sim/player';
import { createDice, roll } from '../src/sim/random';
import { createVampire, isHidden, lightSpot, type WaveVampireType } from '../src/sim/vampire';
import { parseWaves, validateWaves, waveAt, waveSize, type WaveDefinition } from '../src/sim/waves';
import { drawn } from './drawn';

const WAVES_FILE = JSON.parse(readFileSync('public/waves/waves.json', 'utf8')) as unknown;
const DEFINITIONS = parseWaves(WAVES_FILE);

/** Bazar with a ledge 3 tiles up, Kramy behind a wall of Szare bloki. */
const BAZAR = [
  '##############################',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#..............G.............#',
  '#...####.......G.............#',
  '#..............G.............#',
  '#ZSSSSEEEDHVKMKGZEEEAKKM.....#',
  '##############################',
];
const DISTRICT = drawn(BAZAR);
const FLOOR = 11 * TILE;

const at = (column: number): number => (column + 0.5) * TILE;

function newMatch(seed = 7, nicks = ['Lomdi']): Match {
  return createMatch({ district: DISTRICT, waves: DEFINITIONS, seed, nicks });
}

/** A Przerwa that does not end by itself: for watching vampires without a Fala. */
function quiet(match: Match): Match {
  match.phase = 'break';
  match.phaseLeft = Infinity;
  return match;
}

function run(match: Match, steps: number, input: PlayerInput = NO_INPUT, commands: MatchCommand[] = []): MatchEvent[] {
  const events: MatchEvent[] = [];
  for (let step = 0; step < steps; step++) {
    stepMatch(match, [input], step === 0 ? commands : []);
    events.push(...match.events);
  }
  return events;
}

const seconds = (time: number): number => Math.round(time / MATCH.stepMs);

function addVampire(match: Match, type: WaveVampireType, x: number, y: number = FLOOR): number {
  const vampire = createVampire(match.nextId++, type, x, y, 1, 0);
  vampire.emergeLeft = 0;
  match.vampires.push(vampire);
  return vampire.id;
}

const vampire = (match: Match, id: number) => match.vampires.find((one) => one.id === id);

describe('the Fale file', () => {
  it('describes Fale 1–10 correctly', () => {
    expect(validateWaves(WAVES_FILE)).toEqual([]);
    expect(DEFINITIONS).toHaveLength(10);
    expect(DEFINITIONS[9]!.boss).toBe('trytytkaMasked');
  });

  it('finds what a writer can get wrong', () => {
    const wave = (changes: Partial<Record<keyof WaveDefinition, unknown>>): unknown => ({ ...DEFINITIONS[0]!, ...changes });
    const errors = validateWaves({
      formatVersion: 1,
      waves: [wave({ types: { vampling: 0, zombie: 5 } }), wave({ wave: 3, guaranteed: { vampling: 99 } }), ...DEFINITIONS.slice(2, 9), wave({ wave: 10 })],
    });
    expect(errors).toEqual([
      'waves[0].types.zombie: nieznany typ wampira',
      'waves[1].wave: Fale idą po kolei od 1, tu powinna być 2',
      'waves[1].guaranteed: więcej niż count',
      'waves[9].boss: Fala bossa potrzebuje jednego z: trytytkaMasked, trytytka, izabela, vladimir',
    ]);
  });

  it('grows past the last Fala written, with harder vampires and the next boss', () => {
    const eleventh = waveAt(DEFINITIONS, 11);
    expect(eleventh.count).toBe(Math.ceil(18 * 1.1 ** 2));
    expect(eleventh.types.vampling).toBe(32 - 4);
    expect(eleventh.boss).toBeNull();
    expect(waveAt(DEFINITIONS, 20).boss).toBe('trytytka');
    expect(waveAt(DEFINITIONS, 30).boss).toBe('izabela');
  });

  it('scales a Fala with the players', () => {
    expect(waveSize(DEFINITIONS[4]!, 1)).toEqual({ count: 13, maxAlive: 8, bossHits: 1, speed: 1 });
    expect(waveSize(DEFINITIONS[4]!, 2)).toMatchObject({ count: 21, maxAlive: 12 });
    expect(waveSize(waveAt(DEFINITIONS, 40), 1).speed).toBeCloseTo(1.3);
  });
});

describe('a Mecz', () => {
  it('rolls the same numbers from the same seed', () => {
    const a = createDice(5);
    const b = createDice(5);
    const rolls = Array.from({ length: 5 }, () => roll(a));
    expect(Array.from({ length: 5 }, () => roll(b))).toEqual(rolls);
    expect(new Set(rolls).size).toBe(5);
    expect(rolls.every((value) => value >= 0 && value < 1)).toBe(true);
  });

  it('counts down, opens with Przerwa 0, and starts Fala 1 when everyone is ready', () => {
    expect(validateDistrict(DISTRICT).errors).toEqual([]);
    const match = newMatch();
    expect(match.phase).toBe('countdown');
    const startX = match.players[0]!.mover.body.x;
    run(match, seconds(WAVES.countdown) - 5, { ...NO_INPUT, direction: 1 });
    expect(match.players[0]!.mover.body.x).toBe(startX);
    const events = run(match, 10);
    expect(events).toContainEqual({ type: 'phase', phase: 'break', wave: 0 });
    expect(match.phaseLeft).toBeGreaterThan(WAVES.firstBreak - 200);
    run(match, 1, NO_INPUT, [{ player: 0, type: 'ready' }]);
    expect(match.phase).toBe('wave');
    expect(match.wave).toBe(1);
    expect(vampiresLeft(match)).toBe(6);
  });

  it('lets vampires out only in the open Strefa, away from the players', () => {
    const match = newMatch();
    run(match, seconds(WAVES.countdown) + 2);
    const places: number[] = [];
    for (let step = 0; step < seconds(8000); step++) {
      // Bites must not move her: where she stands decides where they come out.
      match.players[0]!.invulnerableLeft = 1000;
      stepMatch(match, [NO_INPUT], step === 0 ? [{ player: 0, type: 'ready' }] : []);
      for (const event of match.events) if (event.type === 'spawned') places.push(vampire(match, event.id)!.body.x);
    }
    expect(places.length).toBeGreaterThan(2);
    // Kramy is behind the wall; every entry of the Bazar is near her, so all come out of the farthest one.
    expect(new Set(places)).toEqual(new Set([at(8)]));
  });

  it('sends a vampire after the player, up onto a ledge 3 tiles high', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.mover.body.x = at(5);
    player.mover.body.y = 8 * TILE;
    const id = addVampire(match, 'vampling', at(13));
    const reached = (): boolean => {
      const one = vampire(match, id)!;
      return one.body.y === 8 * TILE && Math.abs(one.body.x - player.mover.body.x) < TILE;
    };
    let steps = 0;
    // Garlic keeps the heroine alive while it gets to her.
    while (!reached() && steps++ < seconds(15_000)) stepMatch(match, [NO_INPUT]);
    expect(reached()).toBe(true);
  });

  it('follows a player onto every ledge of a Dzielnica and down again', () => {
    const tower = drawn(
      [
        '############################################',
        '#..........................................#',
        '#..........................................#',
        '#..........................................#',
        '#.....####.......####..............####....#',
        '#..........................................#',
        '#..........................................#',
        '#...........####.................####......#',
        '#..........................................#',
        '#..........................................#',
        '#....####............######.........####...#',
        '#..........................................#',
        '#ZSSSSEEEDHVAKMKKKM......E.........E....E..#',
        '############################################',
      ],
      ['Bazar'],
    );
    expect(validateDistrict(tower).errors).toEqual([]);
    const { graph } = createMatch({ district: tower, waves: DEFINITIONS, seed: 1, nicks: ['Lomdi'] });
    const ground = graph.segments.find(({ row }) => row === 13)!;
    const ledges = graph.segments.filter((segment) => segment !== ground);
    const middle = ({ first, last }: { first: number; last: number }): number => ((first + last + 1) / 2) * TILE;
    const chase = (player: { x: number; y: number }, from: { x: number; y: number }): boolean => {
      const match = quiet(createMatch({ district: tower, waves: DEFINITIONS, seed: 1, nicks: ['Lomdi'] }));
      const heroine = match.players[0]!;
      Object.assign(heroine.mover.body, player);
      const id = addVampire(match, 'vampling', from.x, from.y);
      for (let step = 0; step < seconds(30_000); step++) {
        heroine.invulnerableLeft = 1000;
        stepMatch(match, [NO_INPUT]);
        const { body } = vampire(match, id)!;
        if (body.y === player.y && Math.abs(body.x - player.x) < TILE) return true;
      }
      return false;
    };
    for (const ledge of ledges) {
      const top = { x: middle(ledge), y: ledge.row * TILE };
      // From both far ends of the ground, and back down to them.
      for (const x of [at(2), at(41)]) {
        expect(chase(top, { x, y: FLOOR + 2 * TILE }), `up to ${ledge.first}–${ledge.last}, row ${ledge.row}, from ${x / TILE}`).toBe(true);
        expect(chase({ x, y: FLOOR + 2 * TILE }, top), `down from ${ledge.first}–${ledge.last}, row ${ledge.row}`).toBe(true);
      }
    }
  });

  it('follows the nearest player by the way there, not in a straight line', () => {
    const match = quiet(newMatch(7, ['Lomdi', 'Dadi']));
    const [high, low] = match.players;
    // Right under her the one on the ledge is nearer in a straight line, but farther to walk: round the ledge and up.
    high!.mover.body.x = at(5);
    high!.mover.body.y = 8 * TILE;
    low!.mover.body.x = at(11);
    const id = addVampire(match, 'vampling', at(5), FLOOR);
    run(match, 2);
    expect(vampire(match, id)!.target).toBe(1);
  });

  it('defeats vampires with the breath and pays for them', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    const near = addVampire(match, 'vampling', player.mover.body.x + 30);
    const behind = addVampire(match, 'vampling', player.mover.body.x - 100);
    const events = run(match, 1, { ...NO_INPUT, breath: true });
    expect(events).toContainEqual({ type: 'breath', player: 0 });
    expect(events).toContainEqual({ type: 'defeated', id: near, by: 0, brushes: 1, points: 10 });
    expect(vampire(match, behind)).toBeDefined();
    expect(player.brushes).toBe(WAVE_REWARDS.vampling[0]);
    expect(match.points).toBe(WAVE_REWARDS.vampling[1]);
  });

  it('takes the armour first, and the guard backs away', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    const guard = addVampire(match, 'guardVampire', player.mover.body.x + 30);
    const events = run(match, 1, { ...NO_INPUT, breath: true });
    expect(events).toContainEqual({ type: 'armour', id: guard });
    expect(vampire(match, guard)!.fleeLeft).toBeGreaterThan(0);
  });

  it('makes vampires just past the breath run from it', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    const id = addVampire(match, 'vampling', player.mover.body.x + 6 + 44 + 10);
    run(match, 1, { ...NO_INPUT, breath: true });
    const one = vampire(match, id)!;
    expect(one.fleeLeft).toBeGreaterThan(0);
    const x = one.body.x;
    run(match, 30);
    expect(one.body.x).toBeGreaterThan(x);
  });

  it('defeats a vampire stomped from above and bounces the player', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.garlic = 0;
    const id = addVampire(match, 'vampling', player.mover.body.x);
    player.mover.body.y = FLOOR - 40;
    player.mover.body.velocityY = 200;
    const events = run(match, 10);
    expect(events).toContainEqual(expect.objectContaining({ type: 'defeated', id, by: 0 }));
    expect(events).toContainEqual({ type: 'stomp', player: 0 });
    expect(player.hearts).toBe(WAVES.hearts);
  });

  it('takes the garlic first, then hearts, and ends a solo match when she falls', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    match.wave = 3;
    const bite = (): MatchEvent[] => {
      addVampire(match, 'vampling', player.mover.body.x);
      player.invulnerableLeft = 0;
      return run(match, 1);
    };
    expect(bite()).toEqual([{ type: 'hurt', player: 0, lost: 'garlic' }]);
    const events = [bite(), bite(), bite()].flat();
    expect(events.filter(({ type }) => type === 'hurt')).toEqual(Array.from({ length: 3 }, () => ({ type: 'hurt', player: 0, lost: 'heart' })));
    expect(events).toContainEqual({ type: 'downed', player: 0 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'over', wave: 3 }));
    expect(match.phase).toBe('over');
  });

  it('throws her back from a bite, so one touch is one hit', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.garlic = 0;
    // Away from the ledge, which she would bump into.
    player.mover.body.x = at(11);
    const id = addVampire(match, 'vampling', player.mover.body.x - 4);
    // Trying to run back into it does not stop the throw.
    const events = [...run(match, seconds(WAVES.knockback.time), { ...NO_INPUT, direction: -1 }), ...run(match, seconds(900))];
    expect(events.filter(({ type }) => type === 'hurt')).toHaveLength(1);
    expect(player.hearts).toBe(WAVES.hearts - 1);
    expect(player.mover.body.x - vampire(match, id)!.body.x).toBeGreaterThan(2 * TILE);
  });

  it('pays for a Fala beaten and gives a heart in the Przerwa', () => {
    const match = newMatch();
    run(match, seconds(WAVES.countdown) + 2);
    run(match, 1, NO_INPUT, [{ player: 0, type: 'ready' }]);
    const player = match.players[0]!;
    player.hearts = 1;
    match.queue = [];
    match.vampires = [];
    const events = run(match, 1);
    expect(events).toContainEqual({ type: 'cleared', wave: 1, points: 150, flawless: true });
    expect(match.phase).toBe('break');
    expect(player.hearts).toBe(2);
    expect(player.brushes).toBe(6);
  });

  it('breaks Szare bloki with the Zryw and opens the Strefa behind them', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.mover.canDash = true;
    player.mover.body.x = at(13);
    const events = run(match, 40, { ...NO_INPUT, direction: 1, dash: true });
    // As tall as she is: the two lowest blocks.
    expect(events).toContainEqual({ type: 'broken', blocks: ['g-15-9', 'g-15-10'] });
    expect(events).toContainEqual({ type: 'opened', zone: 'kramy', name: 'Kramy' });
    expect(match.open).toEqual(new Set(['bazar', 'kramy']));
    expect([8, 9, 10].map((row) => match.grid.isSolid(15, row))).toEqual([true, false, false]);
  });

  it('comes out of a boss wave with a boss taking many hits', () => {
    const match = newMatch();
    run(match, seconds(WAVES.countdown) + 2);
    match.wave = 9;
    run(match, 1, NO_INPUT, [{ player: 0, type: 'ready' }]);
    expect(match.queue[0]).toBe('boss');
    run(match, seconds(1000));
    const boss = match.vampires.find(({ type }) => type === 'boss')!;
    expect(boss.hits).toBe(BOSS.hits);
    expect(boss.boss).toBe('trytytkaMasked');
  });

  it('plays the same from the same seed and inputs', () => {
    const play = (): string => {
      const match = newMatch(42);
      for (let step = 0; step < seconds(30_000); step++) {
        const direction = ([1, 0, -1, 0] as const)[Math.floor(step / 90) % 4]!;
        stepMatch(match, [{ direction, jump: step % 50 < 10, dash: false, breath: step % 200 === 0, interact: false }], step === 200 ? [{ player: 0, type: 'ready' }] : []);
      }
      return JSON.stringify({ players: match.players.map(({ mover, hearts, garlic }) => [mover.body, hearts, garlic]), vampires: match.vampires, points: match.points, dice: match.dice });
    };
    expect(play()).toBe(play());
  });
});

describe('the ways of Rozdział I in a Fala (§5.3)', () => {
  /** A long street: a Wampir walking to the far end would take long, a Punkt lądowania stands there. */
  const STREET = drawn(
    [
      '##################################################',
      '#................................................#',
      '#................................................#',
      '#................................................#',
      '#................................................#',
      '#ZSSSSEEEDHVAKMKKKM........................L.....#',
      '##################################################',
    ],
    ['Bazar'],
  );
  const GROUND = 6 * TILE;

  it('flies a Wampir as a harmless bat to the Punkt lądowania nearest its player', () => {
    const match = quiet(createMatch({ district: STREET, waves: DEFINITIONS, seed: 3, nicks: ['Lomdi'] }));
    const player = match.players[0]!;
    player.mover.body.x = at(46);
    player.mover.body.y = GROUND;
    const id = addVampire(match, 'vampire', at(2), GROUND);
    run(match, 2);
    const flier = vampire(match, id)!;
    expect(flier.flight).not.toBeNull();
    expect(flier.flight).toMatchObject({ toX: at(43), toY: GROUND });
    let steps = 0;
    while (vampire(match, id)!.flight && steps++ < seconds(5000)) {
      player.invulnerableLeft = 1000;
      stepMatch(match, [NO_INPUT]);
    }
    expect(vampire(match, id)!.body.x).toBe(at(43));
    expect(player.hearts).toBe(WAVES.hearts);
  });

  it('walks a short way instead of flying', () => {
    const match = quiet(createMatch({ district: STREET, waves: DEFINITIONS, seed: 3, nicks: ['Lomdi'] }));
    match.players[0]!.mover.body.x = at(40);
    match.players[0]!.mover.body.y = GROUND;
    const id = addVampire(match, 'vampire', at(30), GROUND);
    run(match, 2);
    expect(vampire(match, id)!.flight).toBeNull();
  });

  it('lets an Urzędnik throw folders, which hurt, and the breath blows them away', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.garlic = 0;
    // Clear of the ledge, which would stop the folder.
    player.mover.body.x = at(13);
    const id = addVampire(match, 'clerkVampire', at(8));
    const events = run(match, seconds(2 * CLERK_VAMPIRE.warningTime) + 2);
    expect(events).toContainEqual({ type: 'thrown', id });
    expect(match.folders).toHaveLength(1);
    const hurt = run(match, seconds(1200));
    expect(hurt).toContainEqual({ type: 'hurt', player: 0, lost: 'heart' });

    const calm = quiet(newMatch());
    calm.players[0]!.mover.body.x = at(4);
    calm.players[0]!.mover.facing = 1;
    calm.folders.push({ id: 99, owner: 0, x: at(4) + 24, y: FLOOR - 24, velocityX: 0, velocityY: -200 });
    run(calm, 1, { ...NO_INPUT, breath: true });
    expect(calm.folders).toEqual([]);
  });

  it('does not let the stakes work on a Topielec, which leaps at a player near it', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.mover.body.x = at(11);
    const id = addVampire(match, 'waterVampire', player.mover.body.x + 40);
    const events = run(match, seconds(WAVE_TRAITS.leap.warningTime) - 2);
    expect(vampire(match, id)!.warningLeft).toBeGreaterThan(0);
    events.push(...run(match, 4));
    expect(vampire(match, id)!.body.velocityY).toBeLessThan(0);
    expect(events.some(({ type }) => type === 'defeated')).toBe(false);

    const stomp = quiet(newMatch());
    const heroine = stomp.players[0]!;
    heroine.mover.body.x = at(11);
    const below = addVampire(stomp, 'waterVampire', heroine.mover.body.x);
    heroine.mover.body.y = FLOOR - 40;
    heroine.mover.body.velocityY = 200;
    const landed = run(stomp, 10);
    expect(vampire(stomp, below)).toBeDefined();
    expect(landed).toContainEqual({ type: 'hurt', player: 0, lost: 'garlic' });
  });

  it('hides a Niewidek until the breath shows it', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.mover.body.x = at(11);
    const id = addVampire(match, 'hedgeVampire', player.mover.body.x - 60);
    run(match, 1);
    expect(isHidden(vampire(match, id)!)).toBe(true);
    player.mover.facing = -1;
    run(match, 1, { ...NO_INPUT, breath: true });
    expect(isHidden(vampire(match, id)!)).toBe(false);
  });

  it("takes a player's Czosnek in an Oświetleniowiec's light", () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.mover.body.x = at(11);
    const id = addVampire(match, 'lightVampire', at(13));
    const light = vampire(match, id)!;
    let events: MatchEvent[] = [];
    for (let step = 0; step < seconds(5000) && player.garlic > 0; step++) {
      // It stands still, with the light sweeping towards her.
      light.facing = -1;
      light.body.x = at(13);
      player.invulnerableLeft = 1000;
      events = run(match, 1);
    }
    expect(lightSpot(light)).not.toBeNull();
    expect(events).toContainEqual({ type: 'drained', player: 0 });
    expect(player.garlic).toBe(0);
    expect(player.hearts).toBe(WAVES.hearts);
  });
});

describe('Powalenie, Wskrzeszenie, Cebula (§3)', () => {
  /** Three on the floor of the Bazar: Lomdi down at column 11, the others beside her. */
  function team(nicks = ['Lomdi', 'Dadi', 'Hulia']): Match {
    const match = quiet(newMatch(7, nicks));
    match.players.forEach((player, index) => {
      player.mover.body.x = at([11, 12, 10][index]!);
      player.mover.body.y = FLOOR;
    });
    const fallen = match.players[0]!;
    fallen.state = 'downed';
    fallen.hearts = 0;
    fallen.downedLeft = WAVES.downed;
    return match;
  }

  /** Steps until Lomdi is up; the inputs by player. */
  function revive(match: Match, inputs: PlayerInput[], most = seconds(5000)): number {
    let steps = 0;
    while (match.players[0]!.state === 'downed' && steps < most) {
      stepMatch(match, inputs);
      steps++;
    }
    return steps;
  }

  const hold = { ...NO_INPUT, interact: true };

  it('raises a fallen player held for 3 s, and the one holding stands still', () => {
    const match = team(['Lomdi', 'Dadi']);
    const helper = match.players[1]!;
    const x = helper.mover.body.x;
    const steps = revive(match, [NO_INPUT, { ...hold, direction: 1, breath: true }]);
    expect(steps).toBe(seconds(WAVES.revive));
    expect(helper.mover.body.x).toBe(x);
    expect(helper.breath.active).toBe(false);
    const lomdi = match.players[0]!;
    expect(lomdi).toMatchObject({ state: 'standing', hearts: 1, garlic: 0 });
    expect(lomdi.invulnerableLeft).toBeGreaterThan(WAVES.upInvulnerable - 100);
    expect(helper.brushes).toBe(WAVE_REWARDS.revive[0]);
    expect(match.points).toBe(WAVE_REWARDS.revive[1]);
  });

  it('goes faster together, and faster still with Szybkie ręce', () => {
    expect(revive(team(), [NO_INPUT, hold, hold])).toBe(seconds(2000));
    const quick = team(['Lomdi', 'Dadi']);
    quick.players[1]!.reviveRate = 2;
    expect(revive(quick, [NO_INPUT, hold])).toBe(seconds(1500));
    const both = team();
    both.players[1]!.reviveRate = 2;
    expect(revive(both, [NO_INPUT, hold, hold])).toBe(seconds(1200));
    // Each who held to the end is paid.
    const paid = team();
    revive(paid, [NO_INPUT, hold, hold]);
    expect(paid.players.slice(1).map(({ brushes }) => brushes)).toEqual([3, 3]);
  });

  it('starts again when a lone helper is hit, and goes on while another holds', () => {
    const match = team(['Lomdi', 'Dadi']);
    for (let step = 0; step < seconds(2000); step++) stepMatch(match, [NO_INPUT, hold]);
    expect(match.players[0]!.revive).toBeGreaterThan(0.6);
    addVampire(match, 'vampling', match.players[1]!.mover.body.x);
    stepMatch(match, [NO_INPUT, hold]);
    expect(match.players[0]!.revive).toBe(0);
    // Still holding after the hit does nothing: she must press again.
    stepMatch(match, [NO_INPUT, hold]);
    expect(match.players[1]!.reviving).toBeNull();

    const pair = team();
    for (let step = 0; step < seconds(1000); step++) stepMatch(pair, [NO_INPUT, hold, hold]);
    const before = pair.players[0]!.revive;
    pair.players[1]!.garlic = 0;
    addVampire(pair, 'vampling', pair.players[1]!.mover.body.x);
    stepMatch(pair, [NO_INPUT, hold, hold]);
    expect(pair.players[0]!.revive).toBeGreaterThan(before);
  });

  it('puts her out after 30 s without help; she comes back in the Przerwa, without Czosnek', () => {
    const match = team(['Lomdi', 'Dadi']);
    match.players[0]!.brushes = 40;
    const events = run(match, seconds(WAVES.downed) + 1);
    expect(events).toContainEqual({ type: 'out', player: 0 });
    match.phase = 'wave';
    match.queue = [];
    match.vampires = [];
    match.size = { count: 1, maxAlive: 1, bossHits: 1, speed: 1 };
    run(match, 1);
    expect(match.phase).toBe('break');
    expect(match.players[0]).toMatchObject({ state: 'standing', hearts: WAVES.hearts, garlic: 0, brushes: 40 + 5 + match.wave - 5 - match.wave });
  });

  it('stands her up with a Cebula, and a solo match goes on', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    player.onions = 1;
    player.garlic = 0;
    player.hearts = 1;
    addVampire(match, 'vampling', player.mover.body.x);
    const events = run(match, 1);
    expect(events).toContainEqual({ type: 'onion', player: 0 });
    expect(match.phase).not.toBe('over');
    match.vampires = [];
    const later = run(match, seconds(WAVES.onionDown) + 1);
    expect(later).toContainEqual({ type: 'up', player: 0 });
    expect(player).toMatchObject({ state: 'standing', hearts: WAVES.onionHearts, onions: 0 });
  });

  it('ignores the fallen: vampires follow only those standing', () => {
    const match = team(['Lomdi', 'Dadi']);
    match.players[1]!.state = 'out';
    const id = addVampire(match, 'vampling', at(5));
    run(match, 5);
    expect(vampire(match, id)!.target).toBeNull();
  });
});

describe('players together (§9)', () => {
  it("bounces a player off a friend's head, without harm and without the Zryw back", () => {
    const match = quiet(newMatch(7, ['Lomdi', 'Dadi']));
    const [top, bottom] = match.players;
    bottom!.mover.body.x = at(11);
    top!.mover.body.x = at(11);
    top!.mover.body.y = FLOOR - 40;
    top!.mover.body.velocityY = 200;
    let events: MatchEvent[] = [];
    for (let step = 0; step < 10 && !events.some(({ type }) => type === 'boost'); step++) {
      stepMatch(match, [NO_INPUT, NO_INPUT]);
      events = match.events;
    }
    expect(events).toContainEqual({ type: 'boost', player: 0 });
    expect(top!.mover.body.velocityY).toBeLessThanOrEqual(-STOMP.bounceSpeed + 20);
    expect(bottom!.hearts).toBe(WAVES.hearts);
  });

  it('sends three Pingi and emotki in 5 s at most', () => {
    const match = quiet(newMatch());
    const sent = (): MatchEvent[] => run(match, 1, NO_INPUT, [{ player: 0, type: 'signal', kind: 'ping', id: 'help' }]);
    const events = [sent(), sent(), sent(), sent()].flat().filter(({ type }) => type === 'signal');
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({ player: 0, kind: 'ping', id: 'help' });
    run(match, seconds(5000));
    expect(run(match, 1, NO_INPUT, [{ player: 0, type: 'signal', kind: 'emote', id: 'thanks' }])).toContainEqual(expect.objectContaining({ kind: 'emote', id: 'thanks' }));
  });
});

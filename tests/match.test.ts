import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BREAK_PAUSE, BREATH, CLERK_VAMPIRE, DISCONNECT, ELITE, MATCH, SHOP, STOMP, TILE, UPGRADE_EFFECTS, WAVES, WAVE_BOSS, WAVE_MOTHER, WAVE_REWARDS, WAVE_TRAITS } from '../src/config/gameplay';
import { BOSS_PATTERNS, BossBrain, type Beat, type BossMove } from '../src/core/bossBrain';
import { gamblePrice, priceOf } from '../src/sim/shop';
import { UPGRADES, type UpgradeId } from '../src/sim/upgrades';
import { validateDistrict } from '../src/district/validate';
import { applyUpgrade, breathArea, createMatch, eliteShare, featsOf, stepMatch, vampiresLeft, type Match, type MatchCommand, type MatchEvent, type MatchPlayer } from '../src/sim/match';
import { NO_INPUT, type PlayerInput } from '../src/sim/player';
import { createDice, roll } from '../src/sim/random';
import { viewOf } from '../src/sim/protocol';
import { createVampire, isHidden, lightSpot, makeElite, type WaveVampire, type WaveVampireType } from '../src/sim/vampire';
import { parseWaves, validateWaves, waveAt, waveSize, type WaveBoss, type WaveDefinition } from '../src/sim/waves';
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
  '#...SS.........G.............#',
  '#...####.......G.............#',
  '#..............G.............#',
  '#ZSSSSEEEDHVKMKGZEEEAKKMO....#',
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
/** A breath and its cooldown: the next one is ready. */
const BREATH_REST = 4100;

function addVampire(match: Match, type: WaveVampireType, x: number, y: number = FLOOR): number {
  const vampire = createVampire(match.nextId++, type, x, y, 1, 0);
  vampire.emergeLeft = 0;
  match.vampires.push(vampire);
  return vampire.id;
}

const vampire = (match: Match, id: number) => match.vampires.find((one) => one.id === id);

describe('the Fale file', () => {
  it('describes Fale 1–20 correctly', () => {
    expect(validateWaves(WAVES_FILE)).toEqual([]);
    expect(DEFINITIONS).toHaveLength(20);
    expect(DEFINITIONS[9]!.boss).toBe('any');
    expect(DEFINITIONS[19]!.boss).toBe('any');
    expect(DEFINITIONS[11]!.types.specialVampire).toBeGreaterThan(0);
    expect(DEFINITIONS.map(({ mothers }) => mothers).slice(13, 19)).toEqual([1, 0, 1, 1, 2, 2]);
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
      'waves[9].boss: Fala bossa potrzebuje jednego z: any, trytytkaMasked, trytytka, izabela, vladimir, granny, commander, collector',
    ]);
  });

  it('grows past the last Fala written, with harder vampires and any boss', () => {
    // §5.7: from the last ordinary Fala written, 19.
    const after = waveAt(DEFINITIONS, 21);
    expect(after.count).toBe(Math.ceil(30 * 1.1 ** 2));
    expect(after.types.vampling).toBe(10 - 4);
    expect(after.boss).toBeNull();
    expect(waveAt(DEFINITIONS, 30).boss).toBe('any');
    expect(waveAt(DEFINITIONS, 50).boss).toBe('any');
  });

  it('takes the Fale of a Dzielnica in place of those with the same number', () => {
    const own = { ...DEFINITIONS[2]!, count: 3, types: { vampire: 1 } };
    const late = { ...DEFINITIONS[20 - 1]!, wave: 30, boss: 'vladimir' as const };
    expect(validateDistrict({ ...DISTRICT, waves: [own, late] }).errors).toEqual([]);
    expect(validateDistrict({ ...DISTRICT, waves: [own, { ...own, boss: 'izabela' }] }).errors).toEqual([
      'waves[1].wave: Fala 3 jest tu drugi raz',
      'waves[1].boss: boss tylko w co 10. Fali, tu null',
    ]);
    const match = createMatch({ district: { ...DISTRICT, waves: [own, late] }, waves: DEFINITIONS, seed: 1, nicks: ['Lomdi'] });
    expect(waveAt(match.definitions, 3).count).toBe(3);
    expect(waveAt(match.definitions, 4)).toBe(DEFINITIONS[3]);
    expect(waveAt(match.definitions, 30).boss).toBe('vladimir');
    // Past what is written, from the last ordinary Fala before it.
    expect(waveAt(match.definitions, 21).count).toBe(Math.ceil(30 * 1.1 ** 2));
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
        '#ZSSSSEEEDHVAKMKKKMSS.O..E.........E....E..#',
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
    // The clients see that nothing hurts it for a moment.
    expect(viewOf(match).vampires.find(({ id }) => id === guard)!.shaken).toBe(true);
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
    expect(bite()).toEqual([{ type: 'hurt', player: 0, lost: 'garlic', by: 'vampling' }]);
    const events = [bite(), bite(), bite()].flat();
    expect(events.filter(({ type }) => type === 'hurt')).toEqual(Array.from({ length: 3 }, () => ({ type: 'hurt', player: 0, lost: 'heart', by: 'vampling' })));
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

  it('gives everyone all the hearts back after a Fala bossa, the fallen and the gone too', () => {
    const match = newMatch(7, ['Lomdi', 'Chotu', 'Dadi']);
    run(match, seconds(WAVES.countdown) + 2);
    run(match, 1, NO_INPUT, [0, 1, 2].map((player) => ({ player, type: 'ready' as const })));
    match.wave = 10;
    match.players[0]!.hearts = 1;
    Object.assign(match.players[1]!, { state: 'downed', hearts: 0 });
    Object.assign(match.players[2]!, { state: 'out', hearts: 0 });
    match.queue = [];
    match.vampires = [];
    run(match, 1);
    expect(match.phase).toBe('break');
    for (const { state, hearts, maxHearts } of match.players) expect([state, hearts]).toEqual(['standing', maxHearts]);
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
    expect(boss.boss).toBe(match.boss);
    expect(viewOf(match).vampires.find(({ type }) => type === 'boss')!.hits).toBe(WAVE_BOSS.hits.early);
  });

  it('draws every boss before any comes again, tougher from Fala 20, when the Wampirzyca knows more', () => {
    const match = newMatch();
    run(match, seconds(WAVES.countdown) + 2);
    const met: (WaveBoss | null)[] = [];
    for (let wave = 10; wave <= 120; wave += 10) {
      match.wave = wave - 1;
      Object.assign(match, { phase: 'break', phaseLeft: 0, vampires: [], queue: [] });
      run(match, 1);
      met.push(match.boss);
      match.players[0]!.invulnerableLeft = Infinity;
      run(match, seconds(1000));
      const cycle = Math.max(0, (wave - 20) / 10);
      expect(viewOf(match).vampires.find(({ boss }) => boss)!.hits).toBe(wave < 20 ? 8 : Math.round(10 * (1 + 0.1 * cycle)));
    }
    const person = (boss: WaveBoss | null): WaveBoss | null => (boss === 'trytytka' ? 'trytytkaMasked' : boss);
    expect(new Set(met.slice(0, 6).map(person)).size).toBe(6);
    expect(new Set(met.slice(6).map(person)).size).toBe(6);
    expect(person(met[5]!)).not.toBe(person(met[6]!));
    expect(met.slice(1)).not.toContain('trytytkaMasked');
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
      '#ZSSSSEEEDHVAKMKKKMSS.O....................L.....#',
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
    expect(hurt).toContainEqual({ type: 'hurt', player: 0, lost: 'heart', by: 'folder' });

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
    expect(landed).toContainEqual({ type: 'hurt', player: 0, lost: 'garlic', by: 'waterVampire' });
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

describe('the shop of a Przerwa (§7)', () => {
  /** Przerwa 0, everyone with Pędzle, standing at `column`. */
  function inBreak(column: number, nicks = ['Lomdi'], seed = 7): Match {
    const match = newMatch(seed, nicks);
    run(match, seconds(WAVES.countdown) + 2);
    expect(match.phase).toBe('break');
    match.phaseLeft = Infinity;
    for (const player of match.players) {
      player.brushes = 500;
      player.mover.body.x = at(column);
    }
    return match;
  }
  const command = (match: Match, made: MatchCommand): MatchEvent[] => run(match, 1, NO_INPUT, [made]);

  it('sells Czosnek at Dadi only, and only with the Pędzle for it', () => {
    const match = inBreak(9);
    const player = match.players[0]!;
    player.garlic = 0;
    expect(command(match, { player: 0, type: 'buy', item: 'garlic' })).toContainEqual(expect.objectContaining({ type: 'bought', item: 'garlic', price: SHOP.garlic }));
    expect(player.garlic).toBe(1);
    expect(player.brushes).toBe(500 - SHOP.garlic);
    expect(command(match, { player: 0, type: 'buy', item: 'garlic' })).toContainEqual({ type: 'refused', player: 0, reason: 'full' });
    player.garlic = 0;
    player.mover.body.x = at(4);
    expect(command(match, { player: 0, type: 'buy', item: 'garlic' })).toContainEqual({ type: 'refused', player: 0, reason: 'far' });
    player.mover.body.x = at(9);
    player.brushes = 3;
    expect(command(match, { player: 0, type: 'buy', item: 'garlic' })).toContainEqual({ type: 'refused', player: 0, reason: 'brushes' });
    expect(player.garlic).toBe(0);
  });

  it('heals with Zupa cebulowa and keeps one Cebula at Hulia', () => {
    const match = inBreak(10);
    const player = match.players[0]!;
    player.hearts = 1;
    command(match, { player: 0, type: 'buy', item: 'soup' });
    expect(player.hearts).toBe(2);
    command(match, { player: 0, type: 'buy', item: 'onion' });
    expect(player.onions).toBe(1);
    expect(command(match, { player: 0, type: 'buy', item: 'onion' })).toContainEqual({ type: 'refused', player: 0, reason: 'full' });
  });

  it('offers Czerwień I outside the three, which gives the Zryw', () => {
    const match = inBreak(11);
    const player = match.players[0]!;
    expect(player.shop.cards.some((card) => card?.id === 'red')).toBe(false);
    expect(player.mover.canDash).toBe(false);
    command(match, { player: 0, type: 'buy', item: 'red' });
    expect(player.mover.canDash).toBe(true);
    expect(player.upgrades.red).toBe(1);
    expect(player.brushes).toBe(500 - SHOP.red);
  });

  it("deals each player her own three, sells a card once, and a Przelosowanie costs more each time", () => {
    const match = inBreak(11, ['Lomdi', 'Ruti']);
    const [first, second] = match.players;
    expect(first!.shop.cards).toHaveLength(3);
    expect(new Set(first!.shop.cards.map((card) => card!.id)).size).toBe(3);
    expect(first!.shop.cards).not.toEqual(second!.shop.cards);
    const card = first!.shop.cards[1]!;
    command(match, { player: 0, type: 'buy', item: 'card', card: 1 });
    expect(first!.upgrades[card.id]).toBe(1);
    expect(first!.shop.cards[1]).toBeNull();
    expect(command(match, { player: 0, type: 'buy', item: 'card', card: 1 })).toContainEqual({ type: 'refused', player: 0, reason: 'full' });
    const before = first!.brushes;
    command(match, { player: 0, type: 'reroll' });
    command(match, { player: 0, type: 'reroll' });
    expect(before - first!.brushes).toBe(SHOP.reroll + 2 * SHOP.reroll);
    expect(first!.shop.cards.every((one) => one !== null)).toBe(true);
  });

  it('lets the Uliczny artysta draw only once his Strefa is open, dearer each time', () => {
    const match = inBreak(20);
    const player = match.players[0]!;
    player.brushes = 5000;
    expect(command(match, { player: 0, type: 'gamble' })).toContainEqual({ type: 'refused', player: 0, reason: 'far' });
    match.open.add('kramy');
    const draws = Array.from({ length: 30 }, () => command(match, { player: 0, type: 'gamble' }).find(({ type }) => type === 'gambled'));
    expect(draws.every(Boolean)).toBe(true);
    expect(player.gambles).toBe(30);
    expect(5000 - player.brushes).toBe(Array.from({ length: 30 }, (_, index) => gamblePrice(index)).reduce((sum, price) => sum + price, 0));
    const results = new Set(draws.map((draw) => (draw as Extract<MatchEvent, { type: 'gambled' }>).result));
    expect(results).toEqual(new Set(['blank', 'junk', 'upgrade']));
    // The window shows the card of the Ulepszenie drawn.
    for (const draw of draws as Extract<MatchEvent, { type: 'gambled' }>[]) expect(draw.id !== null).toBe(draw.result === 'upgrade');
    const blanks = draws.filter((draw) => (draw as Extract<MatchEvent, { type: 'gambled' }>).result === 'blank').length;
    expect(player.feats.blanks).toBe(blanks);
    expect(featsOf(match, 0, 20).includes('blanks')).toBe(blanks >= 3);
    expect(Object.keys(player.upgrades).some((id) => UPGRADES[id as UpgradeId].group === 'curse')).toBe(false);
  });

  it('shuts the shop outside a Przerwa, but Dadi sells Czosnek in a Fala too', () => {
    const match = inBreak(9);
    match.phase = 'wave';
    match.players[0]!.garlic = 0;
    expect(command(match, { player: 0, type: 'buy', item: 'garlic' })).toContainEqual(expect.objectContaining({ type: 'bought', item: 'garlic' }));
    match.players[0]!.mover.body.x = at(10);
    // A Fala without vampires ends at the next step: it is set again.
    match.phase = 'wave';
    expect(command(match, { player: 0, type: 'buy', item: 'onion' })).toContainEqual({ type: 'refused', player: 0, reason: 'closed' });
    match.phase = 'countdown';
    match.players[0]!.mover.body.x = at(9);
    match.players[0]!.garlic = 0;
    expect(command(match, { player: 0, type: 'buy', item: 'garlic' })).toContainEqual({ type: 'refused', player: 0, reason: 'closed' });
  });

  it('keeps Klątwy: Bez czosnku closes Dadi, Pośpiech says Gotowe after 15 s', () => {
    const match = inBreak(9, ['Lomdi', 'Ruti']);
    const [first, second] = match.players;
    first!.shop.cards[0] = { id: 'noGarlic', level: 1, price: 0 };
    second!.shop.cards[0] = { id: 'hurry', level: 1, price: 0 };
    second!.mover.body.x = at(11);
    first!.mover.body.x = at(11);
    run(match, 1, NO_INPUT, [
      { player: 0, type: 'buy', item: 'card', card: 0 },
      { player: 1, type: 'buy', item: 'card', card: 0 },
    ]);
    expect(first!.brushes).toBe(500);
    expect(first!.shop.legendaryNext).toBe(true);
    first!.mover.body.x = at(9);
    first!.garlic = 0;
    expect(command(match, { player: 0, type: 'buy', item: 'garlic' })).toContainEqual({ type: 'refused', player: 0, reason: 'curse' });
    expect(priceOf(second!.upgrades, 'far')).toBe(Math.round(SHOP.prices.common * SHOP.hurryDiscount));
    command(match, { player: 1, type: 'ready' });
    expect(second!.ready).toBe(false);
    run(match, seconds(15_000));
    expect(second!.ready).toBe(true);
    expect(command(match, { player: 1, type: 'reroll' })).toContainEqual({ type: 'refused', player: 1, reason: 'closed' });
  });
});

describe('the Pauza of a Przerwa (§10)', () => {
  function paused(): Match {
    const match = newMatch(7, ['Lomdi', 'Ruti']);
    run(match, seconds(WAVES.countdown) + 2);
    expect(match.phase).toBe('break');
    return match;
  }

  it('stops the Przerwa and its time; the one who paused resumes, once a Przerwa', () => {
    const match = paused();
    const left = match.phaseLeft;
    const time = match.time;
    expect(run(match, 1, NO_INPUT, [{ player: 0, type: 'pause' }])).toContainEqual({ type: 'paused', player: 0 });
    run(match, 100, { ...NO_INPUT, direction: 1 });
    expect(match.phaseLeft).toBe(left);
    expect(match.time).toBe(time);
    expect(match.pause).not.toBeNull();
    run(match, 1, NO_INPUT, [{ player: 1, type: 'resume' }]);
    expect(match.pause).not.toBeNull();
    run(match, 1, NO_INPUT, [{ player: 0, type: 'resume' }]);
    expect(match.pause).toBeNull();
    run(match, 1, NO_INPUT, [{ player: 0, type: 'pause' }]);
    expect(match.pause).toBeNull();
  });

  it('lets the others resume after 15 s, and ends by itself after 2 min', () => {
    const match = paused();
    run(match, 1, NO_INPUT, [{ player: 0, type: 'pause' }]);
    run(match, seconds(BREAK_PAUSE.othersAfter));
    run(match, 1, NO_INPUT, [{ player: 1, type: 'resume' }]);
    expect(match.pause).toBeNull();
    run(match, 1, NO_INPUT, [{ player: 1, type: 'pause' }]);
    const events = run(match, seconds(BREAK_PAUSE.longest) + 1);
    expect(events).toContainEqual({ type: 'resumed', player: 1 });
    expect(match.pause).toBeNull();
  });

  it('is not there in a Fala', () => {
    const match = paused();
    match.phase = 'wave';
    run(match, 1, NO_INPUT, [{ player: 0, type: 'pause' }]);
    expect(match.pause).toBeNull();
  });
});

describe('Ulepszenia (§7)', () => {
  const given = (ids: UpgradeId[], match: Match = quiet(newMatch()), index = 0): Match => {
    for (const id of ids) applyUpgrade(match, match.players[index]!, id);
    return match;
  };
  /** Highest her feet get in a jump from the floor. */
  const jumpPeak = (match: Match): number => {
    let peak = FLOOR;
    for (let step = 0; step < 90; step++) {
      stepMatch(match, [{ ...NO_INPUT, jump: true }]);
      peak = Math.min(peak, match.players[0]!.mover.body.y);
    }
    return FLOOR - peak;
  };

  it('runs faster with Lekkie stopy and jumps a tile higher with Sprężyna', () => {
    const plain = quiet(newMatch());
    const fast = given(['lightFeet', 'lightFeet']);
    run(plain, 60, { ...NO_INPUT, direction: 1 });
    run(fast, 60, { ...NO_INPUT, direction: 1 });
    expect(fast.players[0]!.mover.body.x - plain.players[0]!.mover.body.x).toBeGreaterThan(15);
    expect(jumpPeak(given(['spring'])) - jumpPeak(quiet(newMatch()))).toBeCloseTo(TILE, -1);
  });

  it('gives the Podskok with Żółć I and a second one at III', () => {
    const airJumps = (match: Match): number => {
      const events = [...run(match, 1, { ...NO_INPUT, jump: true }), ...run(match, 8)];
      for (let press = 0; press < 3; press++) events.push(...run(match, 1, { ...NO_INPUT, jump: true }), ...run(match, 5));
      return events.filter((event) => event.type === 'jump' && event.air).length;
    };
    expect(airJumps(quiet(newMatch()))).toBe(0);
    expect(airJumps(given(['yellow']))).toBe(1);
    expect(airJumps(given(['yellow', 'yellow', 'yellow']))).toBe(2);
  });

  it('makes the Zryw longer with Czerwień II, and leaves a trail that hurts at III', () => {
    const match = given(['red', 'red']);
    expect(match.players[0]!.mover.dash.time).toBe(UPGRADE_EFFECTS.red.dashTime);
    const third = given(['red', 'red', 'red']);
    const player = third.players[0]!;
    player.garlic = 0;
    run(third, 1, { ...NO_INPUT, dash: true });
    expect(third.trails.length).toBeGreaterThan(0);
    const id = addVampire(third, 'vampling', player.mover.body.x - 4);
    const events = run(third, 2);
    expect(events).toContainEqual(expect.objectContaining({ type: 'defeated', id, by: 0 }));
  });

  it('changes the breath: Dalej, Szerzej, Dłużej, Oddech jak smok', () => {
    const match = given(['far', 'wide', 'long', 'dragon']);
    const player = match.players[0]!;
    player.mover.body.x = at(9);
    run(match, 1, { ...NO_INPUT, breath: true });
    const area = breathArea(match, player)!;
    expect(area.right - area.left).toBeCloseTo(44 * 1.25, 0);
    expect(area.bottom - area.top).toBeCloseTo(28 * 1.35, 0);
    expect(player.breath.duration).toBe(1300);
    expect(player.breath.cooldown).toBe(2400);
  });

  it('breathes through the mask of Służby with Przez maskę, and pushes with Odrzut', () => {
    const plain = quiet(newMatch());
    const special = addVampire(plain, 'specialVampire', plain.players[0]!.mover.body.x + 30);
    run(plain, 1, { ...NO_INPUT, breath: true });
    expect(vampire(plain, special)).toBeDefined();
    const masked = given(['mask']);
    const unmasked = addVampire(masked, 'specialVampire', masked.players[0]!.mover.body.x + 30);
    run(masked, 1, { ...NO_INPUT, breath: true });
    expect(vampire(masked, unmasked)).toBeUndefined();

    const pushing = given(['push', 'push', 'push']);
    const guard = addVampire(pushing, 'guardVampire', pushing.players[0]!.mover.body.x + 30);
    const x = vampire(pushing, guard)!.body.x;
    run(pushing, 1, { ...NO_INPUT, breath: true });
    expect(vampire(pushing, guard)!.body.x).toBeGreaterThan(x);
  });

  it('leaves a Chmura after the breath that hurts a vampire walking in', () => {
    const match = given(['cloud']);
    const player = match.players[0]!;
    run(match, 1, { ...NO_INPUT, breath: true });
    run(match, seconds(1000) + 1);
    expect(match.clouds).toHaveLength(1);
    const id = addVampire(match, 'vampling', player.mover.body.x + 30);
    expect(run(match, 2)).toContainEqual(expect.objectContaining({ type: 'defeated', id, by: 0 }));
    run(match, seconds(2000));
    expect(match.clouds).toHaveLength(0);
  });

  it('throws Ząbki after Zmień, farther than the breath; three with Seria', () => {
    const match = given(['cloves']);
    const player = match.players[0]!;
    const far = addVampire(match, 'vampling', player.mover.body.x + 80);
    vampire(match, far)!.restLeft = Infinity;
    expect(run(match, 1, { ...NO_INPUT, breath: true })).toContainEqual({ type: 'breath', player: 0 });
    run(match, seconds(4500));
    run(match, 1, { ...NO_INPUT, swap: true });
    expect(player.weapon).toBe('cloves');
    const events = [...run(match, 1, { ...NO_INPUT, breath: true }), ...run(match, 60)];
    expect(events).toContainEqual({ type: 'threw', player: 0 });
    expect(events).toContainEqual(expect.objectContaining({ type: 'defeated', id: far, by: 0 }));

    const series = given(['cloves', 'series']);
    run(series, 1, { ...NO_INPUT, swap: true });
    run(series, 1, { ...NO_INPUT, breath: true });
    expect(series.cloves).toHaveLength(3);
  });

  it('lays a Ząbek as a Mina that waits for a vampire', () => {
    const match = given(['cloves', 'mine']);
    run(match, 1, { ...NO_INPUT, swap: true });
    run(match, 1, { ...NO_INPUT, breath: true });
    run(match, 90);
    const [mine] = match.cloves;
    expect(mine?.mineLeft).toBeGreaterThan(0);
    const id = addVampire(match, 'vampling', mine!.x, FLOOR);
    expect(run(match, 2)).toContainEqual(expect.objectContaining({ type: 'defeated', id, by: 0 }));
    expect(match.cloves).toHaveLength(0);
  });

  it('hides her with Błękit: no vampire follows, nothing hurts, an attack shows her again', () => {
    const match = given(['blue']);
    const player = match.players[0]!;
    const id = addVampire(match, 'vampire', player.mover.body.x + 60);
    run(match, 30);
    expect(vampire(match, id)!.target).toBe(0);
    expect(run(match, 1, { ...NO_INPUT, vanish: true })).toContainEqual({ type: 'vanished', player: 0 });
    run(match, 1);
    expect(vampire(match, id)!.target).toBeNull();
    player.garlic = 0;
    vampire(match, id)!.body.x = player.mover.body.x;
    expect(run(match, 5).filter(({ type }) => type === 'hurt')).toEqual([]);
    player.garlic = 1;
    expect(run(match, 1, { ...NO_INPUT, breath: true })).toContainEqual({ type: 'appeared', player: 0 });
    expect(player.invulnerableLeft).toBeGreaterThan(0);
    run(match, seconds(2000));
    expect(player.vanishCooldown).toBeGreaterThan(7000);
    expect(run(match, 1, { ...NO_INPUT, vanish: true })).not.toContainEqual({ type: 'vanished', player: 0 });
  });

  it('pays more Pędzle with Łowczyni and Krucha, and doubles Punkty with Wampirzy magnes', () => {
    const match = given(['huntress', 'huntress', 'fragile', 'magnet']);
    const player = match.players[0]!;
    expect(player.maxHearts).toBe(WAVES.hearts - 1);
    const id = addVampire(match, 'vampire', player.mover.body.x + 30);
    const events = run(match, 1, { ...NO_INPUT, breath: true });
    const [brushes, points] = WAVE_REWARDS.vampire;
    expect(events).toContainEqual({ type: 'defeated', id, by: 0, brushes: Math.round(brushes * 1.9), points: points * 2 });
  });

  it('draws vampires to a Wampirzy magnes a little farther away', () => {
    const pick = (magnet: boolean): number | null => {
      const match = quiet(newMatch(7, ['Lomdi', 'Ruti']));
      const [first, second] = match.players;
      first!.mover.body.x = at(3);
      second!.mover.body.x = at(13);
      if (magnet) applyUpgrade(match, second!, 'magnet');
      const id = addVampire(match, 'vampire', at(7.5));
      run(match, 20);
      return vampire(match, id)!.target;
    };
    expect(pick(false)).toBe(0);
    expect(pick(true)).toBe(1);
  });

  it('puts up a Wianek on a Haczyk, which keeps vampires out but not Służby, until the end of the next Fala', () => {
    const match = given(['wreath']);
    const player = match.players[0]!;
    expect(player.helper).toBe('wreath');
    player.mover.body.x = at(12);
    expect(run(match, 1, { ...NO_INPUT, interact: true })).toContainEqual({ type: 'placed', player: 0, kind: 'wreath' });
    expect(match.helpers).toEqual([expect.objectContaining({ kind: 'wreath', x: at(12), until: 1 })]);
    const near = addVampire(match, 'vampling', at(13));
    const special = addVampire(match, 'specialVampire', at(11));
    run(match, 1);
    expect(vampire(match, near)!.fleeLeft).toBeGreaterThan(0);
    expect(vampire(match, special)!.fleeLeft).toBe(0);
    match.vampires = [];
    match.phase = 'wave';
    match.wave = 1;
    match.queue = [];
    run(match, 1);
    expect(match.helpers).toEqual([]);
  });

  it('heals with a Lampka diya every 10 s, and sells no second Pomocnik', () => {
    const match = given(['diya']);
    const player = match.players[0]!;
    player.mover.body.x = at(14);
    run(match, 1, { ...NO_INPUT, interact: true });
    player.hearts = 1;
    const events = run(match, seconds(10_000));
    expect(events).toContainEqual({ type: 'healed', player: 0 });
    expect(player.hearts).toBe(2);
    player.mover.body.x = at(11);
    player.brushes = 100;
    player.shop.cards[0] = { id: 'wreath', level: 1, price: 40 };
    expect(run(match, 1, NO_INPUT, [{ player: 0, type: 'buy', item: 'card', card: 0 }])).toContainEqual({ type: 'refused', player: 0, reason: 'full' });
  });

  it('helps the team: Czosnek na drogę, Ciepła zupa, Okrzyk Dadi', () => {
    const match = quiet(newMatch(7, ['Lomdi', 'Ruti']));
    const [helper, fallen] = match.players;
    applyUpgrade(match, helper!, 'garlicGift');
    applyUpgrade(match, helper!, 'dadiShout');
    fallen!.state = 'downed';
    fallen!.downedLeft = WAVES.downed;
    fallen!.mover.body.x = helper!.mover.body.x + 10;
    const id = addVampire(match, 'vampling', helper!.mover.body.x + 30);
    vampire(match, id)!.restLeft = Infinity;
    run(match, 1, { ...NO_INPUT, interact: true });
    expect(vampire(match, id)!.fleeLeft).toBeGreaterThan(0);
    match.vampires = [];
    for (let step = 0; step < seconds(WAVES.revive) + 2; step++) stepMatch(match, [{ ...NO_INPUT, interact: true }, NO_INPUT]);
    expect(fallen!.state).toBe('standing');
    expect(fallen!.garlic).toBe(1);

    const soup = newMatch(7, ['Lomdi', 'Ruti']);
    applyUpgrade(soup, soup.players[0]!, 'warmSoup');
    soup.players[1]!.hearts = 1;
    run(soup, seconds(WAVES.countdown) + 2);
    // +1 for the Przerwa and +1 from the soup.
    expect(soup.players[1]!.hearts).toBe(3);
  });
});

describe('Rozłączenie i powrót (§11.4)', () => {
  const pair = (): Match => {
    const match = quiet(newMatch(7, ['Lomdi', 'Dadi']));
    match.players.forEach((player, index) => {
      player.mover.body.x = at([11, 13][index]!);
      player.mover.body.y = FLOOR;
    });
    return match;
  };
  const step = (match: Match, steps: number, commands: MatchCommand[] = []): MatchEvent[] => {
    const events: MatchEvent[] = [];
    for (let at = 0; at < steps; at++) {
      stepMatch(match, [NO_INPUT, NO_INPUT], at === 0 ? commands : []);
      events.push(...match.events);
    }
    return events;
  };

  it('keeps a disconnected player out of reach, and back with a moment of safety', () => {
    const match = pair();
    expect(step(match, 1, [{ type: 'away', player: 0 }])).toContainEqual({ type: 'away', player: 0 });
    const lomdi = match.players[0]!;
    addVampire(match, 'vampire', lomdi.mover.body.x, FLOOR);
    step(match, seconds(3000));
    expect(lomdi).toMatchObject({ state: 'standing', hearts: lomdi.maxHearts });
    expect(lomdi.awayLeft).toBeCloseTo(DISCONNECT.back - 3000 - MATCH.stepMs, 3);
    expect(step(match, 1, [{ type: 'back', player: 0 }])).toContainEqual({ type: 'back', player: 0 });
    expect(lomdi.awayLeft).toBe(0);
    expect(lomdi.invulnerableLeft).toBeCloseTo(DISCONNECT.safe - MATCH.stepMs, 3);
  });

  it('keeps her time on the floor while she is away, and nobody can raise her', () => {
    const match = pair();
    const lomdi = match.players[0]!;
    lomdi.state = 'downed';
    lomdi.hearts = 0;
    lomdi.downedLeft = 20_000;
    match.players[1]!.mover.body.x = lomdi.mover.body.x;
    step(match, 1, [{ type: 'away', player: 0 }]);
    for (let at = 0; at < seconds(5000); at++) stepMatch(match, [NO_INPUT, { ...NO_INPUT, interact: true }]);
    expect(lomdi).toMatchObject({ state: 'downed', downedLeft: 20_000, revive: 0 });
  });

  it('lets her go for good after a minute, with her Pędzle and Ulepszenia, and not back in the Przerwa', () => {
    const match = pair();
    const lomdi = match.players[0]!;
    lomdi.brushes = 80;
    applyUpgrade(match, lomdi, 'far');
    step(match, 1, [{ type: 'away', player: 0 }]);
    const events = step(match, seconds(DISCONNECT.back) + 1);
    expect(events).toContainEqual({ type: 'gone', player: 0 });
    expect(lomdi).toMatchObject({ state: 'out', left: 0, brushes: 0, upgrades: {} });
    // Her friend's Gotowe is enough to start the Fala.
    match.phaseLeft = 5000;
    step(match, 1, [{ type: 'ready', player: 1 }]);
    expect(match.phase).toBe('wave');
    expect(lomdi.state).toBe('out');
  });

  it('ends the match when the only one standing is away', () => {
    const match = pair();
    match.players[1]!.state = 'out';
    expect(step(match, 2, [{ type: 'away', player: 0 }]).some(({ type }) => type === 'over')).toBe(true);
  });

  it('waits for them when everyone is away, and ends a minute later', () => {
    const match = pair();
    match.phaseLeft = 10_000;
    step(match, 1, [{ type: 'away', player: 0 }, { type: 'away', player: 1 }]);
    const time = match.time;
    step(match, seconds(30_000));
    expect(match.phaseLeft).toBe(10_000);
    expect(match.time).toBe(time);
    const events = step(match, seconds(DISCONNECT.back));
    expect(events.filter(({ type }) => type === 'gone')).toHaveLength(2);
    expect(events.some(({ type }) => type === 'over')).toBe(true);
  });

  it('lets a player leave for good at once', () => {
    const match = pair();
    expect(step(match, 1, [{ type: 'quit', player: 1 }])).toContainEqual({ type: 'gone', player: 1 });
    expect(match.players[1]).toMatchObject({ state: 'out', left: 0 });
    expect(match.phase).toBe('break');
  });
});

describe('Fale 11 and on (§5.4, §5.7, §6)', () => {
  /** A Fala of these vampires, the queue empty: Przerwa over. */
  function inWave(match: Match = quiet(newMatch())): Match {
    match.phase = 'wave';
    match.wave = 14;
    match.size = waveSize(waveAt(DEFINITIONS, 14), 1);
    match.queue = [];
    match.phaseLeft = Infinity;
    return match;
  }

  it('lets a Wampirza Mama make up to three Wampirki, which do not count and go with her', () => {
    const match = inWave();
    const player = match.players[0]!;
    player.mover.body.x = at(2);
    // Her Wampirki come to bite: she keeps her Czosnek for the test.
    player.invulnerableLeft = Infinity;
    const mother = addVampire(match, 'mother', at(13));
    vampire(match, mother)!.spawnLeft = 0;
    expect(vampiresLeft(match)).toBe(1);
    run(match, seconds(WAVE_MOTHER.spawnEvery[1] * 4));
    const children = match.vampires.filter(({ parent }) => parent === mother);
    expect(children.length).toBeGreaterThan(0);
    expect(children.length).toBeLessThanOrEqual(WAVE_MOTHER.most);
    expect(vampiresLeft(match)).toBe(1);
    expect(vampire(match, mother)!.body.x).toBe(at(13));
    // A Wampirek of hers pays nothing.
    const one = children[0]!;
    one.emergeLeft = 0;
    one.restLeft = Infinity;
    player.mover.body.x = one.body.x - 20;
    player.mover.facing = 1;
    const brushes = player.brushes;
    match.vampires = match.vampires.filter((other) => other === one || other.id === mother);
    expect(run(match, 1, { ...NO_INPUT, breath: true })).toContainEqual(expect.objectContaining({ type: 'defeated', id: one.id, brushes: 0, points: 0 }));
    expect(player.brushes).toBe(brushes);
    run(match, seconds(WAVE_MOTHER.spawnEvery[1]));
    const theirs = match.vampires.filter(({ parent }) => parent === mother).map(({ id }) => id);
    match.vampires.find(({ id }) => id === mother)!.hits = 1;
    player.mover.body.x = at(13) - 20;
    run(match, seconds(BREATH_REST));
    const events = run(match, 1, { ...NO_INPUT, breath: true });
    expect(events).toContainEqual(expect.objectContaining({ type: 'defeated', id: mother, brushes: WAVE_REWARDS.mother[0] }));
    if (theirs.length > 0) expect(events).toContainEqual({ type: 'crumbled', ids: expect.arrayContaining(theirs) });
    expect(match.vampires.filter(({ parent }) => parent === mother)).toEqual([]);
  });

  it('puts a Wampirza Mama on a Miejsce Mamy, counted in the Fala', () => {
    const match = newMatch();
    run(match, seconds(WAVES.countdown) + 2);
    match.wave = 13;
    run(match, 1, NO_INPUT, [{ player: 0, type: 'ready' }]);
    expect(match.queue.filter((type) => type === 'mother')).toHaveLength(1);
    match.queue = ['mother'];
    match.spawnLeft = 0;
    run(match, 2);
    const mother = match.vampires.find(({ type }) => type === 'mother')!;
    // The Miejsce Mamy of the open Bazar, column 13.
    expect(mother.body.x).toBe(at(13));
  });

  it('makes a part of the vampires elite from Fala 20, paying twice', () => {
    expect(eliteShare(19)).toBe(0);
    expect(eliteShare(20)).toBe(ELITE.share);
    expect(eliteShare(25)).toBeCloseTo(ELITE.share + ELITE.shareStep);
    expect(eliteShare(200)).toBe(ELITE.most);
    const match = quiet(newMatch());
    const armoured = addVampire(match, 'vampire', match.players[0]!.mover.body.x + 30);
    makeElite(vampire(match, armoured)!, 'armoured');
    run(match, 1, { ...NO_INPUT, breath: true });
    expect(vampire(match, armoured)).toBeDefined();
    const id = addVampire(match, 'vampire', match.players[0]!.mover.body.x + 20);
    makeElite(vampire(match, id)!, 'fast');
    expect(vampire(match, id)!.speed).toBeCloseTo(46 * ELITE.fast);
    const events = run(match, 5);
    const [brushes, points] = WAVE_REWARDS.vampire;
    expect(events).toContainEqual(expect.objectContaining({ type: 'defeated', id, brushes: brushes * 2, points: points * 2 }));
  });

  describe('an Inteligentny', () => {
    /** One `distance` px to the right of the only player, on open ground. */
    function clever(distance: number): { match: Match; player: MatchPlayer; id: number } {
      const match = quiet(newMatch());
      const player = match.players[0]!;
      Object.assign(player.mover.body, { x: at(22), y: FLOOR });
      const id = addVampire(match, 'vampire', at(22) + distance);
      makeElite(vampire(match, id)!, 'smart');
      return { match, player, id };
    }
    /** Over its head, on her way down. */
    function over(match: Match, id: number): void {
      const player = match.players[0]!;
      const { x } = vampire(match, id)!.body;
      Object.assign(player.mover.body, { x, y: FLOOR - 4 * TILE, velocityY: 60 });
      player.previousBottom = FLOOR - 4 * TILE;
      player.invulnerableLeft = 0;
    }

    it('jumps aside from a stomp, then is out of breath and the next one gets it', () => {
      const { match, player, id } = clever(20);
      player.invulnerableLeft = Infinity;
      run(match, 2);
      over(match, id);
      run(match, seconds(600));
      const one = vampire(match, id)!;
      expect(one).toBeDefined();
      expect(one.tiredLeft).toBeGreaterThan(ELITE.smart.tired - 700);
      expect(viewOf(match).vampires[0]!.tired).toBe(true);
      over(match, id);
      run(match, seconds(600));
      expect(vampire(match, id)).toBeUndefined();
    });

    it('is ready again after 3 s', () => {
      const { match, player, id } = clever(20);
      player.invulnerableLeft = Infinity;
      run(match, 2);
      over(match, id);
      run(match, seconds(ELITE.smart.dodge.time + ELITE.smart.tired + 900));
      expect(vampire(match, id)!.tiredLeft).toBeLessThanOrEqual(0);
      over(match, id);
      run(match, seconds(600));
      expect(vampire(match, id)).toBeDefined();
    });

    it('waits out of reach of a ready breath, goes in while it recharges, and loses patience in the end', () => {
      const { match, player, id } = clever(90);
      const distance = (): number => Math.abs(vampire(match, id)!.body.x - player.mover.body.x);
      const reach = BREATH.reach + 6;
      let nearest = Infinity;
      for (let step = 0; step < seconds(3000); step++) {
        run(match, 1);
        nearest = Math.min(nearest, distance());
      }
      expect(nearest).toBeGreaterThan(reach);
      const waited = distance();
      player.breath.start(true);
      run(match, seconds(BREATH.duration) + 1);
      expect(vampire(match, id)).toBeDefined();
      run(match, seconds(1500));
      expect(distance()).toBeLessThan(waited);
      // One that has waited too long goes in, breath or not.
      const patient = clever(90);
      run(patient.match, seconds(ELITE.smart.patience + 3000));
      expect(patient.player.garlic + patient.player.hearts).toBeLessThan(4);
    });
  });

  /** A boss next to her, already out, at the start of its pattern. */
  function withBoss(boss: WaveBoss, distance: number): { match: Match; id: number } {
    const match = inWave();
    const id = addVampire(match, 'boss', match.players[0]!.mover.body.x + distance);
    const one = vampire(match, id)!;
    one.boss = boss;
    one.hits = 10;
    one.brain = new BossBrain(boss === 'trytytkaMasked' ? [['rest', 100], ['screamWarning', 500], ['scream', 500], ['shieldWarning', 300], ['shield', 3000]] : (BOSS_PATTERNS[boss] as Beat[]));
    return { match, id };
  }

  it('warns before a scream, which hurts those near, and takes no hit behind its shield', () => {
    const { match, id } = withBoss('trytytkaMasked', 3 * TILE);
    const player = match.players[0]!;
    player.garlic = 0;
    const warned = run(match, seconds(150));
    expect(vampire(match, id)!.brain!.move).toBe('screamWarning');
    expect(warned.filter(({ type }) => type === 'hurt')).toEqual([]);
    const events = run(match, seconds(500));
    expect(events).toContainEqual({ type: 'attack', id, move: 'scream' });
    expect(events).toContainEqual({ type: 'hurt', player: 0, lost: 'heart', by: 'trytytkaMasked' });
    run(match, seconds(1000));
    expect(vampire(match, id)!.brain!.move).toBe('shield');
    player.garlic = 1;
    player.invulnerableLeft = Infinity;
    player.mover.body.x = vampire(match, id)!.body.x - 30;
    player.mover.facing = 1;
    run(match, 1, { ...NO_INPUT, breath: true });
    expect(vampire(match, id)!.hits).toBe(10);
  });

  it("answers a hit with its burst, and Vladimir's flash hurts only those looking at him", () => {
    const { match, id } = withBoss('vladimir', 30);
    const player = match.players[0]!;
    player.invulnerableLeft = Infinity;
    run(match, 1, { ...NO_INPUT, breath: true });
    const boss = vampire(match, id)!;
    expect(boss.hits).toBe(9);
    expect(boss.brain!.move).toBe('hurt');

    const flash = withBoss('vladimir', 4 * TILE);
    const [looking, away] = [quiet(flash.match).players[0]!, null];
    void away;
    flash.match.phase = 'wave';
    const brain = vampire(flash.match, flash.id)!.brain!;
    while (brain.move !== 'flashWarning') brain.next();
    looking.mover.facing = 1;
    looking.garlic = 0;
    const seen = run(flash.match, seconds(900 + 20));
    expect(seen).toContainEqual({ type: 'hurt', player: 0, lost: 'heart', by: 'vladimir' });
    while (brain.move !== 'flashWarning') brain.next();
    looking.mover.facing = -1;
    looking.invulnerableLeft = 0;
    const turned = run(flash.match, seconds(900 + 20));
    expect(turned.filter(({ type }) => type === 'hurt')).toEqual([]);
  });

  it("marks the ground of Vladimir's dive and of Trytytka's bat 1.2 s before; who walks off it is not hurt, who stays is", () => {
    for (const [boss, up, stays] of [['vladimir', 'fly', false], ['trytytka', 'bat', false], ['vladimir', 'fly', true]] as const) {
      const { match, id } = withBoss(boss, 3 * TILE);
      const player = match.players[0]!;
      const one = vampire(match, id)!;
      const brain = one.brain!;
      while (brain.move !== up) brain.next();
      player.invulnerableLeft = 0;
      let marked = 0;
      const hurt: MatchEvent[] = [];
      while (brain.move === up) {
        const events = run(match, 1);
        hurt.push(...events.filter((event) => event.type === 'hurt' && event.by === boss));
        if (!one.mark) continue;
        if (marked++ === 0) {
          expect(one.mark.y, boss).toBe(player.mover.body.y);
          expect(viewOf(match).vampires.find((view) => view.id === id)!.landing).toEqual(one.mark);
          if (!stays) player.mover.body.x += 3 * WAVE_BOSS.dive;
        }
      }
      expect(marked * MATCH.stepMs, boss).toBeGreaterThanOrEqual(WAVE_BOSS.fly.mark - MATCH.stepMs);
      hurt.push(...run(match, 1).filter((event) => event.type === 'hurt' && event.by === boss));
      expect(hurt.length, `${boss} ${stays}`).toBe(stays ? 1 : 0);
    }
  });

  /** One of the bosses of the Wyprawa, come out in a Fala bossa beside her as in a match. */
  function met(boss: WaveBoss, distance = 5 * TILE): { match: Match; player: MatchPlayer; one: WaveVampire } {
    const match = newMatch();
    run(match, seconds(WAVES.countdown) + 2);
    Object.assign(match, { wave: 9, bossesLeft: [boss] });
    run(match, 1, NO_INPUT, [{ player: 0, type: 'ready' }]);
    match.queue = ['boss'];
    run(match, seconds(1000));
    const one = match.vampires.find((vampire) => vampire.boss === boss)!;
    one.emergeLeft = 0;
    const player = match.players[0]!;
    Object.assign(player.mover.body, { x: at(20), y: FLOOR });
    Object.assign(one.body, { x: at(20) + distance, y: FLOOR });
    player.garlic = 0;
    return { match, player, one };
  }
  function until(match: Match, one: WaveVampire, move: BossMove): MatchEvent[] {
    const events: MatchEvent[] = [];
    for (let step = 0; step < seconds(25_000) && one.brain!.move !== move; step++) {
      match.players[0]!.hearts = 3;
      events.push(...run(match, 1));
    }
    expect(one.brain!.move).toBe(move);
    return events;
  }

  it.each(['granny', 'commander', 'collector'] as const)('%s goes through its whole pattern', (boss) => {
    const { match, player, one } = met(boss);
    const moves = new Set<BossMove>();
    for (let step = 0; step < seconds(25_000); step++) {
      player.hearts = 3;
      run(match, 1);
      moves.add(one.brain!.move);
      expect(() => JSON.stringify(viewOf(match))).not.toThrow();
    }
    // Thrown onto its head she may hit it, so there may be more.
    expect([...moves]).toEqual(expect.arrayContaining(BOSS_PATTERNS[boss].map(([move]) => move)));
  });

  it('the Prababcia rolls yarn, calls Nietoperki that go with her, and her shawl lets nothing through', () => {
    const { match, player, one } = met('granny');
    until(match, one, 'roll');
    run(match, 1);
    expect(match.threats.map(({ kind }) => kind)).toContain('yarn');
    until(match, one, 'call');
    expect(match.vampires.filter(({ parent, type }) => parent === one.id && type === 'batling')).toHaveLength(3);
    until(match, one, 'shawl');
    player.invulnerableLeft = Infinity;
    player.garlic = 1;
    Object.assign(player.mover.body, { x: one.body.x - 30, y: FLOOR });
    player.mover.facing = 1;
    player.breath.reset();
    const { hits } = one;
    run(match, 10, { ...NO_INPUT, breath: true });
    expect(player.breath.active).toBe(true);
    expect(one.hits).toBe(hits);
  });

  it('the Komendant loses his armour first, and comes down with two shockwaves', () => {
    const { match, player, one } = met('commander');
    expect(one.armour).toBe(2);
    expect(one.hits).toBe(6);
    until(match, one, 'slam');
    expect(match.threats.filter(({ kind }) => kind === 'wave')).toHaveLength(2);
    until(match, one, 'rest');
    player.invulnerableLeft = Infinity;
    player.garlic = 1;
    Object.assign(player.mover.body, { x: one.body.x - 30, y: FLOOR });
    player.mover.facing = 1;
    player.breath.reset();
    run(match, 1, { ...NO_INPUT, breath: true });
    expect([one.armour, one.hits]).toEqual([1, 6]);
  });

  it('the Poborca pulls her, takes Pędzle in place of a heart, gives them back beaten, and his stamp can be left', () => {
    const { match, player, one } = met('collector');
    player.brushes = 100;
    until(match, one, 'sack');
    run(match, 2);
    expect(player.drift).toBeGreaterThan(0);
    Object.assign(player.mover.body, { x: one.body.x, y: one.body.y });
    player.invulnerableLeft = 0;
    const { hearts } = player;
    const events = run(match, 2);
    expect(events).toContainEqual({ type: 'robbed', player: 0, brushes: 20 });
    expect([player.brushes, player.hearts]).toEqual([80, hearts]);
    until(match, one, 'stamp');
    expect(match.threats.find(({ kind }) => kind === 'stamp')!.wait).toBeGreaterThan(700);
    one.hits = 1;
    one.brain = new BossBrain([['rest', 10_000]]);
    player.invulnerableLeft = Infinity;
    player.garlic = 1;
    match.threats = [];
    Object.assign(player.mover.body, { x: one.body.x - 30, y: FLOOR });
    player.mover.facing = 1;
    player.breath.reset();
    one.shakenLeft = 0;
    const stolen = one.stolen[0]!;
    const end = run(match, 3, { ...NO_INPUT, breath: true });
    // Everything, however many times he got to her.
    expect(end.find(({ type }) => type === 'repaid')).toMatchObject({ player: 0, brushes: stolen });
    expect(stolen).toBeGreaterThanOrEqual(20);
    // What was taken, and the pay for a boss.
    expect(player.brushes).toBeGreaterThanOrEqual(100 + WAVE_REWARDS.boss[0]);
  });

  it('lets Izabela call Wampirki that go with her, and lines and an Ognik duszy come with a boss', () => {
    const { match, id } = withBoss('izabela', 8 * TILE);
    match.players[0]!.invulnerableLeft = Infinity;
    const brain = vampire(match, id)!.brain!;
    while (brain.move !== 'summonWarning') brain.next();
    const events = run(match, seconds(1000 + 50));
    expect(events).toContainEqual({ type: 'attack', id, move: 'summon' });
    expect(match.vampires.filter(({ parent }) => parent === id)).toHaveLength(WAVE_BOSS.summon);
    expect(vampiresLeft(match)).toBe(1);
    const boss = vampire(match, id)!;
    boss.hits = 1;
    boss.brain = new BossBrain([['rest', 10_000]]);
    match.players[0]!.mover.body.x = boss.body.x - 30;
    match.players[0]!.mover.facing = 1;
    run(match, seconds(BREATH_REST));
    const end = run(match, 1, { ...NO_INPUT, breath: true });
    expect(end).toContainEqual(expect.objectContaining({ type: 'soul' }));
    expect(end).toContainEqual(expect.objectContaining({ type: 'crumbled' }));
  });

  it('says a line when it comes out', () => {
    const match = newMatch();
    run(match, seconds(WAVES.countdown) + 2);
    match.wave = 9;
    run(match, 1, NO_INPUT, [{ player: 0, type: 'ready' }]);
    const events = run(match, seconds(1000));
    const line = events.find((event) => event.type === 'line');
    expect(WAVE_BOSS.lines[match.boss!] as readonly string[]).toContain((line as Extract<MatchEvent, { type: 'line' }>).text);
  });
});

describe('Osiągnięcia of Fale (§15.2)', () => {
  it('knows the team ones from when someone was first out and the Strefy were opened', () => {
    const four = newMatch(7, ['A', 'B', 'C', 'D']);
    expect(featsOf(four, 0, 9)).toEqual([]);
    expect(featsOf(four, 0, 15)).toEqual(['fullTeam', 'closedZones']);
    four.firstOut = 10;
    four.firstOpened = 3;
    expect(featsOf(four, 0, 15)).toEqual([]);
    four.allOpened = 9;
    four.players[1]!.feats.onionUps = 5;
    expect(featsOf(four, 0, 3)).toEqual(['allZones']);
    expect(featsOf(four, 1, 3)).toEqual(['onions', 'allZones']);
    expect(featsOf(newMatch(), 0, 30)).toEqual(['closedZones']);
  });

  it('marks Przeklęta for three Klątwy at the end of Fala 15', () => {
    const match = quiet(newMatch());
    const player = match.players[0]!;
    const curses = (Object.keys(UPGRADES) as UpgradeId[]).filter((id) => UPGRADES[id].group === 'curse').slice(0, 3);
    expect(curses).toHaveLength(3);
    for (const id of curses) player.upgrades[id] = 1;
    match.wave = 15;
    match.phase = 'wave';
    match.vampires = [];
    match.queue = [];
    run(match, 2);
    expect(player.feats.cursed15).toBe(true);
    expect(featsOf(match, 0, 15)).toContain('cursed');
  });
});

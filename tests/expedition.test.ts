import { describe, expect, it } from 'vitest';
import { DIFFICULTY, DIRECTOR, EXPEDITION, FOES, RUN_ELITES, THRESHOLDS } from '../src/config/expedition';
import { MATCH, WAVES } from '../src/config/gameplay';
import { strike } from '../src/sim/expedition/combat';
import { eliteChance, mostAlive, spawnFoe, typesHere } from '../src/sim/expedition/director';
import { foeBox, type FoeType, type RunElite } from '../src/sim/expedition/foes';
import { createRun, stepRun, travel } from '../src/sim/expedition/run';
import { difficultyOf, lifeOf, thresholdAt, type Run, type RunCommand } from '../src/sim/expedition/state';
import { NO_INPUT, type PlayerInput } from '../src/sim/player';
import { drawnLand, FLAT } from './drawnLand';

const LAND = drawnLand(FLAT);
const seconds = (count: number): number => Math.round((count * 1000) / MATCH.stepMs);

/** A run past its countdown, with a Zarządca who buys nothing unless `director`. */
function started(players = 1, { director = false, seed = 7 } = {}): Run {
  const run = createRun({ lands: [LAND], seed, nicks: ['A', 'B', 'C', 'D'].slice(0, players) });
  if (!director) mute(run);
  while (run.phase === 'countdown') stepRun(run, []);
  for (const player of run.players) player.invulnerableLeft = 0;
  return run;
}
const mute = (run: Run): void => void (run.director.thinkLeft = Infinity);
function play(run: Run, steps: number, input: Partial<PlayerInput> = {}, commands: RunCommand[] = []): Run['events'] {
  const events: Run['events'] = [];
  for (let at = 0; at < steps; at++) {
    stepRun(run, run.players.map((_, index) => (index === 0 ? { ...NO_INPUT, ...input } : NO_INPUT)), at === 0 ? commands : []);
    events.push(...run.events);
  }
  return events;
}
/** Awake, next to the first player, held still unless told otherwise. */
function foeAt(run: Run, type: FoeType, dx: number, elites: RunElite[] = [], pace = 0) {
  const { x, y } = run.players[0]!.mover.body;
  const foe = spawnFoe(run, type, { x: x + dx, y }, elites, FOES[type].price);
  foe.emergeLeft = 0;
  foe.pace = pace;
  return foe;
}

describe('trudność', () => {
  it('grows with time, players and Krainy, and names its thresholds', () => {
    const run = started();
    const before = difficultyOf(run);
    run.time += 60_000;
    expect(difficultyOf(run)).toBeCloseTo(before + DIFFICULTY.perMinute, 5);
    const alone = difficultyOf(run);
    run.completed = 1;
    expect(difficultyOf(run)).toBeCloseTo(alone * DIFFICULTY.perLand, 5);
    const four = started(4);
    four.time = run.time;
    four.completed = 1;
    expect(difficultyOf(four)).toBeGreaterThan(difficultyOf(run));
    expect(THRESHOLDS[thresholdAt(1)]!.name).toBe('Spokojnie');
    expect(THRESHOLDS[thresholdAt(99)]!.name).toBe('Rani patrzy');
  });

  it('gets to Szaro around the 8th minute of the second Kraina', () => {
    const run = started();
    run.completed = 1;
    run.time = 6.5 * 60_000;
    expect(thresholdAt(difficultyOf(run))).toBe(0);
    run.time = 8.5 * 60_000;
    expect(thresholdAt(difficultyOf(run))).toBe(1);
  });

  it('does not count the countdown', () => {
    const run = createRun({ lands: [LAND], seed: 1, nicks: ['A'] });
    play(run, 60);
    expect(run.time).toBe(0);
  });
});

describe('walka', () => {
  it('fells a Wampirek with one breath at the start, and pays the others half', () => {
    const run = started(2);
    // The other one far enough not to be in the way.
    run.players[1]!.mover.body.x -= 200;
    foeAt(run, 'vampling', 30);
    const events = play(run, 3, { breath: true });
    expect(events.some(({ type }) => type === 'defeated')).toBe(true);
    const full = run.players[0]!.brushes;
    expect(full).toBeGreaterThan(0);
    expect(run.players[1]!.brushes).toBe(Math.max(1, Math.round(full * EXPEDITION.shared)));
    expect(run.beaten).toBe(1);
  });

  it('gives vampires more life later, and takes more blows then', () => {
    expect(lifeOf('vampling', 3)).toBeGreaterThan(2 * FOES.vampling.life);
    const run = started();
    run.time = 20 * 60_000;
    const foe = foeAt(run, 'vampling', 30);
    play(run, 3, { breath: true });
    expect(foe.life).toBeGreaterThan(0);
    expect(foe.life).toBeLessThan(foe.mostLife);
  });

  it('holding the attack breathes again as soon as it may, and never needs Czosnek', () => {
    const run = started();
    const events = play(run, seconds(8), { breath: true });
    expect(events.filter(({ type }) => type === 'used')).toHaveLength(3);
  });

  it('takes one heart for a bite, then a while nothing', () => {
    const run = started();
    foeAt(run, 'vampling', 4);
    play(run, seconds(0.5));
    expect(run.players[0]!.hearts).toBe(EXPEDITION.hearts - 1);
  });

  it('gives a heart back after a time without a hit', () => {
    const run = started();
    run.players[0]!.hearts = 1;
    play(run, seconds(EXPEDITION.regen / 1000) + 2);
    expect(run.players[0]!.hearts).toBe(2);
  });

  it('lets no Broń work in the light of an Oświetleniowiec', () => {
    const run = started();
    const foe = foeAt(run, 'lightVampire', -60);
    foe.facing = 1;
    for (let at = 0; at < seconds(3) && run.players[0]!.arms.blockedLeft === 0; at++) play(run, 1);
    expect(run.players[0]!.arms.blockedLeft).toBeGreaterThan(0);
    expect(play(run, 5, { breath: true }).some(({ type }) => type === 'used')).toBe(false);
    expect(run.players[0]!.hearts).toBe(EXPEDITION.hearts);
  });
});

describe('Dziura', () => {
  it('takes a heart and puts her back on good ground', () => {
    const run = started();
    const { body } = run.players[0]!.mover;
    body.x = 97 * 16;
    play(run, 12);
    const fell = (): boolean => run.events.some(({ type }) => type === 'fell');
    for (let at = 0; at < seconds(3) && !fell(); at++) play(run, 1, { direction: 1 });
    expect(fell()).toBe(true);
    expect(run.players[0]!.hearts).toBe(EXPEDITION.hearts - 1);
    expect(run.players[0]!.state).toBe('standing');
    expect(run.players[0]!.mover.body.y).toBeLessThanOrEqual(15 * 16);
  });
});

describe('Elitarne', () => {
  const blow = { damage: 10, kind: 'garlic' } as const;

  it('Pancerny loses its armour first', () => {
    const run = started();
    const foe = foeAt(run, 'vampling', 60, ['armoured']);
    expect(strike(run, foe, 0, blow)).toBe('armour');
    expect(foe.life).toBe(foe.mostLife);
    expect(strike(run, foe, 0, blow)).toBe('none');
    foe.shakenLeft = 0;
    strike(run, foe, 0, blow);
    foe.shakenLeft = 0;
    strike(run, foe, 0, blow);
    expect(foe.life).toBeLessThan(foe.mostLife);
  });

  it('Olbrzymi is bigger, slower and lives longer', () => {
    const run = started();
    const plain = foeAt(run, 'vampire', 60);
    const giant = foeAt(run, 'vampire', 90, ['giant']);
    expect(giant.mostLife).toBeGreaterThan(plain.mostLife * 3);
    expect(foeBox(giant).top).toBeLessThan(foeBox(plain).top);
  });

  it('Krwiopijca is whole again after a heart', () => {
    const run = started();
    const foe = foeAt(run, 'vampire', 4, ['bloodthirsty']);
    foe.life = 1;
    play(run, 2);
    expect(run.players[0]!.hearts).toBe(EXPEDITION.hearts - 1);
    expect(foe.life).toBe(foe.mostLife);
  });

  it('Szary halves the blows to those near him, not to himself', () => {
    const run = started();
    const near = foeAt(run, 'vampire', 60);
    const grey = foeAt(run, 'vampire', 80, ['grey']);
    strike(run, near, 0, blow);
    strike(run, grey, 0, blow);
    expect(near.mostLife - near.life).toBeCloseTo(10 * RUN_ELITES.grey.taken);
    expect(grey.mostLife - grey.life).toBeCloseTo(10);
  });
});

describe('Zarządca', () => {
  it('sends vampires out of sight, never more than may be alive', () => {
    const run = started(1, { director: true });
    let most = 0;
    let spawned = 0;
    for (let at = 0; at < seconds(120); at++) {
      stepRun(run, [NO_INPUT]);
      run.players[0]!.hearts = 3;
      const { x, y } = run.players[0]!.mover.body;
      for (const event of run.events) {
        if (event.type !== 'spawned') continue;
        const foe = run.foes.find(({ id }) => id === event.id)!;
        if (foe.parent !== null) continue;
        spawned++;
        expect(Math.abs(foe.body.x - x) > DIRECTOR.sight.x - 2 || Math.abs(foe.body.y - y) > DIRECTOR.sight.y - 2).toBe(true);
      }
      most = Math.max(most, run.foes.filter(({ parent }) => parent === null).length);
    }
    expect(spawned).toBeGreaterThan(8);
    expect(most).toBeLessThanOrEqual(mostAlive(run) + 1);
  });

  it('has no Elitarne before Szaro', () => {
    expect(eliteChance(1.9)).toBe(0);
    expect(eliteChance(2.1)).toBeGreaterThan(0);
    expect(eliteChance(99)).toBe(RUN_ELITES.mostChance);
  });

  it('knows the special vampires of the Kraina, and all of them from the second Pętla', () => {
    const run = started();
    expect(typesHere(run)).not.toContain('waterVampire');
    run.land = { ...run.land, natives: ['waterVampire'] };
    expect(typesHere(run)).toContain('waterVampire');
    expect(typesHere(run)).not.toContain('lightVampire');
    run.completed = 4;
    expect(typesHere(run)).toContain('lightVampire');
  });
});

describe('drużyna', () => {
  it('starts alone with a Cebula, and stands up by it once', () => {
    const run = started();
    expect(run.players[0]!.onions).toBe(1);
    run.players[0]!.hearts = 1;
    foeAt(run, 'vampling', 4);
    play(run, 2);
    expect(run.players[0]!.state).toBe('downed');
    expect(run.phase).toBe('play');
    run.foes = [];
    play(run, seconds(WAVES.onionDown / 1000) + 2);
    expect(run.players[0]!.state).toBe('standing');
    run.players[0]!.hearts = 1;
    run.players[0]!.invulnerableLeft = 0;
    foeAt(run, 'vampling', 4);
    expect(play(run, 2).at(-1)).toEqual({ type: 'over', won: false });
  });

  it('brings a Wyłączona back in the next Kraina with half her hearts and her Pędzle', () => {
    const run = started(2);
    const fallen = run.players[1]!;
    fallen.brushes = 40;
    fallen.state = 'downed';
    fallen.hearts = 0;
    fallen.downedLeft = 100;
    play(run, 30);
    expect(fallen.state).toBe('out');
    travel(run);
    expect(fallen.state).toBe('standing');
    expect(fallen.hearts).toBe(2);
    expect(fallen.brushes).toBe(40);
    expect(run.completed).toBe(1);
  });

  it('is the same again from the same seed and inputs', () => {
    const once = (): string => {
      const run = started(2, { director: true, seed: 99 });
      play(run, seconds(40), { direction: 1, breath: true });
      return JSON.stringify([run.players.map(({ mover, hearts, brushes }) => [mover.body.x, hearts, brushes]), run.foes.map(({ id, body }) => [id, body.x, body.y])]);
    };
    expect(once()).toBe(once());
  });
});

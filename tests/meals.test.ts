import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BREATH, CLASS_UNLOCKS, HEROINE, MATCH, MEALS, TILE, WAVES } from '../src/config/gameplay';
import type { ClassId } from '../src/sim/classes';
import { digest, drawMeal, falePhrase, MEAL_IDS, type MealId } from '../src/sim/meals';
import { breathArea, createMatch, earnedClasses, stepMatch, type Match, type MatchCommand, type MatchEvent, type MatchPlayer } from '../src/sim/match';
import { NO_INPUT } from '../src/sim/player';
import { shopOf, viewOf } from '../src/sim/protocol';
import { createDice } from '../src/sim/random';
import { createVampire } from '../src/sim/vampire';
import { parseWaves } from '../src/sim/waves';
import { drawn } from './drawn';

const DEFINITIONS = parseWaves(JSON.parse(readFileSync('public/waves/waves.json', 'utf8')) as unknown);
/** Everyone in one Strefa, Pan Stanisław at the far end. */
const DISTRICT = drawn(
  [
    '##############################',
    ...Array.from({ length: 8 }, () => '#............................#'),
    '#ZSSSSSSEEEEEDHVKMKKKLA...O..#',
    '##############################',
  ],
  ['Bazar'],
);
const FLOOR = 10 * TILE;
const at = (column: number): number => (column + 0.5) * TILE;
const [HULIA, STANISLAW] = [at(14), at(26)];

function match(classes: ClassId[] = ['basic'], seed = 7): Match {
  const made = createMatch({ district: DISTRICT, waves: DEFINITIONS, seed, nicks: classes.map((_, index) => `Lomdi${index}`), classes });
  made.phase = 'break';
  made.phaseLeft = Infinity;
  for (const player of made.players) {
    player.brushes = 1000;
    player.mover.body.x = STANISLAW;
  }
  return made;
}
function run(made: Match, steps = 1, ...commands: MatchCommand[]): MatchEvent[] {
  const events: MatchEvent[] = [];
  for (let step = 0; step < steps; step++) {
    stepMatch(made, made.players.map(() => NO_INPUT), step === 0 ? commands : []);
    events.push(...made.events);
  }
  return events;
}
const eat = (made: Match, player = 0): MatchEvent[] => run(made, 1, { player, type: 'meal' });
const buy = (made: Match, item: 'soup' | 'onion', player = 0): MatchEvent[] => run(made, 1, { player, type: 'buy', item });
const refusals = (events: MatchEvent[]): string[] => events.flatMap((event) => (event.type === 'refused' ? [event.reason] : []));
/** A whole Fala beaten at once: into it, and out into the next Przerwa. */
function throughWave(made: Match): void {
  made.phaseLeft = 0;
  run(made);
  expect(made.phase).toBe('wave');
  for (let step = 0; made.phase === 'wave' && step < 10; step++) {
    made.queue = [];
    made.vampires = [];
    run(made);
  }
  expect(made.phase).toBe('break');
  made.phaseLeft = Infinity;
}
/** Seeds until Pan Stanisław serves this one. */
function served(id: MealId, classes: ClassId[] = ['basic', 'basic']): { made: Match; player: MatchPlayer; waves: number } {
  for (let seed = 1; seed < 400; seed++) {
    const made = match(classes, seed);
    const event = eat(made).find((one) => one.type === 'meal');
    if (event?.type === 'meal' && event.id === id) return { made, player: made.players[0]!, waves: event.waves };
  }
  throw new Error(`never served: ${id}`);
}

describe('drawing a Posiłek (§19.1)', () => {
  it('keeps to the odds of the qualities, and gives each of the six as often', () => {
    const dice = createDice(11);
    const draws = Array.from({ length: 6000 }, () => drawMeal(dice, false));
    for (const [quality, odds] of Object.entries(MEALS.odds)) {
      const got = draws.filter((draw) => draw.quality === quality);
      expect(got.length / 60).toBeGreaterThan(odds * 0.8);
      expect(got.length / 60).toBeLessThan(odds * 1.2);
      expect(new Set(got.map(({ waves }) => waves))).toEqual(new Set([MEALS.waves[quality as keyof typeof MEALS.waves]]));
    }
    for (const id of MEAL_IDS) expect(draws.filter((draw) => draw.id === id).length).toBeGreaterThan(800);
  });

  it('serves no Pierogi to a player alone', () => {
    const dice = createDice(3);
    expect(new Set(Array.from({ length: 500 }, () => drawMeal(dice, true).id))).toEqual(new Set(MEAL_IDS.filter((id) => id !== 'dumplings')));
  });

  it('costs 10 Pędzli every time, once in a Przerwa', () => {
    const made = match();
    expect(eat(made)).toContainEqual(expect.objectContaining({ type: 'meal', price: 10 }));
    expect(made.players[0]!.brushes).toBe(990);
    expect(refusals(eat(made))).toEqual(['eaten']);
    expect(made.players[0]!.brushes).toBe(990);
    throughWave(made);
    const before = made.players[0]!.brushes;
    made.players[0]!.mover.body.x = STANISLAW;
    eat(made);
    expect(made.players[0]!.brushes).toBe(before - 10);
  });

  it('needs her at his Stanowisko, in a Przerwa, with the Pędzle for it', () => {
    const made = match();
    made.players[0]!.mover.body.x = HULIA;
    expect(refusals(eat(made))).toEqual(['far']);
    made.players[0]!.mover.body.x = STANISLAW;
    made.players[0]!.brushes = 9;
    expect(refusals(eat(made))).toEqual(['brushes']);
    expect(made.players[0]!.meals).toEqual({});
  });
});

describe('how long it works (§19.1)', () => {
  it('counts the Fale down, first the next one, and ends after its last', () => {
    const { made, player, waves } = served('broth');
    expect(player.meals).toEqual({ broth: waves });
    expect(player.mover.runSpeed).toBeCloseTo(HEROINE.runSpeed * 1.25);
    for (let left = waves - 1; left > 0; left--) {
      throughWave(made);
      expect(player.meals).toEqual({ broth: left });
      expect(player.mover.runSpeed).toBeCloseTo(HEROINE.runSpeed * 1.25);
    }
    throughWave(made);
    expect(player.meals).toEqual({});
    expect(player.mover.runSpeed).toBe(HEROINE.runSpeed);
  });

  it('adds the Fale of the same one, not its effect, and tells everyone', () => {
    const { made, player, waves } = served('broth', ['foodie', 'basic']);
    for (let count = 1; count < 5; count++) eat(made);
    const again = player.meals.broth!;
    expect(again).toBeGreaterThanOrEqual(waves);
    expect(player.mover.runSpeed).toBeCloseTo(HEROINE.runSpeed * 1.25);
    expect(viewOf(made).players[0]!.meals).toEqual(player.meals);
    expect(digest({ broth: 1, chicken: 3 })).toEqual({ chicken: 2 });
  });

  it('names the Fale in Polish', () => {
    expect([1, 2, 4, 5, 12, 22].map(falePhrase)).toEqual(['1 Falę', '2 Fale', '4 Fale', '5 Fal', '12 Fal', '22 Fale']);
  });
});

describe('what each does (§19.2)', () => {
  it('Kotlet: a heart now, taken back at the end, but never the last', () => {
    const { made, player, waves } = served('cutlet');
    expect(player).toMatchObject({ hearts: WAVES.hearts + 1, maxHearts: WAVES.hearts + 1 });
    for (let left = waves; left > 0; left--) throughWave(made);
    expect(player).toMatchObject({ hearts: WAVES.hearts, maxHearts: WAVES.hearts });
    // With one heart in all (Klątwy) it stays with her.
    Object.assign(player, { meals: { cutlet: 1 }, maxHearts: 1, hearts: 1 });
    throughWave(made);
    expect(player).toMatchObject({ hearts: 1, maxHearts: 1 });
  });

  it('Kotlet drawn again while it works gives no second heart', () => {
    const { made, player } = served('cutlet', ['foodie', 'basic']);
    for (let count = 1; count < 5; count++) eat(made);
    expect(player.maxHearts).toBe(WAVES.hearts + 1);
  });

  it('Pierogi double the Wskrzeszanie, Gulasz lengthens the breath', () => {
    expect(served('dumplings').player.reviveRate).toBe(2);
    const reach = (meals: MatchPlayer['meals']): number => {
      const made = match();
      const player = made.players[0]!;
      Object.assign(player, { meals });
      player.mover.body.x = at(9);
      stepMatch(made, [{ ...NO_INPUT, breath: true }], []);
      const area = breathArea(made, player)!;
      return area.right - area.left;
    };
    expect(reach({})).toBeCloseTo(BREATH.reach);
    expect(reach({ goulash: 1 })).toBeCloseTo(BREATH.reach * 1.4);
  });

  it('Kurczak lifts a jump by half its height', () => {
    expect(served('chicken').player.mover.jump.speed ** 2 / HEROINE.jumpSpeed ** 2).toBeCloseTo(1.5);
  });

  it('Kulki let one hit in five miss, with the moment of safety after it', () => {
    const made = match();
    made.phase = 'wave';
    const player = made.players[0]!;
    const hits = (meals: MatchPlayer['meals']): { hurt: number; dodged: number } => {
      const count = { hurt: 0, dodged: 0 };
      for (let turn = 0; turn < 500; turn++) {
        Object.assign(player, { meals, hearts: 3, garlic: 0, state: 'standing', invulnerableLeft: 0, thrownLeft: 0 });
        Object.assign(player.mover.body, { x: at(10), y: FLOOR, velocityX: 0, velocityY: 0 });
        const vampire = createVampire(1000 + turn, 'vampling', at(10), FLOOR, 1, 0);
        vampire.emergeLeft = 0;
        made.vampires = [vampire];
        for (const event of run(made)) {
          if (event.type === 'hurt') count.hurt++;
          if (event.type !== 'dodged') continue;
          count.dodged++;
          expect(player.invulnerableLeft).toBeGreaterThan(WAVES.invulnerable - 2 * MATCH.stepMs);
          expect(player.hearts).toBe(3);
        }
      }
      return count;
    };
    const plain = hits({});
    expect(plain.dodged).toBe(0);
    expect(plain.hurt).toBeGreaterThan(400);
    const fed = hits({ fishBalls: 1 });
    expect(fed.dodged + fed.hurt).toBe(plain.hurt);
    expect(fed.dodged / plain.hurt).toBeGreaterThan(0.14);
    expect(fed.dodged / plain.hurt).toBeLessThan(0.26);
  });
});

describe('Hulia is offended (§19.1)', () => {
  it('sells nothing for the rest of this Przerwa and the whole next one, to her only', () => {
    const made = match(['basic', 'basic']);
    const [player, friend] = made.players as [MatchPlayer, MatchPlayer];
    const visit = (): void => {
      for (const one of made.players) Object.assign(one, { hearts: 1, onions: 0, brushes: 1000 }), (one.mover.body.x = HULIA);
    };
    visit();
    // Before the Posiłek she does sell: the order counts.
    expect(refusals(buy(made, 'soup'))).toEqual([]);
    player.mover.body.x = STANISLAW;
    eat(made);
    visit();
    expect([...refusals(buy(made, 'soup')), ...refusals(buy(made, 'onion'))]).toEqual(['offended', 'offended']);
    expect(refusals(buy(made, 'soup', 1))).toEqual([]);
    expect([shopOf(made, player).hulia, shopOf(made, friend).hulia]).toEqual(['offended', null]);
    throughWave(made);
    visit();
    expect(refusals(buy(made, 'onion'))).toEqual(['offended']);
    throughWave(made);
    visit();
    expect(refusals(buy(made, 'onion'))).toEqual([]);
  });
});

describe('the Łasuch at the table (§19.3)', () => {
  it('eats five times in a Przerwa, and never buys from Hulia', () => {
    const made = match(['foodie']);
    expect(shopOf(made, made.players[0]!)).toMatchObject({ meal: 10, mealsLeft: 5, hulia: 'foodie' });
    for (let count = 0; count < 5; count++) expect(refusals(eat(made))).toEqual([]);
    expect(refusals(eat(made))).toEqual(['eaten']);
    made.players[0]!.mover.body.x = HULIA;
    made.players[0]!.hearts = 1;
    expect(refusals(buy(made, 'soup'))).toEqual(['foodie']);
  });

  it('is earned by 3 Posiłki in one Mecz', () => {
    const made = match();
    const player = made.players[0]!;
    for (let count = 0; count < CLASS_UNLOCKS.foodie; count++) {
      expect(earnedClasses(player)).toEqual([]);
      player.mover.body.x = STANISLAW;
      eat(made);
      if (count < CLASS_UNLOCKS.foodie - 1) throughWave(made);
    }
    expect(earnedClasses(player)).toEqual(['foodie']);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BREATH, CLASS_UNLOCKS, HEROINE, MATCH, SHOP, TILE, WAVES } from '../src/config/gameplay';
import { accessoryOf, CLASS_IDS, classIn, isClassId, parseEarned, UNLOCK_HINTS, type ClassId } from '../src/sim/classes';
import { applyUpgrade, breathArea, createMatch, earnedClasses, stepMatch, type Match, type MatchCommand, type MatchEvent, type MatchPlayer } from '../src/sim/match';
import { NO_INPUT, type PlayerInput } from '../src/sim/player';
import { shopOf, viewOf } from '../src/sim/protocol';
import { createDice } from '../src/sim/random';
import { deal, emptyShop, gamblePrice, priceOf } from '../src/sim/shop';
import { isCurse, UPGRADES, type UpgradeId } from '../src/sim/upgrades';
import { createVampire } from '../src/sim/vampire';
import { parseWaves } from '../src/sim/waves';
import { classTraits, runTraits } from '../src/fale/classScreen';
import { drawn } from './drawn';

const DEFINITIONS = parseWaves(JSON.parse(readFileSync('public/waves/waves.json', 'utf8')) as unknown);
/** Bazar with Dadi, Sovereign and the Uliczny artysta, Kramy behind a wall of Szare bloki. */
const DISTRICT = drawn([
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
]);
const FLOOR = 11 * TILE;
const at = (column: number): number => (column + 0.5) * TILE;

/** A Przerwa that does not end by itself, with these Ulepszenia for the first player. */
function match(classes: ClassId[], upgrades: UpgradeId[] = []): Match {
  const made = createMatch({ district: DISTRICT, waves: DEFINITIONS, seed: 7, nicks: classes.map((_, index) => `Lomdi${index}`), classes });
  made.phase = 'break';
  made.phaseLeft = Infinity;
  for (const id of upgrades) applyUpgrade(made, made.players[0]!, id);
  return made;
}
const first = (classId: ClassId, upgrades: UpgradeId[] = []): MatchPlayer => match([classId], upgrades).players[0]!;
const times = (id: UpgradeId, count: number): UpgradeId[] => Array.from({ length: count }, () => id);

function run(made: Match, steps: number, inputs: PlayerInput[] = [NO_INPUT], commands: MatchCommand[] = []): MatchEvent[] {
  const events: MatchEvent[] = [];
  for (let step = 0; step < steps; step++) {
    stepMatch(made, inputs, step === 0 ? commands : []);
    events.push(...made.events);
  }
  return events;
}

/** How high she gets with the button held, in px. */
function jumpHeight(made: Match): number {
  const { body } = made.players[0]!.mover;
  body.x = at(11);
  body.y = FLOOR;
  run(made, 5);
  const ground = body.y;
  let top = ground;
  for (let step = 0; step < 60; step++) {
    run(made, 1, [{ ...NO_INPUT, jump: true }]);
    top = Math.min(top, body.y);
  }
  return ground - top;
}

describe('Klasy (§17)', () => {
  it('leave the Podstawowa as she was, also when no Klasa is given', () => {
    const plain = createMatch({ district: DISTRICT, waves: DEFINITIONS, seed: 7, nicks: ['Lomdi'] }).players[0]!;
    expect(plain).toMatchObject({ classId: 'basic', hearts: WAVES.hearts, maxHearts: WAVES.hearts, garlic: 1, maxGarlic: 1, reviveRate: 1 });
    expect(plain.mover.runSpeed).toBe(HEROINE.runSpeed);
    expect(plain.mover.jump.speed).toBe(HEROINE.jumpSpeed);
    expect(plain.breath.cooldown).toBe(BREATH.cooldown);
  });

  it('change only what is theirs at the start', () => {
    expect(first('medic').mover.runSpeed).toBeCloseTo(162.5);
    expect(first('medic').breath.cooldown).toBe(5000);
    expect(first('tank')).toMatchObject({ hearts: 5, maxHearts: 5 });
    expect(first('tank').mover.runSpeed).toBeCloseTo(91);
    expect(first('gambler')).toMatchObject({ hearts: 3, maxGarlic: 1, reviveRate: 1 });
    // She may carry two, but starts with one like everyone.
    expect(first('garlicFan')).toMatchObject({ garlic: 1, maxGarlic: 2 });
    expect(first('garlicFan').breath.cooldown).toBe(2000);
  });

  it('are each player her own, and everyone sees them', () => {
    const made = match(['tank', 'medic']);
    expect(made.players.map(({ maxHearts }) => maxHearts)).toEqual([5, 3]);
    expect(viewOf(made).players.map(({ classId }) => classId)).toEqual(['tank', 'medic']);
  });

  it('really run at their speed', () => {
    const ran = (classId: ClassId): number => {
      const made = match([classId]);
      run(made, 30, [{ ...NO_INPUT, direction: 1 }]);
      return made.players[0]!.mover.body.velocityX;
    };
    expect(ran('basic')).toBeCloseTo(130);
    expect(ran('medic')).toBeCloseTo(162.5);
    expect(ran('tank')).toBeCloseTo(91);
  });

  it('lower the jump of the Fanatyk by 15% of its height, still onto a ledge 3 tiles up', () => {
    const basic = jumpHeight(match(['basic']));
    const fan = jumpHeight(match(['garlicFan']));
    expect(fan / basic).toBeCloseTo(0.85, 1);
    expect(fan).toBeGreaterThan(3 * TILE);
    // Sprężyna gives her the same tile as everyone.
    expect(Math.abs(jumpHeight(match(['garlicFan'], ['spring'])) - fan - TILE)).toBeLessThan(1);
  });

  it('reach less far with the breath: Medyk half, Fanatyk three quarters', () => {
    const reach = (classId: ClassId, upgrades: UpgradeId[] = []): number => {
      const made = match([classId], upgrades);
      made.players[0]!.mover.body.x = at(3);
      run(made, 1, [{ ...NO_INPUT, breath: true }]);
      const area = breathArea(made, made.players[0]!)!;
      return area.right - area.left;
    };
    expect(reach('medic')).toBeCloseTo(22);
    expect(reach('garlicFan')).toBeCloseTo(33);
    expect(reach('medic', times('far', 3))).toBeCloseTo(55);
  });
});

describe('a Klasa with Ulepszenia (§17.2)', () => {
  it('adds the parts up: Lekkie stopy III bring the Tank back to the speed of the Podstawowa', () => {
    expect(first('tank', times('lightFeet', 3)).mover.runSpeed).toBeCloseTo(HEROINE.runSpeed);
    expect(first('medic', times('lightFeet', 3)).mover.runSpeed).toBeCloseTo(HEROINE.runSpeed * 1.55);
  });

  it('takes Oddech jak smok off the cooldown of the Klasa', () => {
    const cooldown = (classId: ClassId): number => first(classId, times('dragon', 3)).breath.cooldown;
    expect(cooldown('basic')).toBeCloseTo(1200);
    expect(cooldown('medic')).toBeCloseTo(2000);
    expect(cooldown('garlicFan')).toBeCloseTo(800);
  });

  it('adds what the Klasa has already: Szybkie ręce, Zapas, Mocne serce', () => {
    expect(first('basic', ['quickHands']).reviveRate).toBe(2);
    expect(first('medic', ['quickHands']).reviveRate).toBe(3);
    expect(first('basic', ['stock']).maxGarlic).toBe(2);
    expect(first('garlicFan', ['stock']).maxGarlic).toBe(3);
    expect(first('tank', times('strongHeart', 2))).toMatchObject({ hearts: 7, maxHearts: 7 });
  });

  it('keeps the Klasa when she comes back in a Przerwa after a Wyłączenie', () => {
    const made = match(['tank', 'basic']);
    const tank = made.players[0]!;
    tank.state = 'out';
    made.phase = 'wave';
    made.queue = [];
    made.vampires = [];
    run(made, 1, [NO_INPUT, NO_INPUT]);
    expect(made.phase).toBe('break');
    expect(tank).toMatchObject({ state: 'standing', hearts: 5, maxHearts: 5 });
    expect(tank.mover.runSpeed).toBeCloseTo(91);
  });
});

describe('what Klasy do in a Mecz', () => {
  it('the Medyk raises a fallen player in 1.5 s, in 1 s with Szybkie ręce', () => {
    const steps = (upgrades: UpgradeId[]): number => {
      const made = match(['medic', 'basic'], upgrades);
      const [medic, fallen] = made.players;
      medic!.mover.body.x = at(11);
      fallen!.mover.body.x = at(11);
      fallen!.state = 'downed';
      fallen!.hearts = 0;
      fallen!.downedLeft = WAVES.downed;
      let count = 0;
      while (fallen!.state === 'downed' && count < 600) {
        run(made, 1, [{ ...NO_INPUT, interact: true }, NO_INPUT]);
        count++;
      }
      return count;
    };
    expect(steps([])).toBe(Math.round(1500 / MATCH.stepMs));
    expect(steps(['quickHands'])).toBe(Math.round(1000 / MATCH.stepMs));
  });

  it('the Fanatyk buys a second Czosnek at Dadi, and a hit takes only one', () => {
    const made = match(['garlicFan']);
    const fan = made.players[0]!;
    fan.mover.body.x = at(9);
    fan.brushes = 100;
    const buy: MatchCommand = { player: 0, type: 'buy', item: 'garlic' };
    expect(run(made, 1, [NO_INPUT], [buy])).toContainEqual(expect.objectContaining({ type: 'bought', item: 'garlic' }));
    expect(fan.garlic).toBe(2);
    expect(run(made, 1, [NO_INPUT], [buy])).toContainEqual({ type: 'refused', player: 0, reason: 'full' });
    const vampire = createVampire(made.nextId++, 'vampling', fan.mover.body.x, fan.mover.body.y, 1, 0);
    vampire.emergeLeft = 0;
    made.vampires.push(vampire);
    expect(run(made, 2)).toContainEqual({ type: 'hurt', player: 0, lost: 'garlic', by: 'vampling' });
    expect(fan).toMatchObject({ garlic: 1, hearts: 3 });
  });
});

describe('earning a Klasa in one Mecz (§17.4)', () => {
  const buy: MatchCommand = { player: 0, type: 'buy', item: 'garlic' };

  it('has a way to every Klasa but the Podstawowa, which everyone has', () => {
    expect(Object.keys(UNLOCK_HINTS).sort()).toEqual(CLASS_IDS.filter((id) => id !== 'basic').sort());
    expect(first('basic').earning).toEqual({ hits: 0, duds: 0, garlicBought: 0, meals: 0 });
    expect(earnedClasses(first('basic'))).toEqual([]);
  });

  it('gives the Tank for 10 hits, those into Czosnek too', () => {
    const made = match(['basic']);
    const player = made.players[0]!;
    const bite = (): void => {
      player.invulnerableLeft = 0;
      player.hearts = 3;
      const vampire = createVampire(made.nextId++, 'vampling', player.mover.body.x, player.mover.body.y, 1, 0);
      vampire.emergeLeft = 0;
      made.vampires = [vampire];
      run(made, 1);
    };
    bite();
    expect(player).toMatchObject({ garlic: 0, earning: { hits: 1 } });
    for (let hit = 2; hit < CLASS_UNLOCKS.tank; hit++) bite();
    expect(earnedClasses(player)).toEqual([]);
    bite();
    expect(earnedClasses(player)).toEqual(['tank']);
  });

  it('gives the Fanatyk for 5 Czosnki bought, not for those refused', () => {
    const made = match(['basic']);
    const player = made.players[0]!;
    player.mover.body.x = at(9);
    player.brushes = 500;
    run(made, 1, [NO_INPUT], [buy]);
    expect(player.earning.garlicBought).toBe(0);
    for (let count = 0; count < CLASS_UNLOCKS.garlicFan; count++) {
      expect(earnedClasses(player)).toEqual([]);
      player.garlic = 0;
      run(made, 1, [NO_INPUT], [buy]);
    }
    expect(earnedClasses(player)).toEqual(['garlicFan']);
  });

  it('gives the Hazardzista for 3 draws of nothing or something useless, the same one twice too', () => {
    const made = match(['basic']);
    made.junk = ['Kapelusz z czosnku'];
    made.open.add('kramy');
    const player = made.players[0]!;
    player.mover.body.x = at(20);
    player.brushes = 100_000;
    let duds = 0;
    for (let draw = 0; draw < 40; draw++) {
      const drawn = run(made, 1, [NO_INPUT], [{ player: 0, type: 'gamble' }]).find((event) => event.type === 'gambled');
      if (drawn?.type === 'gambled' && drawn.result !== 'upgrade') duds++;
      expect(earnedClasses(player).includes('gambler')).toBe(duds >= CLASS_UNLOCKS.gambler);
    }
    expect(duds).toBeGreaterThan(CLASS_UNLOCKS.gambler);
    expect(player.junk).toEqual(['Kapelusz z czosnku']);
  });

  it('gives the Medyk for 2 Wskrzeszenia', () => {
    const player = first('basic');
    player.revives = 1;
    expect(earnedClasses(player)).toEqual([]);
    player.revives = 2;
    expect(earnedClasses(player)).toEqual(['medic']);
  });

  it('reads only real Klasy from the database', () => {
    expect(parseEarned('["tank","basic","toString","pirate",3]')).toEqual(['tank']);
    expect(parseEarned('{}')).toEqual([]);
    expect(isClassId('basic')).toBe(true);
    expect(isClassId('constructor')).toBe(false);
  });
});

describe('the prices of the Hazardzista (§17.3)', () => {
  it('halves the draws, with what each next one adds', () => {
    expect([0, 1, 2, 3].map((count) => gamblePrice(count, 'gambler'))).toEqual([6, 8, 10, 12]);
    expect([0, 1, 2, 3].map((count) => gamblePrice(count))).toEqual([12, 16, 20, 24]);
  });

  it('makes every card of Sovereign 25% dearer, 5% cheaper with Pośpiech', () => {
    const prices = (['far', 'stock', 'cloud', 'mask'] as const).map((id) => priceOf({}, id, 'gambler'));
    expect(prices).toEqual([25, 50, 100, 188]);
    expect(priceOf({ hurry: 1 }, 'far', 'gambler')).toBe(19);
    expect(priceOf({}, 'fragile', 'gambler')).toBe(0);
    const shop = emptyShop();
    deal(createDice(5), {}, shop, 5, 'gambler');
    for (const card of shop.cards) if (!isCurse(card!.id)) expect(card!.price).toBe(Math.round(SHOP.prices[UPGRADES[card!.id].quality] * 1.25));
  });

  it('charges what the shop shows, and leaves Czerwień I and Przelosowanie alone', () => {
    const made = match(['gambler']);
    const gambler = made.players[0]!;
    gambler.brushes = 500;
    made.open.add('kramy');
    expect(shopOf(made, gambler)).toMatchObject({ gamble: 6, red: SHOP.red, reroll: SHOP.reroll, garlic: SHOP.garlic });
    gambler.mover.body.x = at(20);
    expect(run(made, 1, [NO_INPUT], [{ player: 0, type: 'gamble' }])).toContainEqual(expect.objectContaining({ type: 'gambled', price: 6 }));
    expect(gambler.brushes).toBe(494);
    gambler.mover.body.x = at(11);
    run(made, 1, [NO_INPUT], [{ player: 0, type: 'reroll' }]);
    expect(gambler.brushes).toBe(489);
    for (const card of gambler.shop.cards) if (!isCurse(card!.id)) expect(card!.price).toBe(priceOf(gambler.upgrades, card!.id, 'gambler'));
  });
});

describe('the Łasuch (§19.3)', () => {
  it('pays half as much again for the cards of Sovereign', () => {
    expect((['far', 'stock', 'cloud', 'mask'] as const).map((id) => priceOf({}, id, 'foodie'))).toEqual([30, 60, 120, 225]);
    expect(shopOf(match(['foodie']), first('foodie'))).toMatchObject({ red: SHOP.red, reroll: SHOP.reroll, gamble: SHOP.gamble });
  });

  it('is only for Fale: in a Wyprawa she plays the Podstawowa', () => {
    expect(classIn('foodie', true)).toBe('basic');
    expect(classIn('foodie', false)).toBe('foodie');
    expect(CLASS_IDS.filter((id) => classIn(id, true) !== id)).toEqual(['foodie']);
  });
});

describe('the window of Klasy (§17.5)', () => {
  it('tells the gains first, then the costs, from the numbers of the game', () => {
    const texts = (id: ClassId) => classTraits(id).map(({ good, text }) => `${good ? '+' : '-'} ${text}`);
    expect(texts('basic')).toEqual([]);
    expect(texts('medic')).toEqual(['+ Tempo wskrzeszania ×2', '+ +25% prędkości', '- −50% zasięgu oddechu', '- Oddech co 5 s zamiast 3 s']);
    expect(texts('tank')).toEqual(['+ Serca: 5 zamiast 3', '- −30% prędkości']);
    expect(texts('gambler')).toEqual(['+ −50% ceny losu u artysty', '- +25% ceny kart u Sovereigna']);
    expect(texts('garlicFan')).toEqual(['+ Najwięcej Czosnków: 2 zamiast 1', '+ Oddech co 2 s zamiast 3 s', '- −15% wysokości skoku', '- −25% zasięgu oddechu']);
    expect(texts('foodie')).toEqual(['+ Posiłki w Przerwie: 5 zamiast 1', '- +50% ceny kart u Sovereigna', '- Hulia nic ci nie sprzeda']);
  });

  it('tells for a Wyprawa what holds there', () => {
    const texts = (id: ClassId) => runTraits(id).map(({ good, text }) => `${good ? '+' : '-'} ${text}`);
    expect(texts('basic')).toEqual([]);
    expect(texts('medic')).toEqual(['+ Na start Nóż do czosnku zamiast oddechu', '+ Tempo wskrzeszania ×2', '+ +25% prędkości', '- Twoja Broń zadaje −25% obrażeń', '- Twoja Broń ma −25% zasięgu']);
    expect(texts('tank')).toEqual(['+ Serca: 5 zamiast 3', '- −30% prędkości']);
    expect(texts('gambler')).toEqual(['+ Na start dodatkowo losowa Broń', '+ 15% szans na lepszą jakość ze Skrzynki', '+ −50% ceny losu u artysty', '- +15% ceny Skrzynek', '- +25% ceny kart u Sovereigna']);
    expect(texts('garlicFan')).toEqual([
      '+ Na start dodatkowo Ząbki czosnku', '+ Czosnkowa Broń odnawia się o 33% krócej', '+ Czosnkowa Broń zostawia słabe Zaczadzenie',
      '- −15% wysokości skoku', '- Każda inna Broń zadaje −25% obrażeń', '- −25% zasięgu oddechu',
    ]);
  });
});

it('every Klasa but the Podstawowa has the sheet of its Akcesorium (§17.6)', () => {
  const { spritesheets } = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as { spritesheets: Record<string, { frameWidth: number }> };
  const without = CLASS_IDS.filter((id) => accessoryOf(id) === null);
  expect(without).toEqual(['basic']);
  for (const id of CLASS_IDS) if (id !== 'basic') expect(spritesheets[accessoryOf(id)!]).toMatchObject({ frameWidth: 32 });
});

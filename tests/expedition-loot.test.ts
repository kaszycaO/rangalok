import { describe, expect, it } from 'vitest';
import { readLands } from '../server/lands';
import { CHESTS, EXPEDITION, FIND_EFFECTS, GATES, STARTING_WEAPON, WEAPONS } from '../src/config/expedition';
import { HEROINE, PLAYER_LIMITS } from '../src/config/gameplay';
import type { ClassId } from '../src/sim/classes';
import { strike } from '../src/sim/expedition/combat';
import { CURSE_IDS, drawLoot, drawQuality, drawStartingWeapon, fading, FIND_IDS, FINDS, isWeapon, lootOf, wants, WEAPON_FINDS, WEAPON_IDS, type FindId } from '../src/sim/expedition/finds';
import { chestPrice, dropLoot, giveLoot, interact, openChest, refresh, tasteOf } from '../src/sim/expedition/loot';
import { openGates } from '../src/sim/expedition/gates';
import type { Run } from '../src/sim/expedition/state';
import type { WeaponId } from '../src/sim/player';
import { createDice } from '../src/sim/random';
import { foeAt, play, seconds, started } from './expedition-kit';

const give = (run: Run, id: FindId | WeaponId, count = 1): void => {
  for (let at = 0; at < count; at++) giveLoot(run, 0, id);
};
/** Holding only this Broń. */
function armed(weapon: WeaponId, players = 1): Run {
  const run = started(players);
  run.players[0]!.arms.slots = [weapon, null];
  refresh(run.players[0]!);
  return run;
}
const chest = (run: Run, kind: 'small' | 'large' | 'cursed') => {
  const { x, y } = run.players[0]!.mover.body;
  const one = { id: 900, kind, x: x + 10, y, price: kind === 'cursed' ? 0 : 25, opened: false };
  run.chests = [one];
  return one;
};

describe('Skrzynki', () => {
  it('a big one never gives a common thing, a Przeklęta gives an Epic or better with a Klątwa', () => {
    const dice = createDice(5);
    const large = new Set(Array.from({ length: 300 }, () => drawQuality(dice, 'large')));
    expect(large.has('common')).toBe(false);
    expect(large.has('rare')).toBe(true);
    expect(new Set(Array.from({ length: 300 }, () => drawQuality(dice, 'cursed')))).toEqual(new Set(['epic', 'legendary']));
    const run = started();
    openChest(run, 0, chest(run, 'cursed'));
    expect(run.drops).toHaveLength(1);
    expect(CURSE_IDS).toContain(run.drops[0]!.curse);
    expect(['epic', 'legendary']).toContain(lootOf(run.drops[0]!.loot).quality);
  });

  it('small ones are mostly common', () => {
    const dice = createDice(11);
    const drawn = Array.from({ length: 2000 }, () => drawQuality(dice, 'small'));
    expect(drawn.filter((quality) => quality === 'common').length / 2000).toBeCloseTo(0.78, 1);
  });

  it('takes the Pędzle of the one who opens it, once, and lies there for anybody', () => {
    const run = started(2);
    const one = chest(run, 'small');
    run.players[0]!.brushes = 10;
    expect(play(run, 1, { interact: true })).toContainEqual({ type: 'refused', player: 0, reason: 'brushes' });
    run.players[0]!.brushes = 30;
    play(run, 1);
    play(run, 1, { interact: true });
    expect(one.opened).toBe(true);
    expect(run.players[0]!.brushes).toBe(5);
    expect(run.drops).toHaveLength(1);
    // Still there, not in anybody's hands: the other one may take it.
    play(run, seconds(3));
    expect(run.drops).toHaveLength(1);
  });

  it('a thing is picked up with a new press of Interakcja', () => {
    const run = started();
    const { x, y } = run.players[0]!.mover.body;
    dropLoot(run, 'sharp', x, y);
    play(run, 5);
    expect(run.players[0]!.finds.sharp).toBeUndefined();
    play(run, 1, { interact: true });
    expect(run.players[0]!.finds.sharp).toBe(1);
    expect(run.drops).toHaveLength(0);
  });

  it('there are more of them for more players, and none by the start', () => {
    const lands = [...readLands('public/').lands.values()].filter(({ stage }) => stage === 1);
    for (const players of [1, 4]) {
      const run = started(players, { lands, seed: 3 });
      const count = (kind: 'small' | 'large'): number => run.chests.filter((one) => one.kind === kind).length;
      expect(count('small')).toBe(CHESTS.small.count + CHESTS.small.perPlayer * (players - 1));
      expect(count('large')).toBe(CHESTS.large.count + CHESTS.large.perPlayer * (players - 1));
      const { x, y } = run.players[0]!.mover.body;
      expect(run.chests.every((one) => Math.hypot(one.x - x, one.y - y) > CHESTS.gap / 2)).toBe(true);
    }
  });

  it('never gives the opener what she cannot use', () => {
    const run = started();
    const player = run.players[0]!;
    give(run, 'spring');
    give(run, 'leap', 2);
    give(run, 'feet', 20);
    give(run, 'cloves');
    const taste = tasteOf(player);
    for (const id of ['spring', 'leap', 'feet', 'cloves', 'onion', 'breath'] as const) expect(wants(taste, id)).toBe(false);
    const dice = createDice(1);
    for (let at = 0; at < 400; at++) expect(['spring', 'leap', 'cloves', 'onion']).not.toContain(drawLoot(dice, 'rare', taste));
  });
});

describe('Znaleziska', () => {
  it('all have a name, a text and something to do; every quality has one without a limit', () => {
    for (const quality of ['common', 'rare', 'epic', 'legendary'] as const) {
      expect(FIND_IDS.some((id) => FINDS[id].quality === quality && !('most' in FINDS[id]))).toBe(true);
    }
    expect(FIND_IDS).toHaveLength(28);
    expect(WEAPON_IDS).toHaveLength(9);
  });

  it('add up without a limit, but the speed and the jumps stop where the Krainy allow', () => {
    const run = started();
    const player = run.players[0]!;
    give(run, 'sharp', 30);
    expect(player.powers.damage).toBeCloseTo(1 + 30 * FIND_EFFECTS.sharp);
    give(run, 'feet', 50);
    give(run, 'leap', 9);
    expect(player.mover.runSpeed).toBeCloseTo(HEROINE.runSpeed * PLAYER_LIMITS.runFactor);
    expect(player.mover.jump.airJumps).toBe(PLAYER_LIMITS.airJumps);
  });

  it('chances and reach grow ever slower', () => {
    const first = fading(1, FIND_EFFECTS.chili);
    expect(fading(2, FIND_EFFECTS.chili) - first).toBeLessThan(first);
    expect(fading(1000, FIND_EFFECTS.chili)).toBeLessThan(1);
  });

  it('Osłona z wianka stops one hit, then has to come back', () => {
    const run = started();
    give(run, 'shield');
    foeAt(run, 'vampling', 4);
    expect(play(run, 2).some(({ type }) => type === 'blocked')).toBe(true);
    expect(run.players[0]!.hearts).toBe(EXPEDITION.hearts);
    play(run, seconds(2));
    expect(run.players[0]!.hearts).toBe(EXPEDITION.hearts - EXPEDITION.hit.vampire);
  });

  it('Termofor gives a heart after enough kills', () => {
    const run = started();
    give(run, 'thermos');
    run.players[0]!.hearts = 1;
    for (let at = 0; at < FIND_EFFECTS.thermos.kills; at++) strike(run, foeAt(run, 'vampling', 300), 0, { damage: 99, kind: 'plain', with: 'knife' });
    expect(run.players[0]!.hearts).toBe(2);
  });

  it('Zaczadzenie goes on hurting after a garlic blow, not after a Kołek', () => {
    const run = started();
    give(run, 'reek');
    const foe = foeAt(run, 'mother', 300);
    strike(run, foe, 0, { damage: 1, kind: 'plain', with: 'knife' });
    expect(foe.reek).toBeNull();
    strike(run, foe, 0, { damage: 1, kind: 'garlic', with: 'breath' });
    const left = foe.life;
    play(run, seconds(4));
    expect(left - foe.life).toBeGreaterThan(FIND_EFFECTS.reek.perSecond * 2);
    expect(foe.reek).toBeNull();
  });

  it('Łańcuszek lampek leaps on to others, once each', () => {
    const run = started();
    give(run, 'garland', 500);
    const foes = [300, 330, 360].map((dx) => foeAt(run, 'mother', dx));
    strike(run, foes[0]!, 0, { damage: 10, kind: 'garlic', with: 'breath' });
    expect(foes.every(({ life, mostLife }) => life < mostLife)).toBe(true);
    expect(run.events.filter(({ type }) => type === 'chain')).toHaveLength(1);
  });

  it('Złoty ząbek makes every fifth attack three times as hard', () => {
    const run = armed('stake');
    give(run, 'tooth');
    const damages: number[] = [];
    for (let at = 0; at < 5; at++) {
      run.players[0]!.arms.waits = [0, 0];
      play(run, 1, { breath: true });
      damages.push(run.shots.at(-1)!.damage);
    }
    expect(damages).toEqual([24, 24, 24, 24, 72]);
  });

  it('Przez maskę lets garlic work on Służby specjalne', () => {
    const run = started();
    const foe = foeAt(run, 'specialVampire', 300);
    const blow = { damage: 5, kind: 'garlic', with: 'breath' } as const;
    expect(strike(run, foe, 0, blow)).toBe('none');
    expect(strike(run, foe, 0, { ...blow, kind: 'plain', with: 'knife' })).toBe('hurt');
    give(run, 'mask');
    expect(strike(run, foe, 0, blow)).toBe('hurt');
  });

  it('Zniknięcie hides her until she attacks', () => {
    const run = started();
    give(run, 'vanish');
    play(run, 1, { vanish: true });
    expect(run.players[0]!.hidden).toBe(true);
    play(run, 1, { breath: true });
    expect(run.players[0]!.hidden).toBe(false);
    expect(run.players[0]!.invulnerableLeft).toBeGreaterThan(0);
  });

  it('Duch Dadi throws by itself', () => {
    const run = started();
    give(run, 'ghost');
    const foe = foeAt(run, 'mother', 80);
    play(run, seconds(4));
    expect(foe.life).toBeLessThan(foe.mostLife);
  });
});

describe('Depozyty', () => {
  it('stand apart in every Kraina and give Pędzle for nothing', () => {
    const run = started();
    const jars = run.chests.filter(({ kind }) => kind === 'deposit');
    expect(jars).toHaveLength(CHESTS.deposit.count);
    for (const jar of jars) expect(run.chests.every((other) => other === jar || Math.hypot(other.x - jar.x, other.y - jar.y) >= CHESTS.deposit.gap)).toBe(true);
    const player = run.players[0]!;
    const drops = run.drops.length;
    const [least, most] = CHESTS.deposit.holds;
    for (const jar of jars) {
      const before = player.brushes;
      openChest(run, 0, jar);
      expect(jar.opened).toBe(true);
      expect(player.brushes - before).toBeGreaterThanOrEqual(least);
      expect(player.brushes - before).toBeLessThanOrEqual(most + 1);
    }
    expect(run.drops).toHaveLength(drops);
  });
});

describe('Broń', () => {
  it('each hurts a vampire in front of her', () => {
    for (const weapon of WEAPON_IDS) {
      const run = armed(weapon);
      const foe = foeAt(run, 'mother', weapon === 'bomb' ? 90 : 36);
      play(run, seconds(5), { breath: true });
      expect(foe.life, weapon).toBeLessThan(foe.mostLife);
    }
  });

  it('a new one takes the empty place, then the one in her hand, which falls to the ground', () => {
    const run = started();
    const { arms } = run.players[0]!;
    give(run, 'knife');
    expect(arms.slots).toEqual(['breath', 'knife']);
    give(run, 'stake');
    expect(arms.slots).toEqual(['stake', 'knife']);
    expect(run.drops.map(({ loot }) => loot)).toEqual(['breath']);
    expect(giveLoot(run, 0, 'stake')).toBe(false);
  });

  it('one let go at a Brama lies beside it, and the Brama can still be used', () => {
    const run = started();
    const player = run.players[0]!;
    const { body } = player.mover;
    player.arms.slots = ['breath', 'knife'];
    dropLoot(run, 'stake', body.x, body.y);
    openGates(run, ['onward'], () => ({ x: body.x, y: body.y }));
    expect(run.drops[0]!.x).not.toBe(body.x);
    giveLoot(run, 0, 'bomb');
    expect(run.drops.every(({ x }) => Math.abs(x - body.x) >= GATES.clear)).toBe(true);
    interact(run, 0);
    expect(player.vote).toBe(run.gates[0]!.id);
    // Beside the Brama the thing is nearer.
    body.x = run.drops[0]!.x;
    interact(run, 0);
    expect(player.arms.slots).toContain('stake');
  });

  it('wait each for itself', () => {
    const run = started();
    give(run, 'cloves');
    play(run, 1, { breath: true });
    play(run, seconds(1.1));
    play(run, 1, { swap: true });
    expect(run.players[0]!.arms.active).toBe(1);
    expect(play(run, 1, { breath: true })).toContainEqual({ type: 'used', player: 0, weapon: 'cloves' });
    expect(run.players[0]!.arms.waits[0]).toBeGreaterThan(0);
  });

  it('a Kołek goes through three vampires, not a fourth', () => {
    const run = armed('stake');
    const foes = [30, 50, 70, 90].map((dx) => foeAt(run, 'mother', dx));
    play(run, 1, { breath: true });
    play(run, seconds(0.6));
    expect(foes.map(({ life, mostLife }) => life < mostLife)).toEqual([true, true, true, false]);
  });

  it('a Wianek hits on its way there and back', () => {
    const run = armed('boomerang');
    const foe = foeAt(run, 'mother', 60);
    play(run, 1, { breath: true });
    play(run, seconds(1.5));
    expect(foe.mostLife - foe.life).toBeCloseTo(2 * WEAPONS.boomerang.damage);
    expect(run.shots).toHaveLength(0);
  });

  it('Seria throws one more with every copy', () => {
    const run = armed('knife');
    give(run, 'series', 2);
    play(run, 1, { breath: true });
    expect(run.shots).toHaveLength(3);
  });

  it('a Nóż makes them bleed, more with every blow', () => {
    const run = started();
    const foe = foeAt(run, 'mother', 300);
    const blow = { damage: 1, kind: 'plain', with: 'knife', bleeds: true } as const;
    strike(run, foe, 0, blow);
    const once = foe.bleed!.perSecond;
    strike(run, foe, 0, blow);
    expect(foe.bleed!.perSecond).toBe(once * 2);
  });

  it('the cloud of a bomb slows', () => {
    const run = armed('bomb');
    play(run, 1, { breath: true });
    play(run, seconds(1.1));
    const { x } = run.puddles[0]!;
    const foe = foeAt(run, 'vampire', x - run.players[0]!.mover.body.x, [], 40);
    play(run, 2);
    expect(foe.speed).toBeLessThan(40);
  });
});

describe('Klątwy', () => {
  it('Krucha takes a heart but never the last one', () => {
    const run = started();
    for (let at = 0; at < 5; at++) giveLoot(run, 0, 'sharp', 'fragile');
    expect(run.players[0]!.maxHearts).toBe(1);
    expect(run.players[0]!.hearts).toBe(1);
  });

  it('Zadyszka, Zimne stopy, Drożyzna and Magnes change her numbers', () => {
    const run = started();
    const player = run.players[0]!;
    const before = { ...player.powers, cooldown: player.arms.cooldowns[0] };
    for (const curse of ['gasp', 'cold', 'dear', 'magnet'] as const) giveLoot(run, 0, 'soles', curse);
    expect(player.arms.cooldowns[0]).toBeCloseTo(before.cooldown * 1.25);
    expect(player.powers.regen).toBeCloseTo(before.regen / 2);
    expect(chestPrice({ price: 100 }, player.powers.dear)).toBe(140);
    expect(player.powers.pull).toBeLessThan(1);
  });

  it('Dług u Rani calls a vampire, which pays nothing', () => {
    const run = started();
    giveLoot(run, 0, 'soles', 'debt');
    run.players[0]!.brushes = 100;
    openChest(run, 0, chest(run, 'small'));
    expect(run.foes).toHaveLength(1);
    const { brushes } = run.players[0]!;
    strike(run, Object.assign(run.foes[0]!, { emergeLeft: 0 }), 0, { damage: 999, kind: 'plain', with: 'knife' });
    expect(run.players[0]!.brushes).toBe(brushes);
  });
});

describe('Klasy', () => {
  it('follow the table of the Wyprawa', () => {
    const run = started(4, { classes: ['medic', 'tank', 'gambler', 'garlicFan'] });
    const [medic, tank, gambler, fan] = run.players;
    expect(medic!.powers.damage).toBeCloseTo(0.75);
    expect(medic!.powers.reviveRate).toBe(2);
    expect(medic!.powers.breathReach).toBe(1);
    expect(tank!.maxHearts).toBe(5);
    expect(chestPrice({ price: 100 }, gambler!.powers.dear)).toBe(115);
    expect(fan!.arms.cooldowns[0]).toBeCloseTo((WEAPONS.breath.cooldown * 2) / 3);
    expect(fan!.powers.breathReach).toBeCloseTo(0.75);
    expect(fan!.powers.plain).toBeCloseTo(0.75);
    expect(fan!.powers.reek).toBeGreaterThan(0);
  });

  it('start with their own Broń', () => {
    const slots = (classId: ClassId, seed = 7) => started(1, { classes: [classId], seed }).players[0]!.arms.slots;
    expect(slots('basic')).toEqual(['breath', null]);
    expect(slots('tank')).toEqual(['breath', null]);
    expect(slots('medic')).toEqual(['knife', null]);
    expect(slots('garlicFan')).toEqual(['breath', 'cloves']);
    // The second one of the Fanatyk is garlic too: it is back as much sooner.
    const fan = started(1, { classes: ['garlicFan'] }).players[0]!;
    expect(fan.arms.cooldowns[1]).toBeCloseTo((WEAPONS.cloves.cooldown * 2) / 3);
  });

  it('the Hazardzista starts with the breath and a Broń drawn anew every time', () => {
    const drawn = Array.from({ length: 60 }, (_, seed) => started(1, { classes: ['gambler'], seed }).players[0]!.arms.slots);
    for (const [first, second] of drawn) {
      expect(first).toBe('breath');
      expect(second !== null && isWeapon(second) && second !== 'breath').toBe(true);
    }
    expect(new Set(drawn.map(([, second]) => second)).size).toBeGreaterThan(4);
    const dice = createDice(5);
    const epic = Array.from({ length: 2000 }, () => drawStartingWeapon(dice)).filter((id) => WEAPON_FINDS[id].quality === 'epic').length / 2000;
    expect(epic).toBeCloseTo(STARTING_WEAPON.epic / 100, 1);
  });

  it('the Hazardzista gets a better quality now and then', () => {
    const common = (luck: number): number => {
      const dice = createDice(21);
      return Array.from({ length: 2000 }, () => drawQuality(dice, 'small', luck)).filter((quality) => quality === 'common').length;
    };
    expect(common(0.15)).toBeLessThan(common(0));
  });

  it('every loot is one of the two kinds', () => {
    expect(isWeapon('breath')).toBe(true);
    expect(isWeapon('sharp')).toBe(false);
  });
});

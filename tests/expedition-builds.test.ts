import { describe, expect, it } from 'vitest';
import { readLands } from '../server/lands';
import { BURN, EXPEDITION, FIND_EFFECTS, RUN_STOMP, WEAPONS } from '../src/config/expedition';
import { TILE } from '../src/config/gameplay';
import type { Edge } from '../src/district/navigation';
import { hurt, strike } from '../src/sim/expedition/combat';
import { CURSES, FINDS, LOOT_IDS, lootOf, wants, type LootId } from '../src/sim/expedition/finds';
import type { Foe } from '../src/sim/expedition/foes';
import { canGive, giveLoot, tasteOf } from '../src/sim/expedition/loot';
import { couponFor } from '../src/sim/expedition/market';
import { travel } from '../src/sim/expedition/run';
import type { Deal, Run } from '../src/sim/expedition/state';
import { RunReceiver, RunSender, sharedOf } from '../src/sim/expedition/wire';
import { foeAt, play, seconds, started } from './expedition-kit';

const give = (run: Run, id: LootId, count = 1): void => {
  for (let at = 0; at < count; at++) giveLoot(run, 0, id);
};
/** `height` px over where she stood, about to fall. */
const lift = (run: Run, height: number): void => {
  const player = run.players[0]!;
  player.mover.body.y -= height;
  player.mover.body.blocked.down = false;
  player.previousBottom = player.fallFrom = player.mover.body.y;
};
const has = (events: Run['events'], type: Run['events'][number]['type']): boolean => events.some((event) => event.type === type);
/** Falls until her first stomp; the life it took. */
function stompFrom(run: Run, foe: Foe, height: number): number {
  const before = foe.life;
  lift(run, height);
  for (let step = 0; step < 200 && !has(play(run, 1), 'stomp'); step++);
  return before - foe.life;
}

describe('Ogłuszenie', () => {
  it('a vampire that lives through her Kołki never bites back at once, from whatever height she comes', () => {
    for (const type of ['vampire', 'guardVampire', 'mother'] as const) {
      for (let height = 30; height < 90; height += 3) {
        const run = started();
        const foe = foeAt(run, type, 0, [], 40);
        foe.life = foe.mostLife = 1000;
        lift(run, height);
        let since = -1;
        for (let step = 0; step < 90; step++) {
          const events = play(run, 1);
          if (has(events, 'stomp')) since = 0;
          else if (since >= 0) since++;
          if (since >= 0 && since < seconds(RUN_STOMP.stun / 1000)) expect(has(events, 'hurt'), `${type} ${height}`).toBe(false);
        }
        expect(since).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('holds it still for a while, then it bites again', () => {
    const run = started();
    const foe = foeAt(run, 'vampire', 60, [], 40);
    strike(run, foe, 0, { damage: 1, kind: 'stomp', with: 'stomp' });
    const { x } = foe.body;
    play(run, seconds(RUN_STOMP.stun / 1000) - 2);
    expect(foe.body.x).toBe(x);
    expect(has(play(run, seconds(4)), 'hurt')).toBe(true);
  });
});

describe('Podpalenie', () => {
  const torch = (): { run: Run; foe: Foe } => {
    const run = started();
    give(run, 'torch');
    run.players[0]!.arms.active = 1;
    const foe = foeAt(run, 'mother', 36);
    foe.life = foe.mostLife = 1000;
    return { run, foe };
  };

  it('of a Dezodorant stacks, and the stacks can be kept up from one breath to the next', () => {
    const { run, foe } = torch();
    play(run, seconds(1.1), { breath: true });
    expect(foe.burn?.stacks).toBe(3);
    play(run, seconds(3.3), { breath: true });
    expect(foe.burn!.stacks).toBe(6);
  });

  it('counts its 3 s from the newest stack, burns harder with more, and has a most', () => {
    const burnt = (stacks: number): number => {
      const { run, foe } = torch();
      for (let at = 0; at < stacks; at++) strike(run, foe, 0, { damage: 0, kind: 'plain', with: 'knife', burns: true });
      play(run, seconds(BURN.time / 1000) + 1);
      expect(foe.burn).toBeNull();
      return foe.mostLife - foe.life;
    };
    expect(burnt(1)).toBeCloseTo(BURN.perStack * 3);
    expect(burnt(4)).toBeCloseTo(4 * BURN.perStack * 3);
    expect(burnt(50)).toBeCloseTo(BURN.most * BURN.perStack * 3);
  });

  it('works on Służby specjalne: it is no garlic', () => {
    const { run } = torch();
    const foe = foeAt(run, 'specialVampire', 36);
    play(run, 3, { breath: true });
    expect(foe.burn?.stacks).toBe(1);
  });

  it('Rozgrzany olej sets those near a beaten one on fire, and goes on in a chain', () => {
    const run = started();
    give(run, 'oil');
    const [first, second, third, far] = [300, 330, 360, 600].map((dx) => foeAt(run, 'mother', dx));
    second!.life = 1;
    strike(run, first!, 0, { damage: 999, kind: 'plain', with: 'knife' });
    expect(second!.burn?.stacks).toBe(1);
    // Too far from the first one, near the second.
    expect(third!.burn).toBeNull();
    play(run, seconds(1));
    expect(second!.life).toBe(0);
    expect(third!.burn?.stacks).toBe(1);
    expect(far!.burn).toBeNull();
  });
});

describe('Czosnkowy pancerz', () => {
  it('takes a hit a copy in a Kraina, and is whole in the next one', () => {
    const run = started();
    const player = run.players[0]!;
    give(run, 'plate', 2);
    const hit = (): boolean => {
      player.invulnerableLeft = 0;
      return hurt(run, player, 0, null, 'stain');
    };
    expect([hit(), hit(), hit()]).toEqual([false, false, true]);
    expect(player.hearts).toBe(EXPEDITION.hearts - EXPEDITION.hit.vampire);
    travel(run);
    expect(hit()).toBe(false);
  });
});

describe('Kołki', () => {
  it('Ruchome kołki go down from the air, not from the ground, and she has none until they are back', () => {
    const run = started();
    give(run, 'spikes');
    const { arms } = run.players[0]!;
    arms.active = 1;
    expect(has(play(run, 3, { breath: true }), 'used')).toBe(false);
    const foe = foeAt(run, 'mother', 0);
    lift(run, 90);
    expect(has(play(run, 1, { breath: true }), 'used')).toBe(true);
    const events = play(run, 40);
    expect(foe.mostLife - foe.life).toBeCloseTo(WEAPONS.spikes.damage);
    expect(has(events, 'stomp')).toBe(false);
    expect(arms.waits[1]).toBeGreaterThan(0);
    play(run, seconds(3));
    expect(arms.waits[1]).toBe(0);
    // She was bitten on the way: back over it.
    foe.life = foe.mostLife;
    run.players[0]!.mover.body.x = foe.body.x;
    expect(stompFrom(run, foe, 60)).toBeGreaterThan(0);
  });

  it('Ruchome kołki never leave their place: a new Broń takes the other one', () => {
    const run = started();
    const { arms } = run.players[0]!;
    give(run, 'spikes');
    arms.active = 1;
    give(run, 'knife');
    expect(arms.slots).toEqual(['knife', 'spikes']);
    expect(canGive({ finds: {}, slots: arms.slots, onions: 0 }, 'spikes')).toBe(false);
  });

  it('Duże stopy hit what plain ones miss', () => {
    for (const [copies, hit] of [[0, false], [1, true]] as const) {
      const run = started();
      give(run, 'bigfeet', copies);
      const foe = foeAt(run, 'mother', 12 + 6 + 3);
      expect(stompFrom(run, foe, 60) > 0).toBe(hit);
    }
  });
});

describe('HeadCrasher', () => {
  it('puts out every Broń, but not the Ruchome kołki', () => {
    const run = started();
    give(run, 'crasher');
    expect(has(play(run, 5, { breath: true }), 'used')).toBe(false);
    give(run, 'spikes');
    lift(run, 60);
    expect(has(play(run, 1, { breath: true }), 'used')).toBe(true);
    expect(wants(tasteOf(run.players[0]!), 'knife')).toBe(false);
  });

  it('hits harder the farther she has fallen, more with every copy, also a Topielec', () => {
    const blow = (copies: number, height: number): number => {
      const run = started();
      give(run, 'crasher', copies);
      const foe = foeAt(run, 'waterVampire', 0);
      foe.life = foe.mostLife = 1000;
      foe.trickLeft = Infinity;
      return stompFrom(run, foe, height);
    };
    expect(blow(0, 100)).toBe(0);
    const [low, high] = [blow(1, 60), blow(1, 60 + 5 * TILE)];
    expect(low).toBeGreaterThan(RUN_STOMP.damage);
    // Five tiles more, to the step she lands in.
    expect((high - low) / RUN_STOMP.damage).toBeGreaterThan(4 * FIND_EFFECTS.crasher.perTile);
    expect((high - low) / RUN_STOMP.damage).toBeLessThan(6 * FIND_EFFECTS.crasher.perTile);
    expect(blow(2, 60) - RUN_STOMP.damage).toBeCloseTo(2 * (low - RUN_STOMP.damage));
  });

  it('nothing hurts her on her way down, only on the ground', () => {
    const run = started();
    const player = run.players[0]!;
    give(run, 'crasher');
    lift(run, 200);
    play(run, 3);
    expect(hurt(run, player, 0, null, 'stain')).toBe(false);
    play(run, seconds(2));
    expect(hurt(run, player, 0, null, 'stain')).toBe(true);
  });

  it('a kill pushes the others 2 tiles away, a tile more with the second copy, and into no Dziura or wall', () => {
    for (const [copies, tiles] of [[1, 2], [2, 3]] as const) {
      const run = started();
      give(run, 'crasher', copies);
      const [first, left, right] = [300, 280, 320].map((dx) => foeAt(run, 'mother', dx));
      const [from, to] = [left!.body.x, right!.body.x];
      play(run, 1);
      strike(run, first!, 0, { damage: 999, kind: 'stomp', with: 'stomp' });
      expect(left!.body.x).toBeCloseTo(from - tiles * TILE);
      expect(right!.body.x).toBeCloseTo(to + tiles * TILE);
    }
  });
});

describe('a push', () => {
  it('leaves a vampire that has just begun a jump its edge', () => {
    const run = started();
    give(run, 'crasher');
    const [first, other] = [foeAt(run, 'mother', 300), foeAt(run, 'vampire', 320, [], 40)];
    play(run, 1);
    const column = Math.floor(other.body.x / TILE);
    const edge: Edge = { from: 0, to: 0, kind: 'jump', takeoff: column, landing: column + 2, via: column + 1 };
    Object.assign(other, { edge, leap: 'across', leapLeft: 3000 });
    other.body.blocked.down = true;
    strike(run, first, 0, { damage: 999, kind: 'stomp', with: 'stomp' });
    expect(other.edge).toBe(edge);
    expect(() => play(run, seconds(4))).not.toThrow();
  });
});

describe('Safed', () => {
  const lands = [...readLands('public/').lands.values()];
  const stand = (run: Run, npc: string): void => {
    const stall = run.land.objects.find((object) => object.type === 'stall' && object.npc === npc)!;
    Object.assign(run.players[0]!.mover.body, { x: stall.x, y: stall.y });
  };
  const deal = (run: Run, what: Deal, at: number): Run['events'] => play(run, 1, {}, [{ player: 0, type: 'trade', deal: what, at }]);
  const market = (): Run => {
    const run = started(1, { lands });
    travel(run, 'market');
    return run;
  };

  it('turns a thing into a Kupon of its quality, and what it did is gone', () => {
    const run = market();
    const player = run.players[0]!;
    give(run, 'heart');
    stand(run, 'safed');
    deal(run, 'swap', LOOT_IDS.indexOf('heart'));
    expect(player.finds.heart).toBeUndefined();
    expect(player.maxHearts).toBe(EXPEDITION.hearts);
    expect(player.coupons).toEqual({ common: 0, rare: 1, epic: 0, legendary: 0 });
    // Nothing to give any more, and never the last Broń.
    expect(has(deal(run, 'swap', LOOT_IDS.indexOf('heart')), 'refused')).toBe(true);
    expect(has(deal(run, 'swap', LOOT_IDS.indexOf('breath')), 'refused')).toBe(true);
    expect(has(deal(run, 'swap', 9999), 'refused')).toBe(true);
    give(run, 'knife');
    deal(run, 'swap', LOOT_IDS.indexOf('breath'));
    expect(player.arms).toMatchObject({ slots: [null, 'knife'], active: 1 });
  });

  it('a Kupon pays Sovereign for a card as good or worse, the worst that will do first', () => {
    expect(couponFor({ common: 1, rare: 1, epic: 1, legendary: 0 }, 'rare')).toBe('rare');
    expect(couponFor({ common: 5, rare: 0, epic: 1, legendary: 1 }, 'rare')).toBe('epic');
    expect(couponFor({ common: 5, rare: 5, epic: 0, legendary: 0 }, 'epic')).toBeNull();
    const run = market();
    const player = run.players[0]!;
    player.stock.cards = [{ loot: 'sharp', price: 30 }, { loot: 'ghost', price: 300 }, null];
    player.coupons.rare = 1;
    stand(run, 'safed');
    expect(has(deal(run, 'coupon', 0), 'refused')).toBe(true);
    stand(run, 'sovereign');
    expect(has(deal(run, 'coupon', 1), 'refused')).toBe(true);
    deal(run, 'coupon', 0);
    expect(player).toMatchObject({ brushes: 0, finds: { sharp: 1 }, coupons: { rare: 0 } });
    expect(player.stock.cards[0]).toBeNull();
    expect(has(deal(run, 'coupon', 0), 'refused')).toBe(true);
  });
});

describe('the page', () => {
  it('hears of the fire, the stun, the feet, the armour and the Kupony', () => {
    const run = started();
    give(run, 'bigfeet');
    give(run, 'plate');
    give(run, 'torch');
    run.players[0]!.arms.active = 1;
    run.players[0]!.coupons.epic = 2;
    const foe = foeAt(run, 'mother', 30);
    strike(run, foe, 0, { damage: 1, kind: 'plain', with: 'knife', burns: true });
    strike(run, foe, 0, { damage: 1, kind: 'stomp', with: 'stomp' });
    const { view } = new RunReceiver(0, ['A']).read(JSON.parse(JSON.stringify(new RunSender(0).packet(run, sharedOf(run), 0, []))));
    expect(view.foes[0]).toMatchObject({ burning: 1, stunned: true, bleeding: false });
    expect(view.players[0]).toMatchObject({ state: 'standing', flaming: true, feet: 2 });
    expect(view.mine).toMatchObject({ plate: 1, coupons: { epic: 2 } });
  });
});

describe('texts', () => {
  it('say numbers, and never "Broni"', () => {
    for (const id of LOOT_IDS) {
      const { name, text } = lootOf(id);
      expect(text, name).not.toMatch(/\bBroni|undefined|NaN/);
      if (id !== 'mask') expect(text, name).toMatch(/\d/);
    }
    for (const { text } of Object.values(CURSES)) expect(text).toMatch(/\d/);
    expect(FINDS.leap.quality).toBe('epic');
  });
});

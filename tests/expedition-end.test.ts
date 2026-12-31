import { describe, expect, it } from 'vitest';
import { readLands } from '../server/lands';
import { EXPEDITION, MARKET, THRONE } from '../src/config/expedition';
import { strike } from '../src/sim/expedition/combat';
import { CURSE_IDS } from '../src/sim/expedition/finds';
import { giveLoot } from '../src/sim/expedition/loot';
import { costOf } from '../src/sim/expedition/market';
import { stepRun, travel } from '../src/sim/expedition/run';
import type { Deal, Run } from '../src/sim/expedition/state';
import { NO_INPUT } from '../src/sim/player';
import { play, seconds, started } from './expedition-kit';

const lands = [...readLands('public/').lands.values()];

/** At the stall of this NPC, with this many Pędzle. */
function atMarket(npc: string, brushes = 100_000, players = 1): Run {
  const run = started(players, { lands });
  travel(run, 'market');
  const stall = run.land.objects.find((object) => object.type === 'stall' && object.npc === npc)!;
  Object.assign(run.players[0]!.mover.body, { x: stall.x, y: stall.y });
  run.players[0]!.brushes = brushes;
  return run;
}
const buy = (run: Run, deal: Deal, at = 0): Run['events'] => play(run, 1, {}, [{ player: 0, type: 'trade', deal, at }]);

describe('Nocny targ', () => {
  it('has no vampires, and time stands still in it', () => {
    const run = atMarket('dadi');
    const { time } = run;
    run.players[0]!.hearts = 1;
    play(run, seconds(40));
    expect(run.foes).toHaveLength(0);
    expect(run.time).toBe(time);
    // Nor do hearts come back for waiting.
    expect(run.players[0]!.hearts).toBe(1);
  });

  it('is left for the next Kraina, or after the 4th also for Rani Izabela', () => {
    const run = atMarket('dadi');
    expect(run.completed).toBe(1);
    expect(run.gates.map(({ kind }) => kind)).toEqual(['onward']);
    travel(run, 'onward');
    expect(run.completed).toBe(1);
    run.completed = EXPEDITION.stages - 1;
    travel(run, 'market');
    expect(run.gates.map(({ kind }) => kind)).toEqual(['onward', 'throne']);
  });

  it('Sovereign: three cards of her own, bought at once, dealt anew for more', () => {
    const run = atMarket('sovereign', 100_000, 2);
    const player = run.players[0]!;
    expect(player.stock.cards).toHaveLength(MARKET.cards);
    const { loot, price } = player.stock.cards[1]!;
    const before = player.finds[loot as keyof typeof player.finds] ?? 0;
    buy(run, 'card', 1);
    expect(player.finds[loot as keyof typeof player.finds]).toBe(before + 1);
    expect(player.brushes).toBe(100_000 - price);
    expect(player.stock.cards[1]).toBeNull();
    const first = costOf(run, player, { deal: 'reroll', at: 0 })!;
    buy(run, 'reroll');
    expect(player.stock.cards.every((card) => card !== null)).toBe(true);
    expect(costOf(run, player, { deal: 'reroll', at: 0 })!).toBeGreaterThan(first);
  });

  it('Dadi sells every Broń but those she holds', () => {
    const run = atMarket('dadi');
    const { stock, arms } = run.players[0]!;
    const offers = stock.weapons.map((one) => one!.loot);
    expect(offers).toHaveLength(MARKET.weapons);
    expect(offers).not.toContain('breath');
    buy(run, 'weapon', 0);
    expect(arms.slots[1]).toBe(offers[0]);
  });

  it('Hulia: soup for all hearts, one Cebula, and a Klątwa off', () => {
    const run = atMarket('hulia');
    const player = run.players[0]!;
    giveLoot(run, 0, 'soles', 'fragile');
    player.hearts = 1;
    const soup = costOf(run, player, { deal: 'soup', at: 0 })!;
    buy(run, 'soup');
    expect(player.hearts).toBe(player.maxHearts);
    expect(player.brushes).toBe(100_000 - soup);
    expect(buy(run, 'soup')).toContainEqual({ type: 'refused', player: 0, reason: 'full' });
    const { maxHearts } = player;
    buy(run, 'cure', CURSE_IDS.indexOf('fragile'));
    expect(player.curses).toEqual({});
    expect(player.maxHearts).toBe(maxHearts + 1);
    expect(buy(run, 'cure', CURSE_IDS.indexOf('fragile'))).toContainEqual({ type: 'refused', player: 0, reason: 'full' });
  });

  it('the Hazard costs more each time and never throws away a Broń', () => {
    const run = atMarket('artist', 1e9);
    const player = run.players[0]!;
    const first = costOf(run, player, { deal: 'gamble', at: 0 })!;
    for (let at = 0; at < 60; at++) buy(run, 'gamble');
    expect(costOf(run, player, { deal: 'gamble', at: 0 })!).toBeGreaterThan(first);
    expect(player.arms.slots).toEqual(['breath', null]);
    expect(Object.keys(player.finds).length).toBeGreaterThan(0);
  });

  it('sells nothing from afar, on credit, or elsewhere', () => {
    expect(buy(atMarket('dadi'), 'soup')).toContainEqual({ type: 'refused', player: 0, reason: 'far' });
    expect(buy(atMarket('sovereign', 0), 'card')).toContainEqual({ type: 'refused', player: 0, reason: 'brushes' });
    expect(buy(started(1, { lands }), 'soup')).toEqual([]);
  });
});

describe('Rani Izabela', () => {
  function reigning(players = 1): Run {
    const run = started(players, { lands });
    run.completed = EXPEDITION.stages - 1;
    travel(run, 'throne');
    return run;
  }
  const rani = (run: Run) => run.foes.find(({ warden }) => warden?.id === 'izabela')!;
  const keep = (run: Run): void => run.players.forEach((player) => (player.hearts = player.maxHearts));
  /** Hits as hard as that whenever she may be hit, until the phase. */
  function beatTo(run: Run, phase: number): void {
    for (let at = 0; at < seconds(120) && run.phase === 'play' && rani(run) && rani(run).warden!.phase < phase; at++) {
      const foe = rani(run);
      for (const helper of run.foes.filter(({ called }) => called)) helper.life = 0.1;
      for (const helper of run.foes.filter(({ called }) => called)) strike(run, helper, 0, { damage: 9, kind: 'plain', with: 'knife' });
      strike(run, foe, 0, { damage: 60, kind: 'plain', with: 'knife' });
      keep(run);
      stepRun(run, run.players.map(() => NO_INPUT));
    }
  }

  it('waits in a closed room without Skrzynki, a Posąg or the Zarządca', () => {
    const run = reigning();
    expect(run.chests).toHaveLength(0);
    expect(run.statue).toBeNull();
    for (let at = 0; at < seconds(10); at++) {
      play(run, 1);
      keep(run);
    }
    expect(run.foes.every(({ warden, called }) => warden !== null || called)).toBe(true);
  });

  it('does not skip a phase, however hard the blow', () => {
    const run = reigning();
    const foe = rani(run);
    foe.emergeLeft = 0;
    strike(run, foe, 0, { damage: 1e6, kind: 'plain', with: 'knife' });
    expect(foe.life).toBeCloseTo(foe.mostLife * THRONE.phases[0]);
    run.players[0]!.hearts = 1;
    const events = play(run, 1);
    expect(events).toContainEqual({ type: 'reign', phase: 1 });
    expect(run.players[0]!.hearts).toBe(2);
  });

  it('hovers out of reach until her Elitarne are beaten', () => {
    const run = reigning();
    beatTo(run, 1);
    for (let at = 0; at < seconds(20) && rani(run).warden!.brain.move !== 'gather'; at++) {
      keep(run);
      play(run, 1);
    }
    const helpers = run.foes.filter(({ called }) => called);
    expect(helpers.length).toBeGreaterThanOrEqual(THRONE.hover.helpers);
    expect(helpers.every(({ elites }) => elites.length > 0)).toBe(true);
    expect(strike(run, rani(run), 0, { damage: 5, kind: 'plain', with: 'knife' })).toBe('none');
    for (const helper of helpers) helper.life = 0;
    run.foes = run.foes.filter(({ called }) => !called);
    play(run, 2);
    expect(rani(run).warden!.brain.move).toBe('slam');
  });

  it('in the last phase the Szarość takes a heart from whoever stays in it', () => {
    const run = reigning();
    beatTo(run, 2);
    expect(run.grey).not.toBeNull();
    Object.assign(rani(run), { emergeLeft: Infinity });
    run.foes = run.foes.filter(({ warden }) => warden);
    const player = run.players[0]!;
    keep(run);
    player.mover.body.x = 30;
    play(run, seconds(4));
    expect(player.hearts).toBeLessThan(player.maxHearts);
    const { hearts } = player;
    player.mover.body.x = run.ways.grid.width / 2;
    play(run, seconds(8));
    expect(player.hearts).toBe(hearts);
  });

  it('beaten ends the Wyprawa with a victory', () => {
    const run = reigning(2);
    beatTo(run, 3);
    expect(run.phase).toBe('over');
    expect(run.won).toBe(true);
    expect(run.met).toContain('izabela');
  });
});

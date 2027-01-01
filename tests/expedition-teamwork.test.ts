import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { createCollectionStore } from '../server/collection';
import { openDatabase } from '../server/db';
import { BLEED, CHESTS, EXPEDITION, FIND_EFFECTS, FOES, RUN_MOTHER, WEAPONS } from '../src/config/expedition';
import { TILE, WAVES } from '../src/config/gameplay';
import { situation, strike } from '../src/sim/expedition/combat';
import { copiesOf, drawLoot, FIND_IDS, FINDS, LOOT_IDS, lootOf, scaleText, wants, type FindDefinition, type FindId, type LootId } from '../src/sim/expedition/finds';
import { canGive, chestPrice, giveLoot, takeLoot, tasteOf } from '../src/sim/expedition/loot';
import type { Run } from '../src/sim/expedition/state';
import { createDice } from '../src/sim/random';
import { foeAt, play, seconds, started } from './expedition-kit';

const give = (run: Run, id: LootId, count = 1, player = 0): void => {
  for (let at = 0; at < count; at++) giveLoot(run, player, id);
};
/** Everybody where the first player stands, or `dx` from there. */
const gather = (run: Run, dx = 0): void => {
  const { x, y } = run.players[0]!.mover.body;
  for (const player of run.players.slice(1)) Object.assign(player.mover.body, { x: x + dx, y });
};
/** A vampire already hurt, far enough to be out of Odwaga. */
const target = (run: Run, dx = 200): ReturnType<typeof foeAt> => {
  const foe = foeAt(run, 'mother', dx);
  foe.mostLife = 10_000;
  foe.life = 9000;
  return foe;
};
const times = (run: Run, dx?: number, by = 0): number => situation(run, target(run, dx), by);
const TEAM: FindId[] = FIND_IDS.filter((id) => (FINDS[id] as FindDefinition).team);

describe('copies', () => {
  it('over the most do nothing, and Safed takes them; the heart goes with the last that works', () => {
    const run = started();
    const [player] = run.players;
    give(run, 'heart', 7);
    expect(copiesOf(player!.finds, 'heart')).toBe(5);
    expect(player!.maxHearts).toBe(EXPEDITION.hearts + 5);
    takeLoot(player!, 'heart');
    takeLoot(player!, 'heart');
    expect(player!.maxHearts).toBe(EXPEDITION.hearts + 5);
    takeLoot(player!, 'heart');
    expect(player!.maxHearts).toBe(EXPEDITION.hearts + 4);
    give(run, 'sharp', 14);
    expect(player!.powers.damage).toBeCloseTo(1 + 10 * FIND_EFFECTS.sharp);
    expect(canGive({ finds: player!.finds, slots: player!.arms.slots, onions: player!.onions }, 'sharp')).toBe(true);
    expect(wants(tasteOf(player!), 'sharp')).toBe(false);
  });

  it('a Cebula goes to Safed too', () => {
    const run = started();
    const [player] = run.players;
    const mine = (): Parameters<typeof canGive>[0] => ({ finds: player!.finds, slots: player!.arms.slots, onions: player!.onions });
    expect(canGive(mine(), 'onion')).toBe(true);
    takeLoot(player!, 'onion');
    expect(player!.onions).toBe(0);
    expect(canGive(mine(), 'onion')).toBe(false);
  });

  it('every Znalezisko says how it adds up and how many work', () => {
    for (const id of FIND_IDS) {
      const find: FindDefinition = FINDS[id];
      expect(find.most !== undefined || id === 'feet', id).toBe(true);
      expect(find.scale !== undefined, id).toBe(find.most !== 1);
      expect(scaleText(id), id).toMatch(/max/i);
      expect(find.short.length, id).toBeLessThanOrEqual(75);
    }
    for (const id of LOOT_IDS) expect(`${lootOf(id).short} ${scaleText(id)}`, id).not.toMatch(/\bBroni|undefined|NaN/);
  });
});

describe('a player alone', () => {
  it('never finds what needs a friend', () => {
    expect(TEAM).toEqual(['hands', 'oath', 'blanket', 'inspire', 'guardian', 'lastScene']);
    const dice = createDice(5);
    const [alone, together] = [started(1), started(2)].map((run, at) => tasteOf(run.players[0]!, at === 0));
    for (const id of TEAM) expect([wants(alone!, id), wants(together!, id)]).toEqual([false, true]);
    for (const quality of ['rare', 'epic', 'legendary'] as const) for (let at = 0; at < 300; at++) expect(TEAM).not.toContain(drawLoot(dice, quality, alone!));
  });
});

describe('damage that depends on where she stands', () => {
  it('Odwaga: near vampires only, a tile farther with the fourth', () => {
    const run = started();
    give(run, 'courage', 3);
    expect(times(run, 30)).toBeCloseTo(1 + 3 * FIND_EFFECTS.courage.damage);
    expect(times(run, 5.2 * TILE)).toBe(1);
    give(run, 'courage', 5);
    expect(times(run, 5.2 * TILE)).toBeCloseTo(1 + 8 * FIND_EFFECTS.courage.damage);
  });

  it('Amok: for whole hearts she lacks, not for halves', () => {
    const run = started();
    give(run, 'amok', 2);
    const at = (hearts: number): number => {
      run.players[0]!.hearts = hearts;
      return times(run);
    };
    expect([at(3), at(2.5)]).toEqual([1, 1]);
    expect(at(2)).toBeCloseTo(1 + 2 * FIND_EFFECTS.amok);
    expect(at(1.5)).toBeCloseTo(1 + 2 * FIND_EFFECTS.amok);
    expect(at(1)).toBeCloseTo(1 + 4 * FIND_EFFECTS.amok);
  });

  it('Pierwsze wrażenie: only the first blow', () => {
    const run = started();
    give(run, 'opener');
    const foe = foeAt(run, 'mother', 200);
    foe.life = foe.mostLife = 1000;
    const blow = (): number => {
      const before = foe.life;
      strike(run, foe, 0, { damage: 10, kind: 'plain', with: 'stake' });
      return before - foe.life;
    };
    expect(blow()).toBeCloseTo(10 * (1 + FIND_EFFECTS.opener));
    expect(blow()).toBeCloseTo(10);
  });

  it('Masz mój miecz: for friends near, not for her, and only the strongest of several', () => {
    const run = started(3);
    gather(run);
    give(run, 'oath', 2, 1);
    give(run, 'oath', 1, 2);
    expect(times(run)).toBeCloseTo(1.1 ** 2);
    expect(times(run, 200, 1)).toBeCloseTo(1.1);
    gather(run, 11 * TILE);
    expect(times(run)).toBe(1);
  });

  it('Inspiracja: for each friend standing near, at most three', () => {
    const run = started(4);
    gather(run);
    give(run, 'inspire', 2);
    const each = 1.15 ** 2 - 1;
    expect(times(run)).toBeCloseTo(1 + 3 * each);
    run.players[1]!.state = 'downed';
    expect(times(run)).toBeCloseTo(1 + 2 * each);
  });

  it('Ostatnia scena: only while nobody else stands', () => {
    const run = started(2);
    give(run, 'lastScene');
    expect(times(run)).toBe(1);
    run.players[1]!.state = 'downed';
    expect(times(run)).toBeCloseTo(1 + FIND_EFFECTS.lastScene.damage);
    const alone = started(1);
    give(alone, 'lastScene');
    expect(times(alone)).toBe(1);
  });
});

describe('the other new ones', () => {
  it('Targowanie makes Skrzynki cheaper, ever less', () => {
    const price = (copies: number): number => {
      const run = started();
      give(run, 'haggle', copies);
      return chestPrice({ price: 1000 }, run.players[0]!.powers.dear);
    };
    expect(price(1)).toBe(940);
    expect(price(5)).toBe(833);
    expect(price(9)).toBe(price(5));
    expect(CHESTS.small.price).toBeGreaterThan(0);
  });

  it('Ognisty ślad: a Zryw through a vampire burns it once and does not hurt her', () => {
    for (const copies of [0, 2]) {
      const run = started();
      give(run, 'trail', copies);
      const player = run.players[0]!;
      const foe = foeAt(run, 'vampire', 26);
      foe.life = foe.mostLife = 1000;
      let hurt = false;
      play(run, 1, { direction: 1, dash: true });
      for (let step = 0; step < 30 && player.mover.dash.active; step++) hurt ||= play(run, 1, { direction: 1, dash: true }).some(({ type }) => type === 'hurt');
      expect(hurt, String(copies)).toBe(copies === 0);
      expect(foe.burn?.stacks ?? 0).toBe(copies * FIND_EFFECTS.trail);
    }
  });

  it('Wspólny koc warms friends near, not her', () => {
    const left = (index: number): number => {
      const run = started(2);
      gather(run);
      give(run, 'blanket', 2, 0);
      const player = run.players[index]!;
      player.hearts = 1;
      const before = player.regenLeft;
      play(run, seconds(2));
      return before - player.regenLeft;
    };
    expect(left(1) / left(0)).toBeCloseTo(1 + 2 * FIND_EFFECTS.blanket.regen);
  });

  it('Anioł stróż keeps both safe after a Wskrzeszenie', () => {
    for (const [copies, safe] of [[0, WAVES.upInvulnerable], [2, FIND_EFFECTS.guardian.time + FIND_EFFECTS.guardian.more]] as const) {
      const run = started(2);
      gather(run, 4);
      give(run, 'guardian', copies);
      const [angel, fallen] = run.players;
      Object.assign(fallen!, { state: 'downed', hearts: 0, downedLeft: 30_000 });
      for (let step = 0; step < 600 && fallen!.state !== 'standing'; step++) play(run, 1, { interact: true });
      expect(fallen!.state).toBe('standing');
      expect(fallen!.invulnerableLeft).toBe(safe);
      expect(angel!.invulnerableLeft).toBe(copies === 0 ? 0 : safe);
    }
  });

  it('Bollywoodzki finał stuns those near with every 5th, 3rd or 2nd kill', () => {
    for (const [copies, needed] of [[1, 5], [2, 3], [3, 2]] as const) {
      const run = started();
      give(run, 'finale', copies);
      const near = target(run, 60);
      const far = target(run, 400);
      for (let kill = 1; kill <= needed; kill++) {
        expect(near.stunLeft).toBe(0);
        strike(run, foeAt(run, 'vampling', 60), 0, { damage: 999, kind: 'plain', with: 'stake' });
      }
      expect(near.stunLeft).toBe(FIND_EFFECTS.finale.stun);
      expect(far.stunLeft).toBe(0);
    }
  });
});

describe('balance of the Medyk and the Mamy', () => {
  it('the Medyk throws a quarter less far, and the Krawienie of the Nóż is a quarter weaker too', () => {
    const bled = (classId: 'basic' | 'medic'): number => {
      const run = started(1, { classes: [classId] });
      const foe = target(run);
      strike(run, foe, 0, { damage: 0, kind: 'plain', with: 'knife', bleeds: true });
      play(run, seconds(BLEED.time / 1000) + 1);
      return 9000 - foe.life;
    };
    expect(bled('medic') / bled('basic')).toBeCloseTo(0.75);
    expect(started(1, { classes: ['medic'] }).players[0]!.powers.reach).toBe(0.75);
    expect(WEAPONS.knife.life).toBeGreaterThan(0);
  });

  it('a Mama has at most two Wampirki about', () => {
    const run = started();
    run.players[0]!.invulnerableLeft = Infinity;
    const mother = foeAt(run, 'mother', 300);
    mother.life = mother.mostLife = FOES.mother.life;
    let born = 0;
    for (let at = 0; at < 30; at++) {
      play(run, seconds(1));
      born = Math.max(born, run.foes.filter(({ parent }) => parent === mother.id).length);
    }
    expect(born).toBe(RUN_MOTHER.most);
  });
});

describe('Kolekcja', () => {
  let db: DatabaseSync;
  beforeEach(() => void (db = openDatabase(':memory:')));

  it('keeps each thing once for an account, in the order of the game', () => {
    const me = Number(db.prepare("INSERT INTO accounts (nick, nick_key, password, created_at) VALUES ('Lomdi', 'lomdi', 'x', 0)").run().lastInsertRowid);
    const store = createCollectionStore(db);
    for (const id of ['knife', 'sharp', 'knife'] as const) store.add(me, id);
    db.prepare("INSERT INTO collection (account_id, loot) VALUES (?, 'gone-from-the-game')").run(me);
    expect(store.of(me)).toEqual(['sharp', 'knife']);
    expect(store.of(me + 1)).toEqual([]);
  });
});

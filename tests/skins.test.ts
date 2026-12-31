import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../server/db';
import { createExpeditionStore } from '../server/expedition';
import { createFaleStore, type TeamMember } from '../server/fale';
import { createSkinStore } from '../server/skins';
import { DRAW, SKIN_PRICES } from '../src/config/bread';
import { unlockedCharacters } from '../src/fale/characters';
import { breadForRun, breadForWaves, drawSkin, SKIN_QUALITIES, SKINS, slices } from '../src/sim/skins';

let db: DatabaseSync;
let me: number;
beforeEach(() => {
  db = openDatabase(':memory:');
  me = Number(db.prepare("INSERT INTO accounts (nick, nick_key, password, created_at) VALUES ('Lomdi', 'lomdi', 'x', 0)").run().lastInsertRowid);
});
/** Gives the numbers one after another. */
const numbers = (...values: number[]) => () => values.shift()!;

describe('Kromki chleba for a match (§20)', () => {
  it('grow with the Fale beaten, more for a Fala bossa', () => {
    expect([0, 1, 9, 10, 20].map((wave) => breadForWaves(wave, null))).toEqual([1, 3, 27, 40, 80]);
    // Who left has the Fale up to the one she left in, and nothing for only looking in.
    expect(breadForWaves(20, 5)).toBe(15);
    expect(breadForWaves(0, 1)).toBe(0);
  });

  it('grow with the Krainy, the vampires and the victory of a Wyprawa', () => {
    expect(breadForRun({ completed: 0, beaten: 5, won: false }, null)).toBe(1);
    expect(breadForRun({ completed: 2, beaten: 95, won: false }, null)).toBe(49);
    expect(breadForRun({ completed: 4, beaten: 900, won: true }, null)).toBe(140);
    expect(breadForRun({ completed: 4, beaten: 900, won: true }, 1)).toBe(20);
  });

  it('are named in Polish', () => {
    expect([1, 2, 5, 12, 22, 60].map(slices)).toEqual(['1 Kromka', '2 Kromki', '5 Kromek', '12 Kromek', '22 Kromki', '60 Kromek']);
  });

  it('come with the result of each mode', () => {
    const member: TeamMember = { id: me, nick: 'Lomdi', kills: 1, revives: 0, downs: 0, upgrades: {}, feats: [], classes: [], bread: 40 };
    createFaleStore(db).save({ district: 'bazar', players: 1, wave: 10, time: 1, points: 1, at: 1, members: [member] });
    createExpeditionStore(db).save({ completed: 1, reached: 1, won: false, time: 1, beaten: 30, at: 1, members: [{ id: me, nick: 'Lomdi', kills: 1, revives: 0, downs: 0, left: null, feats: [], bread: 23 }] });
    expect(createSkinStore(db).wallet(me)).toEqual({ bread: 63, skins: [] });
  });
});

describe('Skiny (§20)', () => {
  it('have every quality both in the Sklep and only in the draw', () => {
    for (const quality of SKIN_QUALITIES) {
      const prices = SKINS.filter((skin) => skin.quality === quality).map(({ price }) => price);
      expect(prices).toContain(null);
      expect(prices).toContain(SKIN_PRICES[quality]);
    }
    expect(SKIN_QUALITIES.reduce((sum, quality) => sum + DRAW.odds[quality], 0)).toBe(100);
  });

  it('are bought once, for enough Kromki, and never those of the draw', () => {
    const store = createSkinStore(db);
    store.add(me, SKIN_PRICES.epic + 10);
    expect(store.buy(me, 'eman')).toEqual({ bread: 10, skins: ['eman'] });
    expect(() => store.buy(me, 'eman')).toThrow('owned');
    expect(() => store.buy(me, 'marian')).toThrow('no-bread');
    expect(() => store.buy(me, 'gerard')).toThrow('draw-only');
    expect(() => store.buy(me, 'hulia')).toThrow('no-skin');
    expect(store.wallet(me)).toEqual({ bread: 10, skins: ['eman'] });
  });

  it('are drawn by their odds', () => {
    let seed = 1;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const counts = { rare: 0, epic: 0, legendary: 0 };
    for (let n = 0; n < 20_000; n++) counts[drawSkin([], random).quality]++;
    for (const quality of SKIN_QUALITIES) expect(Math.abs(counts[quality] / 200 - DRAW.odds[quality])).toBeLessThan(1.5);
    expect(drawSkin([], numbers(0, 0)).quality).toBe('rare');
    expect(drawSkin([], numbers(0.9999, 0.9999)).quality).toBe('legendary');
  });

  it('give a new one from the draw, or half the price back when she has all of that quality', () => {
    const rares = SKINS.filter(({ quality }) => quality === 'rare').map(({ id }) => id);
    const store = createSkinStore(db, () => 0);
    expect(() => store.draw(me)).toThrow('no-bread');
    store.add(me, DRAW.price * rares.length);
    for (const _ of rares) expect(store.draw(me).drawn).toMatchObject({ quality: 'rare', back: 0 });
    expect([...store.wallet(me).skins].sort()).toEqual([...rares].sort());
    store.add(me, DRAW.price);
    expect(store.draw(me)).toEqual({ wallet: { bread: DRAW.back, skins: store.wallet(me).skins }, drawn: { quality: 'rare', skin: null, back: DRAW.back } });
    db.prepare('UPDATE skins SET bread = 999, owned = ?').run(JSON.stringify(SKINS.map(({ id }) => id)));
    expect(() => store.draw(me)).toThrow('all-owned');
    expect(store.wallet(me).bread).toBe(999);
  });

  it('are not opened by the room, which the page writes', () => {
    expect([...unlockedCharacters({ scenes: {} }, () => true, () => true)]).not.toContain('eman');
  });
});

import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../server/db';
import { createExpeditionStore } from '../server/expedition';
import { createFaleStore, type TeamMember } from '../server/fale';
import { createSkinStore } from '../server/skins';
import { DRAW, SKIN_PRICES } from '../src/config/bread';
import { unlockedCharacters } from '../src/fale/characters';
import { DEFAULT_WHEEL, EXTRA_EMOTE_IDS, parseWheel, playableWheel } from '../src/sim/signals';
import { breadForRun, breadForWaves, drawPrize, PRIZES, SKIN_QUALITIES, SKINS, slices } from '../src/sim/skins';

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
    expect([0, 1, 9, 10, 20].map((wave) => breadForWaves(wave, null))).toEqual([1, 5, 45, 65, 130]);
    // Who left has the Fale up to the one she left in, and nothing for only looking in.
    expect(breadForWaves(20, 5)).toBe(25);
    expect(breadForWaves(0, 1)).toBe(0);
  });

  it('grow with the Krainy, the vampires and the victory of a Wyprawa', () => {
    expect(breadForRun({ completed: 0, beaten: 5, won: false }, null)).toBe(1);
    expect(breadForRun({ completed: 2, beaten: 95, won: false }, null)).toBe(24);
    expect(breadForRun({ completed: 4, beaten: 900, won: true }, null)).toBe(70);
    expect(breadForRun({ completed: 4, beaten: 900, won: true }, 1)).toBe(10);
  });

  it('are named in Polish', () => {
    expect([1, 2, 5, 12, 22, 60].map(slices)).toEqual(['1 Kromka', '2 Kromki', '5 Kromek', '12 Kromek', '22 Kromki', '60 Kromek']);
  });

  it('come with the result of each mode', () => {
    const member: TeamMember = { id: me, nick: 'Lomdi', kills: 1, revives: 0, downs: 0, upgrades: {}, feats: [], classes: [], bread: 40 };
    createFaleStore(db).save({ district: 'bazar', players: 1, wave: 10, time: 1, points: 1, at: 1, members: [member] });
    createExpeditionStore(db).save({ completed: 1, reached: 1, won: false, time: 1, beaten: 30, at: 1, members: [{ id: me, nick: 'Lomdi', kills: 1, revives: 0, downs: 0, left: null, feats: [], classes: [], bread: 23 }] });
    expect(createSkinStore(db).wallet(me)).toEqual({ bread: 63, skins: [], emotes: [] });
  });
});

describe('Skiny (§20)', () => {
  it('have every quality both in the Sklep and only in the draw', () => {
    for (const quality of SKIN_QUALITIES) {
      const prices = SKINS.filter((skin) => skin.quality === quality).map(({ price }) => price);
      expect(prices).toContain(null);
      expect(prices).toContain(SKIN_PRICES[quality]);
    }
    expect(PRIZES.reduce((sum, prize) => sum + DRAW.odds[prize], 0)).toBe(100);
  });

  it('are bought once, for enough Kromki, and never those of the draw', () => {
    const store = createSkinStore(db);
    store.add(me, SKIN_PRICES.epic + 10);
    expect(store.buy(me, 'eman')).toEqual({ bread: 10, skins: ['eman'], emotes: [] });
    expect(() => store.buy(me, 'eman')).toThrow('owned');
    expect(() => store.buy(me, 'marian')).toThrow('no-bread');
    expect(() => store.buy(me, 'gerard')).toThrow('draw-only');
    expect(() => store.buy(me, 'hulia')).toThrow('no-skin');
    expect(store.wallet(me)).toEqual({ bread: 10, skins: ['eman'], emotes: [] });
  });

  it('are drawn by their odds, an Emotka most often', () => {
    let seed = 1;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const nothing = { skins: [], emotes: [] };
    const counts = { emote: 0, rare: 0, epic: 0, legendary: 0 };
    for (let n = 0; n < 20_000; n++) counts[drawPrize(nothing, random).prize]++;
    for (const prize of PRIZES) expect(Math.abs(counts[prize] / 200 - DRAW.odds[prize])).toBeLessThan(1.5);
    expect(drawPrize(nothing, numbers(0, 0))).toEqual({ prize: 'emote', skin: null, emote: EXTRA_EMOTE_IDS[0], back: 0 });
    expect(drawPrize(nothing, numbers(0.9999, 0.9999))).toMatchObject({ prize: 'legendary', emote: null, back: 0 });
  });

  it('and Emotki come new from the draw, or half the price back when she has all of that kind', () => {
    const store = createSkinStore(db, () => 0);
    expect(() => store.draw(me)).toThrow('no-bread');
    store.add(me, DRAW.price * EXTRA_EMOTE_IDS.length);
    for (const _ of EXTRA_EMOTE_IDS) expect(store.draw(me).drawn).toMatchObject({ prize: 'emote', back: 0 });
    expect([...store.wallet(me).emotes].sort()).toEqual([...EXTRA_EMOTE_IDS].sort());
    store.add(me, DRAW.price);
    expect(store.draw(me)).toEqual({ wallet: { bread: DRAW.back, skins: [], emotes: store.wallet(me).emotes }, drawn: { prize: 'emote', skin: null, emote: null, back: DRAW.back } });
    // Every Skin of a quality too.
    const rares = SKINS.filter(({ quality }) => quality === 'rare').map(({ id }) => id);
    expect(drawPrize({ skins: rares, emotes: [] }, numbers(0.8, 0))).toEqual({ prize: 'rare', skin: null, emote: null, back: DRAW.back });
    db.prepare('UPDATE skins SET bread = 999, owned = ?').run(JSON.stringify(SKINS.map(({ id }) => id)));
    expect(() => store.draw(me)).toThrow('all-owned');
    expect(store.wallet(me).bread).toBe(999);
    // Without the Emotki there is still something to draw.
    db.prepare("UPDATE skins SET emotes = '[]'").run();
    expect(store.draw(me).drawn.emote).not.toBeNull();
  });

  it('never give the same thing twice, down to the last one', () => {
    let seed = 7;
    const store = createSkinStore(db, () => (seed = (seed * 48271) % 2147483647) / 2147483647);
    const all = SKINS.length + EXTRA_EMOTE_IDS.length;
    const got: string[] = [];
    while (got.length < all) {
      store.add(me, DRAW.price);
      const { skin, emote, back } = store.draw(me).drawn;
      if (skin ?? emote) got.push(`${skin ? 'skin' : 'emote'} ${skin ?? emote}`);
      else expect(back).toBe(DRAW.back);
    }
    expect(new Set(got).size).toBe(all);
    store.add(me, DRAW.price);
    expect(() => store.draw(me)).toThrow('all-owned');
  });

  it('keep the Kromki of a table made before the Emotki', () => {
    db.exec('CREATE TABLE skins (account_id INTEGER PRIMARY KEY, bread INTEGER NOT NULL DEFAULT 0, owned TEXT NOT NULL DEFAULT \'[]\')');
    db.prepare("INSERT INTO skins VALUES (?, 7, '[\"eman\"]')").run(me);
    expect(createSkinStore(db).wallet(me)).toEqual({ bread: 7, skins: ['eman'], emotes: [] });
  });

  it('are not opened by the room, which the page writes', () => {
    expect([...unlockedCharacters({ scenes: {} }, () => true, () => true)]).not.toContain('eman');
  });
});

describe('the Emotki of the wheel (§9)', () => {
  it('are four different ones, whatever was kept', () => {
    expect(parseWheel(null)).toEqual(DEFAULT_WHEEL);
    expect(parseWheel(['fire', 'fire', 'nobody', 'oops'])).toEqual(['fire', 'oops', 'wave', 'dance']);
    expect(parseWheel(['fire', 'love', 'cry', 'bat', 'chai'])).toEqual(['fire', 'love', 'cry', 'bat']);
  });

  it('give way to those of everybody when she has not got them', () => {
    expect(playableWheel(['fire', 'oops', 'love', 'wave'], ['love'])).toEqual(['dance', 'oops', 'love', 'wave']);
    expect(playableWheel(['fire', 'love', 'cry', 'bat'], [])).toEqual(DEFAULT_WHEEL);
  });
});

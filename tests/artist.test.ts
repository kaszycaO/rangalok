import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { newGame, parseSave } from '../src/core/save';
import { DECOR, ROOM_ITEMS } from '../src/room/catalog';
import { buyPainting, drawPainting, OFFER_SIZE, paintingOf, prepareOffer, refillOffer } from '../src/room/artist';
import { PAINTINGS, QUALITIES, type Quality } from '../src/room/paintings';
import { RoomStore } from '../src/room/store';

function memory() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) };
}
/** The same numbers again and again. */
const sequence = (...values: number[]) => {
  let index = 0;
  return () => values[index++ % values.length]!;
};
const count = (quality: Quality) => PAINTINGS.filter((painting) => painting.quality === quality).length;

describe('paintings', () => {
  it('are 30 with the planned qualities, prices and images', () => {
    // Twenty of the first chapter and ten of the second, in one pool.
    expect([count('common'), count('rare'), count('epic'), count('legendary')]).toEqual([15, 8, 4, 3]);
    expect(Object.values(QUALITIES).reduce((sum, { chance }) => sum + chance, 0)).toBe(100);
    for (const painting of PAINTINGS) {
      expect(painting.price).toBe(QUALITIES[painting.quality].price);
      expect(painting.placement).toBe('wall');
      expect(existsSync(`public/assets/${painting.image}`), painting.image).toBe(true);
      expect(ROOM_ITEMS.get(painting.id)).toBe(painting);
    }
    expect(new Set([...DECOR, ...PAINTINGS].map(({ id }) => id)).size).toBe(DECOR.length + PAINTINGS.length);
  });

  it('are not sold in the shop', () => {
    expect(DECOR.some(({ id }) => paintingOf(id))).toBe(false);
  });
});

describe('drawing', () => {
  it('chooses the quality by its chance', () => {
    expect(drawPainting(PAINTINGS, sequence(0.59, 0))?.quality).toBe('common');
    expect(drawPainting(PAINTINGS, sequence(0.6, 0))?.quality).toBe('rare');
    expect(drawPainting(PAINTINGS, sequence(0.95, 0))?.quality).toBe('epic');
    expect(drawPainting(PAINTINGS, sequence(0.97, 0))?.quality).toBe('legendary');
  });

  it('gives the chance of an empty quality to the others', () => {
    const rest = PAINTINGS.filter(({ quality }) => quality !== 'common');
    // 25 + 11 + 4: a quarter of 40 is 10, still rare; 38 is the legendary part.
    expect(drawPainting(rest, sequence(0.6, 0))?.quality).toBe('rare');
    expect(drawPainting(rest, sequence(0.95, 0))?.quality).toBe('legendary');
    expect(drawPainting([], Math.random)).toBeNull();
  });

  it('never offers the same painting twice or one already owned', () => {
    const owned = new Set(PAINTINGS.slice(0, 15).map(({ id }) => id));
    for (let run = 0; run < 50; run++) {
      const offer = refillOffer(undefined, (id) => owned.has(id), Math.random);
      expect(offer).toHaveLength(OFFER_SIZE);
      expect(new Set(offer).size).toBe(OFFER_SIZE);
      expect(offer.some((id) => owned.has(id))).toBe(false);
    }
    const allButOne = new Set(PAINTINGS.slice(1).map(({ id }) => id));
    expect(refillOffer(undefined, (id) => allButOne.has(id), Math.random)).toEqual([PAINTINGS[0]!.id]);
  });
});

describe('the offer', () => {
  it('is kept in the save for each level and does not change by itself', () => {
    const save = newGame('easy', 'bazar');
    const room = new RoomStore(memory());
    expect(prepareOffer(save, 'bazar', room, Math.random)).toBe(true);
    const first = [...save.offers['bazar']!];
    expect(prepareOffer(save, 'bazar', room, Math.random)).toBe(false);
    expect(save.offers['bazar']).toEqual(first);
    prepareOffer(save, 'ghaty', room, Math.random);
    expect(Object.keys(save.offers)).toEqual(['bazar', 'ghaty']);
    expect(parseSave(JSON.stringify(save))?.offers['bazar']).toEqual(first);
  });

  it('is drawn anew after a purchase, without what was bought', () => {
    const save = { ...newGame('easy', 'bazar'), brushes: 500 };
    const room = new RoomStore(memory());
    prepareOffer(save, 'bazar', room, Math.random);
    const painting = paintingOf(save.offers['bazar']![0]!)!;
    let written = 0;
    expect(buyPainting(painting, 'bazar', save, room, () => ++written > 0, Math.random)).toBe('bought');
    expect(written).toBe(1);
    expect(save.brushes).toBe(500 - painting.price);
    expect(room.owns(painting.id)).toBe(true);
    expect(save.offers['bazar']).toHaveLength(OFFER_SIZE);
    expect(save.offers['bazar']).not.toContain(painting.id);
  });

  it('stays as it was when the purchase fails', () => {
    const save = { ...newGame('easy', 'bazar'), brushes: 10 };
    const room = new RoomStore(memory());
    prepareOffer(save, 'bazar', room, Math.random);
    const before = [...save.offers['bazar']!];
    const painting = paintingOf(before[0]!)!;
    expect(buyPainting(painting, 'bazar', save, room, () => true, Math.random)).toBe('poor');
    save.brushes = 500;
    expect(buyPainting(painting, 'bazar', save, room, () => false, Math.random)).toBe('failed');
    expect(save.offers['bazar']).toEqual(before);
    expect(save.brushes).toBe(500);
    expect(room.owns(painting.id)).toBe(false);
  });

  it('drops paintings bought meanwhile, e.g. in another level', () => {
    const save = newGame('easy', 'bazar');
    const room = new RoomStore(memory());
    prepareOffer(save, 'bazar', room, Math.random);
    const [gone] = save.offers['bazar']!;
    room.add(gone!);
    expect(prepareOffer(save, 'bazar', room, Math.random)).toBe(true);
    expect(save.offers['bazar']).not.toContain(gone);
    expect(save.offers['bazar']).toHaveLength(OFFER_SIZE);
  });

  it('is missing from older saves and damaged ones are refused', () => {
    const { offers, ...old } = newGame('easy', 'bazar');
    expect(parseSave(JSON.stringify(old))?.offers).toEqual({});
    expect(parseSave(JSON.stringify({ ...old, offers: { bazar: [1] } }))).toBeNull();
    expect(offers).toEqual({});
  });
});

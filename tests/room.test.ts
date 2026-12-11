import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Chronicle } from '../src/core/chronicle';
import { FULL_COLOR, RED_STEP } from '../src/core/colorMask';
import { hasRed, hasYellow, heroineColorOf, MIRROR_ID } from '../src/core/powers';
import { newGame } from '../src/core/save';
import { DECOR, EQUIPMENT, ROOM_ITEMS, surfacesOf, type Surface } from '../src/room/catalog';
import { PAINTINGS } from '../src/room/paintings';
import { Projection } from '../src/room/projection';
import { buy } from '../src/room/purchase';
import { parseRoom, RoomStore } from '../src/room/store';

function memory() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) };
}
const broken = { getItem: () => null, setItem: () => { throw new Error('full'); } };
const item = (id: string) => DECOR.find((found) => found.id === id)!;

describe('catalog', () => {
  it('has unique ids and existing images', () => {
    expect(new Set(DECOR.map(({ id }) => id)).size).toBe(DECOR.length);
    for (const thing of DECOR) if (thing.kind === 'furnishing') expect(existsSync(`public/assets/${thing.image}`), thing.image).toBe(true);
    for (const thing of EQUIPMENT) expect(existsSync(`public/assets/${thing.image}`), thing.image).toBe(true);
    const ids = [...DECOR, ...EQUIPMENT].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => ROOM_ITEMS.has(id))).toBe(true);
  });

  it('knows the size of every painting, and those drawn finer hang just as big', () => {
    for (const { id, image, width, height, scale } of PAINTINGS) {
      const png = readFileSync(`public/assets/${image}`);
      // Width and height of the IHDR chunk.
      expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, id).toEqual({ width, height });
      expect([1, 2], id).toContain(scale);
      // On the back wall no bigger than the old ones: 80×60 room pixels at most.
      expect(width * scale <= 80 && height * scale <= 60, id).toBe(true);
    }
  });
});

describe('projection', () => {
  const projection = new Projection(780, 360);
  it('comes back from the screen to the same spot and surface', () => {
    for (const surface of ['back', 'left', 'right', 'floor', 'ceiling'] as Surface[]) {
      for (const [u, v] of [[0.2, 0.3], [0.5, 0.5], [0.8, 0.6]] as const) {
        const point = projection.toScreen({ surface, u, v });
        const spot = projection.toSpot(point, surface);
        expect(spot.u).toBeCloseTo(u);
        expect(spot.v).toBeCloseTo(v);
        expect(projection.surfaceAt(point, ['back', 'left', 'right', 'floor', 'ceiling'])).toBe(surface);
      }
    }
  });

  it('keeps things inside and on allowed surfaces', () => {
    const far = { x: -500, y: 900 };
    expect(projection.surfaceAt(far, surfacesOf('stand'))).toBe('floor');
    const { u, v } = projection.toSpot(far, 'floor');
    expect([u, v]).toEqual([0, 0]);
  });
});

describe('room', () => {
  it('drops what is damaged, but keeps unknown things', () => {
    const room = parseRoom(JSON.stringify({
      owned: ['rug', 'rug', 'from-the-future', 5],
      placed: [{ id: 'rug', surface: 'back', u: 0, v: 0 }, { id: 'bed', surface: 'floor', u: 0.5, v: 0.5 }, { id: 'rug', surface: 'floor', u: 2, v: 0 }],
      wallpaper: 'wall-mandala',
      flooring: 'rug',
    }));
    expect(room).toEqual({ owned: ['rug', 'from-the-future'], placed: [], wallpaper: null, flooring: null });
    for (const text of [null, '', '{', '[]', '5']) expect(parseRoom(text).owned).toEqual([]);
  });

  it('remembers where things are', () => {
    const storage = memory();
    const store = new RoomStore(storage);
    store.add('rug');
    store.add('plant');
    store.add('wall-mandala');
    store.move('plant', { surface: 'floor', u: 0.1, v: 0.9 });
    store.hide('rug');
    const again = new RoomStore(storage);
    expect(again.room.placed).toEqual([{ id: 'plant', surface: 'floor', u: 0.1, v: 0.9 }]);
    expect(again.stored.map(({ id }) => id)).toEqual(['rug']);
    expect(again.room.wallpaper).toBe('wall-mandala');
  });
});

describe('buying', () => {
  const game = (brushes: number) => ({ ...newGame('easy', 'bazar'), brushes });

  it('takes brushes once and saves at once', () => {
    const room = new RoomStore(memory());
    const save = game(100);
    let written = 0;
    const write = (): boolean => ++written > 0;
    expect(buy(item('rug'), save, room, write)).toBe('bought');
    expect(buy(item('rug'), save, room, write)).toBe('owned');
    expect([save.brushes, written]).toEqual([55, 1]);
    expect(buy(item('bed'), save, room, write)).toBe('poor');
  });

  it('changes nothing when saving fails', () => {
    const save = game(100);
    const room = new RoomStore(memory());
    expect(buy(item('rug'), save, room, () => false)).toBe('failed');
    expect(buy(item('rug'), save, new RoomStore(broken), () => true)).toBe('failed');
    expect(save.brushes).toBe(100);
    expect(room.room).toMatchObject({ owned: [], placed: [] });
  });
});

describe('colours of the account', () => {
  it('a finished chapter stays in the chronicle', () => {
    const storage = memory();
    const chronicle = new Chronicle(storage);
    expect(chronicle.hasChapter('rozdzial-1')).toBe(false);
    chronicle.addChapter('rozdzial-1');
    expect(new Chronicle(storage).hasChapter('rozdzial-1')).toBe(true);
  });

  it('the grey mirror in the room puts the red out', () => {
    expect(ROOM_ITEMS.has(MIRROR_ID)).toBe(true);
    expect(hasRed(true, [])).toBe(true);
    expect(hasRed(true, ['bed', MIRROR_ID])).toBe(false);
    expect(hasRed(false, [])).toBe(false);
    // A later chapter is made for the powers before it: the mirror leaves them there.
    expect(hasRed(true, [MIRROR_ID], 1)).toBe(true);
    expect(hasYellow(true, [MIRROR_ID], 1)).toBe(false);
    expect(hasYellow(true, [MIRROR_ID], 2)).toBe(true);
    expect(hasYellow(true, [], 1)).toBe(true);
  });

  it('she begins in the colours she has', () => {
    expect(heroineColorOf(0, true)).toBe(RED_STEP);
    expect(heroineColorOf(0, false)).toBe(0);
    expect(heroineColorOf(FULL_COLOR, true)).toBe(FULL_COLOR);
  });
});

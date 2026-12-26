/** Strokes for drawing a Dzielnica of Fale: those of a Kraina (land-generator/kit.ts), and doors of Szare bloki. */
import { TILE } from '../../src/config/gameplay.ts';
import type { District, DistrictObject, EntryEnemy, StationNpc } from '../../src/district/types.ts';
import { Canvas } from '../land-generator/kit.ts';

type Spot = [number, number];

export class DistrictCanvas extends Canvas {
  private readonly place_: { id: string; name: string; theme: string };

  constructor(place: { id: string; name: string; theme: string }, columns: number, rows: number) {
    super({ ...place, stage: 1 }, columns, rows);
    this.place_ = place;
  }

  /** The list of the Canvas, which only the drawing of Ozdoby reads as one of a Kraina. */
  private get list(): DistrictObject[] {
    return this.objects as unknown as DistrictObject[];
  }

  /** A room in the solid Teren, its floor at row `floor`, `h` rows high, painted behind when given a wall. */
  room(c: number, floor: number, w: number, h: number, wall?: string): this {
    this.carve(c, floor - h, w, h);
    return wall ? this.wall(c, floor - h, w, h, wall) : this;
  }

  /** A doorway through a wall `w` thick, shut with Szare bloki; no higher than a player, so that one Zryw clears it whole. */
  door(c: number, floor: number, wall: string, w = 2, h = 2): this {
    this.room(c, floor, w, h, wall);
    for (let row = floor - h; row < floor; row++) {
      for (let column = c; column < c + w; column++) this.list.push({ type: 'greyBlock', id: `block-${column}-${row}`, x: column * TILE + TILE / 2, y: (row + 1) * TILE });
    }
    return this;
  }

  /** The marker and the name of a Strefa. */
  zone(id: string, name: string, c: number, r: number): this {
    this.list.push({ type: 'zone', name, ...this.put('zone', c, r), id });
    return this;
  }

  spot(type: 'start' | 'motherSpot' | 'hook' | 'landing', ...spots: Spot[]): this {
    for (const [c, r] of spots) this.list.push({ type, ...this.put(type, c, r) });
    return this;
  }

  entry(c: number, r: number, types?: EntryEnemy[]): this {
    this.list.push({ type: 'entry', ...this.put('entry', c, r), ...(types ? { types } : {}) });
    return this;
  }

  station(npc: StationNpc, c: number, r: number): this {
    this.list.push({ type: 'station', npc, ...this.put('station', c, r), id: `station-${npc}` });
    return this;
  }

  bossArena(c: number, r: number, width: number, height: number): this {
    this.list.push({ type: 'bossArena', width, height, ...this.put('bossArena', c, r) });
    return this;
  }

  /** An Ozdoba `height` px long under the block over this column and row. */
  hung(decorId: string, height: number, ...spots: Spot[]): this {
    for (const [c, r] of spots) {
      let top = r;
      while (!this.isSolid(c, top - 1)) top--;
      this.float(decorId, c, top * TILE + height);
    }
    return this;
  }

  district(): District {
    const { terrain, textures, skin, backdrop } = this.land();
    const { id, name, theme } = this.place_;
    return { formatVersion: 1, kind: 'district', id, name, theme, ...(textures ? { textures } : {}), terrain, ...(skin ? { skin } : {}), ...(backdrop ? { backdrop } : {}), objects: this.list };
  }
}

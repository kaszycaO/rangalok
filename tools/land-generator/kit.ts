/** Strokes for drawing a Kraina: tiles in columns and rows, objects standing on the ground. See README.md. */
import { TILE } from '../../src/config/gameplay.ts';
import { NavGraph, VAMPIRE_REACH } from '../../src/district/navigation.ts';
import type { EntryEnemy, StationNpc } from '../../src/district/types.ts';
import type { Land, LandObject, LandStage } from '../../src/land/types.ts';
import { TEXTURE_LETTERS } from '../../src/level/textures.ts';
import { TileGrid } from '../../src/sim/grid.ts';

export interface LandHead {
  id: string;
  name: string;
  stage: LandStage;
  theme?: string;
  natives?: EntryEnemy[];
}

export interface House {
  /** Left column, width, and the row of the ground it stands on. */
  c: number;
  w: number;
  base: number;
  /** Rows of the floors from the lowest up; the last is the roof. */
  floors: number[];
  wall: string;
  floor?: string;
  roof: string;
  window?: string;
}

/** What `spread` keeps apart counts a row as this many columns: floors matter more than walking. */
const ROW_WEIGHT = 2;

export class Canvas {
  readonly columns: number;
  readonly rows: number;
  private readonly solid: string[][];
  private readonly skin: string[][];
  private readonly back: string[][];
  private readonly textures: string[] = [];
  private readonly objects: LandObject[] = [];
  private readonly counts: Record<string, number> = {};
  private readonly head: LandHead;

  constructor(head: LandHead, columns: number, rows: number) {
    this.head = head;
    this.columns = columns;
    this.rows = rows;
    const empty = (): string[][] => Array.from({ length: rows }, () => Array.from({ length: columns }, () => '.'));
    this.solid = empty();
    this.skin = empty();
    this.back = empty();
  }

  private letter(texture: string): string {
    let index = this.textures.indexOf(texture);
    if (index < 0) index = this.textures.push(texture) - 1;
    return TEXTURE_LETTERS[index]!;
  }

  private each(c: number, r: number, w: number, h: number, paint: (column: number, row: number) => void): void {
    for (let row = Math.max(0, r); row < Math.min(this.rows, r + h); row++) {
      for (let column = Math.max(0, c); column < Math.min(this.columns, c + w); column++) paint(column, row);
    }
  }

  /** Solid Teren, of a texture when given. */
  fill(c: number, r: number, w: number, h: number, texture?: string): this {
    const letter = texture ? this.letter(texture) : '.';
    this.each(c, r, w, h, (column, row) => {
      this.solid[row]![column] = '#';
      this.skin[row]![column] = letter;
    });
    return this;
  }

  carve(c: number, r: number, w: number, h: number): this {
    this.each(c, r, w, h, (column, row) => {
      this.solid[row]![column] = '.';
      this.skin[row]![column] = '.';
    });
    return this;
  }

  /** Painted behind: a wall of a house one walks in front of. */
  wall(c: number, r: number, w: number, h: number, texture: string): this {
    const letter = this.letter(texture);
    this.each(c, r, w, h, (column, row) => (this.back[row]![column] = letter));
    return this;
  }

  /** The ground from row `r` to the bottom. */
  ground(c: number, r: number, w: number, texture?: string): this {
    return this.fill(c, r, w, this.rows - r, texture);
  }

  /** A row of ledges, each `dc` columns on and `dr` rows down (up when negative) from the last. */
  steps(c: number, r: number, count: number, dc: number, dr: number, w: number, texture?: string): this {
    for (let at = 0; at < count; at++) this.fill(c + at * dc, r + at * dr, w, 1, texture);
    return this;
  }

  /** Ledges to and fro in a shaft `w` wide, from just over `bottom` up to `top`, 3 rows apart. */
  climb(c: number, bottom: number, top: number, w: number, texture?: string, ledge = 3): this {
    let left = true;
    for (let row = bottom - 3; row > top; row -= 3) {
      this.fill(left ? c : c + w - ledge, row, ledge, 1, texture);
      left = !left;
    }
    return this;
  }

  /** A house open at the sides: painted wall, floors with a way up through each at alternate ends, and a roof. */
  house({ c, w, base, floors, wall, floor = 'planks', roof, window = 'window-lit' }: House): this {
    const highest = floors.at(-1)!;
    this.wall(c + 1, highest + 1, w - 2, base - highest - 1, wall);
    floors.forEach((row, index) => {
      this.fill(c, row, w, 1, index === floors.length - 1 ? roof : floor);
      const gap = index % 2 === 0 ? c + 2 : c + w - 7;
      this.carve(gap, row, 5, 1);
      this.climb(gap, floors[index - 1] ?? base, row, 5, floor, 2);
    });
    for (let row = highest + 3; row < base - 2; row += 6) for (let at = c + 8; at < c + w - 8; at += 7) this.wall(at, row, 1, 2, window);
    return this;
  }

  /** A shaft `w` wide through the Teren from row `top` down to the floor at row `bottom`, with ledges to climb. */
  shaft(c: number, top: number, bottom: number, w: number, wall: string): this {
    this.wall(c, top, w, bottom - top, wall);
    return this.carve(c, top, w, bottom - top).climb(c, bottom, top, w, 'planks', 2);
  }

  /**
   * Spots a plain jump reaches from the first start and leaves again, with `room` free tiles to both sides: `count` of
   * them, each as far as can be from the earlier ones and at least `apart` from the objects already placed.
   */
  private spots(count: number, room: number, apart: number, height: number, rows: [number, number]): [number, number][] {
    const start = this.objects.find(({ type }) => type === 'start');
    if (!start) throw new Error(`${this.head.id}: najpierw start`);
    const graph = new NavGraph(new TileGrid(this.solid.map((row) => row.join('')), { closedTop: true }), VAMPIRE_REACH);
    const home = graph.segmentBelow(start.x, start.y - 1)!.index;
    const back = graph.reachable([home], undefined, true);
    const free: [number, number][] = [];
    for (const index of graph.reachable([home])) {
      const { row, first, last } = graph.segments[index]!;
      if (!back.has(index) || row < rows[0] || row > rows[1]) continue;
      for (let c = first + room; c <= last - room; c++) {
        let clear = c > 1 && c < this.columns - 2;
        for (let at = c - room; clear && at <= c + room; at++) for (let up = 1; up <= height; up++) if (this.isSolid(at, row - up)) clear = false;
        if (clear) free.push([c, row]);
      }
    }
    const distance = (a: [number, number], c: number, r: number): number => Math.hypot(a[0] - c, (a[1] - r) * ROW_WEIGHT);
    const nearest = free.map((spot) => Math.min(...this.objects.map(({ x, y }) => distance(spot, Math.floor(x / TILE), y / TILE))));
    const allowed = nearest.map((far) => far >= apart);
    const own = free.map(() => Infinity);
    const chosen: [number, number][] = [];
    while (chosen.length < count) {
      let best = -1;
      const worth = (at: number): number => Math.min(own[at]!, nearest[at]! * 2);
      free.forEach((_, at) => {
        if (allowed[at] && own[at]! >= apart && (best < 0 || worth(at) > worth(best))) best = at;
      });
      if (best < 0) break;
      const spot = free[best]!;
      chosen.push([spot[0], spot[1] - 1]);
      free.forEach((other, at) => (own[at] = Math.min(own[at]!, distance(other, spot[0], spot[1]))));
    }
    return chosen;
  }

  /** Places for starts, the Posąg and Skrzynki, spread evenly over all there is to reach. */
  spread(type: 'start' | 'statue' | 'chest', count: number): this {
    const [room, apart, height] = { start: [2, 6, 3], statue: [6, 5, 5], chest: [1, 4, 3] }[type] as [number, number, number];
    const spots = this.spots(count, room, apart, height, [0, this.rows]);
    return type === 'chest' ? this.chests(...spots) : this.place(type, ...spots);
  }

  /** Ozdoby spread the same way, `half` tiles of ground to both sides, only on ground between the rows given. */
  strew(decorId: string, count: number, half = 1, height = 2, rows: [number, number] = [0, this.rows]): this {
    return this.decor(decorId, ...this.spots(count, half, 3, height, rows));
  }

  /** Pictures hung `up` tiles over the ground, spread the same way. */
  hang(decorId: string, count: number, half = 1, up = 2, height = 2, rows: [number, number] = [0, this.rows]): this {
    const hung = this.spots(count, half, 3, up + height, rows);
    for (const [c, r] of hung) {
      const spot = this.put('decor', c, r);
      this.objects.push({ type: 'decor', decorId, ...spot, y: spot.y - up * TILE });
    }
    return this;
  }

  isSolid(c: number, r: number): boolean {
    return this.solid[r]?.[c] === '#';
  }

  /** The ground a thing dropped into this column from row `r` lands on. */
  floor(c: number, r: number): number {
    for (let row = r; row < this.rows; row++) if (this.isSolid(c, row)) return row;
    throw new Error(`${this.head.id}: nic pod kolumną ${c} od wiersza ${r}`);
  }

  private put(type: string, c: number, r: number): { id: string; x: number; y: number } {
    this.counts[type] = (this.counts[type] ?? 0) + 1;
    return { id: `${type}-${this.counts[type]}`, x: c * TILE + TILE / 2, y: this.floor(c, r) * TILE };
  }

  /** Each at [column, row]: it falls from there onto the ground. */
  place(type: 'start' | 'statue' | 'gate' | 'throne', ...spots: [number, number][]): this {
    for (const [c, r] of spots) this.objects.push({ type, ...this.put(type, c, r) });
    return this;
  }

  chests(...spots: [number, number][]): this {
    for (const [c, r] of spots) this.objects.push({ type: 'chest', ...this.put('chest', c, r) });
    return this;
  }

  hard(...spots: [number, number][]): this {
    for (const [c, r] of spots) this.objects.push({ type: 'chest', hard: true, ...this.put('hard', c, r) });
    return this;
  }

  stall(npc: StationNpc, c: number, r: number): this {
    this.objects.push({ type: 'stall', npc, ...this.put('stall', c, r) });
    return this;
  }

  decor(decorId: string, ...spots: [number, number][]): this {
    for (const [c, r] of spots) this.objects.push({ type: 'decor', decorId, ...this.put('decor', c, r) });
    return this;
  }

  land(): Land {
    const rows = (layer: string[][]): string[] => layer.map((row) => row.join(''));
    const painted = (layer: string[][]): boolean => layer.some((row) => row.some((letter) => letter !== '.'));
    const { id, name, stage, theme, natives = [] } = this.head;
    return {
      formatVersion: 1,
      kind: 'land',
      id,
      name,
      stage,
      ...(theme ? { theme } : {}),
      ...(this.textures.length > 0 ? { textures: this.textures } : {}),
      terrain: rows(this.solid),
      ...(painted(this.skin) ? { skin: rows(this.skin) } : {}),
      ...(painted(this.back) ? { backdrop: rows(this.back) } : {}),
      natives,
      objects: this.objects,
    };
  }
}

/** Strokes for drawing a Kraina: tiles in columns and rows, objects standing on the ground. See README.md. */
import { TILE } from '../../src/config/gameplay.ts';
import type { EntryEnemy, StationNpc } from '../../src/district/types.ts';
import type { Land, LandObject, LandStage } from '../../src/land/types.ts';
import { TEXTURE_LETTERS } from '../../src/level/textures.ts';

export interface LandHead {
  id: string;
  name: string;
  stage: LandStage;
  theme?: string;
  natives?: EntryEnemy[];
}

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

import { TILE } from '../config/gameplay.ts';
import { SOLID } from '../level/terrain.ts';

/** Which tiles stop a body: the Teren, plus Szare bloki until they are broken. */
export class TileGrid {
  readonly columns: number;
  readonly rows: number;
  private readonly solid: Uint8Array;
  /** Nothing gets out over the top, as in a Dzielnica; in the story the sky is open. */
  private readonly closedTop: boolean;

  constructor(terrain: readonly string[], { closedTop = false }: { closedTop?: boolean } = {}) {
    this.closedTop = closedTop;
    this.rows = terrain.length;
    this.columns = terrain[0]?.length ?? 0;
    this.solid = new Uint8Array(this.columns * this.rows);
    terrain.forEach((row, r) => {
      for (let c = 0; c < this.columns; c++) if (row[c] === SOLID) this.solid[r * this.columns + c] = 1;
    });
  }

  get width(): number {
    return this.columns * TILE;
  }

  get height(): number {
    return this.rows * TILE;
  }

  /** The sides stop bodies like walls; below the area is open, and above unless closedTop. */
  isSolid(column: number, row: number): boolean {
    if (column < 0 || column >= this.columns) return true;
    if (row < 0) return this.closedTop;
    if (row >= this.rows) return false;
    return this.solid[row * this.columns + column] === 1;
  }

  /** A Szary blok placed or broken. */
  set(column: number, row: number, solid: boolean): void {
    if (column < 0 || column >= this.columns || row < 0 || row >= this.rows) return;
    this.solid[row * this.columns + column] = solid ? 1 : 0;
  }
}

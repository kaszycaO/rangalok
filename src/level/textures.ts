import { EMPTY } from './terrain.ts';

/** Letters standing for textures in a level's rows, by their place on its list. */
export const TEXTURE_LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

/** The texture id at a cell, or null when there is none. */
export function textureAt(rows: readonly string[] | undefined, textures: readonly string[], column: number, row: number): string | null {
  const letter = rows?.[row]?.[column];
  if (letter === undefined || letter === EMPTY) return null;
  return textures[TEXTURE_LETTERS.indexOf(letter)] ?? null;
}

/**
 * The tile of a backdrop, numbered as in terrainFrame. Walls have an edge where the backdrop ends; inset textures,
 * such as windows, also where another texture begins. The backdrop goes on past the area.
 */
export function backdropFrame(rows: readonly string[], column: number, row: number, inset: boolean): number {
  const own = rows[row]?.[column];
  const edge = (c: number, r: number): boolean => {
    const other = rows[r]?.[c];
    return other !== undefined && (other === EMPTY || (inset && other !== own));
  };
  return (
    (edge(column, row - 1) ? 1 : 0) +
    (edge(column + 1, row) ? 2 : 0) +
    (edge(column, row + 1) ? 4 : 0) +
    (edge(column - 1, row) ? 8 : 0)
  );
}

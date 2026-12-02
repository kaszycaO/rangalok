import { TILE } from '../config/gameplay';

/** Temporary level for tuning controls; stage 2 replaces it with the JSON level format. */
const COLUMNS = 120;
const ROWS = 22;
const GROUND_ROW = 17;

export interface TestLevel {
  solid: boolean[][];
  spawn: { x: number; y: number };
  portal: { x: number; y: number };
}

export function createTestLevel(): TestLevel {
  const holes: [from: number, to: number][] = [[22, 24], [45, 49], [72, 75], [90, 95]];
  const solid = Array.from({ length: ROWS }, (_, row) =>
    Array.from(
      { length: COLUMNS },
      (_, column) => row >= GROUND_ROW && !holes.some(([from, to]) => column >= from && column < to),
    ),
  );
  const fill = (column: number, row: number, width: number, height = 1): void => {
    for (let r = row; r < row + height; r++) {
      for (let c = column; c < column + width; c++) solid[r]![c] = true;
    }
  };
  fill(12, 14, 4);
  fill(18, 11, 4);
  fill(30, 16, 2);
  fill(34, 15, 2, 2);
  fill(38, 14, 2, 3);
  fill(55, 14, 5);
  fill(62, 11, 5);
  fill(69, 8, 3);
  fill(80, 15, 1, 2);
  fill(84, 14, 1, 3);
  fill(91, 14, 2);
  return {
    solid,
    spawn: { x: 3 * TILE, y: GROUND_ROW * TILE },
    portal: { x: 9 * TILE, y: GROUND_ROW * TILE },
  };
}

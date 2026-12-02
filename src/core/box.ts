export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Box standing at (x, y), the bottom centre. */
export const boxAt = (x: number, y: number, width: number, height: number): Box => ({
  left: x - width / 2,
  right: x + width / 2,
  top: y - height,
  bottom: y,
});

export const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** She was above the enemy's middle before this frame and moved down onto it. */
export const isStomp = (previousBottom: number, heroine: Box, enemy: Box): boolean =>
  overlaps(heroine, enemy) &&
  heroine.bottom > previousBottom &&
  previousBottom <= (enemy.top + enemy.bottom) / 2;

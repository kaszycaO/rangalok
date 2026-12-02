export interface Circle {
  x: number;
  y: number;
  radius: number;
}

export interface Stain extends Circle {
  color: number;
}

export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Circles that reach into the view, at most the given number, nearest to its middle first. */
export function visibleCircles<T extends Circle>(circles: readonly T[], view: View, max: number): T[] {
  const middleX = view.x + view.width / 2;
  const middleY = view.y + view.height / 2;
  const seen = circles.filter(
    ({ x, y, radius }) =>
      x + radius > view.x && x - radius < view.x + view.width && y + radius > view.y && y - radius < view.y + view.height,
  );
  if (seen.length <= max) return seen;
  const distance = ({ x, y }: Circle): number => Math.hypot(x - middleX, y - middleY);
  return seen.sort((a, b) => distance(a) - distance(b)).slice(0, max);
}

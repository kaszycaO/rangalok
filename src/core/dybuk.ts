import type { Point } from '../level/types';
import type { Random } from './random';

/** Where a Dybuk comes out: somewhere within its radius around the block, not nearer the heroine than `keepAway` when it can help it. */
export function dybukStart(home: Point, radius: number, heroine: Point, keepAway: number, random: Random, tries = 16): Point {
  let best = home;
  let bestAway = Math.hypot(home.x - heroine.x, home.y - heroine.y);
  for (let index = 0; index < tries; index++) {
    const angle = random() * Math.PI * 2;
    // Spread evenly over the circle, not crowded at its middle.
    const distance = Math.sqrt(random()) * radius;
    const point = { x: home.x + Math.cos(angle) * distance, y: home.y + Math.sin(angle) * distance };
    const away = Math.hypot(point.x - heroine.x, point.y - heroine.y);
    if (away >= keepAway) return point;
    if (away > bestAway) {
      best = point;
      bestAway = away;
    }
  }
  return best;
}

/** One step of a Dybuk towards the heroine, by at most `distance`, never out of its circle: outside it, it waits at the edge. */
export function dybukStep(at: Point, target: Point, home: Point, radius: number, distance: number): Point {
  const dx = target.x - at.x;
  const dy = target.y - at.y;
  const length = Math.hypot(dx, dy);
  const moved = length <= distance ? target : { x: at.x + (dx / length) * distance, y: at.y + (dy / length) * distance };
  const fx = moved.x - home.x;
  const fy = moved.y - home.y;
  const far = Math.hypot(fx, fy);
  return far <= radius ? moved : { x: home.x + (fx / far) * radius, y: home.y + (fy / far) * radius };
}

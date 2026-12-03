import type { Surface } from './catalog.ts';

export interface Point {
  x: number;
  y: number;
}

/** A place on a surface, both 0–1. Walls: along and down, side walls from the front. Floor and ceiling: across and into the depth. */
export interface Spot {
  surface: Surface;
  u: number;
  v: number;
}

/** Size of the back wall against the front of the room. */
export const BACK_SCALE = 0.56;
const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** A box seen from the front, in one-point perspective. */
export class Projection {
  readonly width: number;
  readonly height: number;
  private readonly center: Point;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.center = { x: width / 2, y: height * 0.45 };
  }

  /** How big things are at a depth of 0 (front) to 1 (back wall). */
  scaleAt(depth: number): number {
    return 1 / (1 + (1 / BACK_SCALE - 1) * depth);
  }

  private depthAt(scale: number): number {
    return clamp((1 / scale - 1) / (1 / BACK_SCALE - 1));
  }

  /** `x` and `y` are measured at the front of the room. */
  project(x: number, y: number, depth: number): Point {
    const scale = this.scaleAt(depth);
    return { x: this.center.x + (x - this.center.x) * scale, y: this.center.y + (y - this.center.y) * scale };
  }

  depthOf({ surface, u, v }: Spot): number {
    if (surface === 'back') return 1;
    return surface === 'left' || surface === 'right' ? u : v;
  }

  toScreen(spot: Spot): Point {
    const { surface, u, v } = spot;
    const { width, height } = this;
    if (surface === 'back') return this.project(u * width, v * height, 1);
    if (surface === 'left') return this.project(0, v * height, u);
    if (surface === 'right') return this.project(width, v * height, u);
    return this.project(u * width, surface === 'floor' ? height : 0, v);
  }

  /** Where a point of the screen hits a surface; what lies outside is moved to its edge. */
  toSpot({ x, y }: Point, surface: Surface): Spot {
    const { center, width, height } = this;
    const scaleOn = (value: number, middle: number, edge: number): number =>
      Math.min(1, Math.max(BACK_SCALE, (value - middle) / (edge - middle)));
    if (surface === 'back') {
      return { surface, u: clamp((center.x + (x - center.x) / BACK_SCALE) / width), v: clamp((center.y + (y - center.y) / BACK_SCALE) / height) };
    }
    if (surface === 'left' || surface === 'right') {
      const scale = scaleOn(x, center.x, surface === 'left' ? 0 : width);
      return { surface, u: this.depthAt(scale), v: clamp((center.y + (y - center.y) / scale) / height) };
    }
    const scale = scaleOn(y, center.y, surface === 'floor' ? height : 0);
    return { surface, u: clamp((center.x + (x - center.x) / scale) / width), v: this.depthAt(scale) };
  }

  /** The surface seen at a point, of those allowed. */
  surfaceAt({ x, y }: Point, allowed: readonly Surface[]): Surface {
    const { center, width, height } = this;
    const scales: Record<Surface, number> = {
      back: BACK_SCALE,
      left: (x - center.x) / -center.x,
      right: (x - center.x) / (width - center.x),
      floor: (y - center.y) / (height - center.y),
      ceiling: (y - center.y) / -center.y,
    };
    return allowed.reduce((best, surface) => (scales[surface] > scales[best] ? surface : best));
  }
}

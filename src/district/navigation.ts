import { DOUBLE_JUMP, HEROINE, MATCH, MEALS, PLAYER_LIMITS, STOMP, TILE, WAVE_VAMPIRE_JUMP } from '../config/gameplay.ts';
import { CLASS_IDS, jumpSpeedOf, runSpeedOf, type ClassId } from '../sim/classes.ts';
import type { TileGrid } from '../sim/grid.ts';

/** Free tiles a body needs above the ground: players and walking vampires are at most 2 tiles tall. */
export const CLEARANCE = 2;

/** Odcinek: a run of ground to stand on. Feet are at `row * TILE`, on the tiles of that row from `first` to `last`. */
export interface Segment {
  index: number;
  row: number;
  first: number;
  last: number;
}

/** `jump` reaches a ledge as high or higher, `drop` goes down. */
export type EdgeKind = 'jump' | 'drop';

export interface Edge {
  from: number;
  to: number;
  kind: EdgeKind;
  /** Last column on `from` and first on `to`. */
  takeoff: number;
  landing: number;
  /** The free column the way goes up or down: a jump rises in it, a drop falls in it. */
  via: number;
}

/** How far a mover gets in one go between segments, in tiles. */
export interface Reach {
  /** Highest ledge above the ground it can land on. */
  rise: number;
  /** Columns between the takeoff and the landing, for a ledge `rise` tiles higher (negative: lower). */
  distance(rise: number): number;
}

/** A wave vampire, see WAVE_VAMPIRE_JUMP. */
export const VAMPIRE_REACH: Reach = { rise: WAVE_VAMPIRE_JUMP.rise, distance: () => WAVE_VAMPIRE_JUMP.distance };

/**
 * A player with every Ulepszenie that helps to climb (PLAYER_LIMITS) and a teammate to bounce off.
 * `meals`: with Rosół and Kurczak too, which only Fale have. Generous on purpose: it only decides where vampires must
 * be able to follow.
 */
export function playerReach(meals = false): Reach {
  const gravity = HEROINE.gravity;
  const heightOf = (speed: number): number => speed ** 2 / (2 * gravity);
  const jump = Math.sqrt(HEROINE.jumpSpeed ** 2 * (1 + (meals ? MEALS.effects.chicken : 0)) + 2 * gravity * PLAYER_LIMITS.springTiles * TILE);
  const airJumps = Array.from({ length: PLAYER_LIMITS.airJumps }, () => jump * DOUBLE_JUMP.speedFactor);
  const bounce = STOMP.highBounceSpeed;
  const inAir = airJumps.reduce((sum, speed) => sum + heightOf(speed), 0);
  // From the ground, or from a teammate's head, then every jump in the air.
  const height = Math.max(heightOf(jump), HEROINE.body.height + heightOf(bounce)) + inAir;
  // Up and down again for every push upwards.
  const airTime = (2 * (jump + bounce + airJumps.reduce((sum, speed) => sum + speed, 0))) / gravity;
  const speed = HEROINE.runSpeed * (PLAYER_LIMITS.runFactor + (meals ? MEALS.effects.broth : 0));
  const dash = (HEROINE.dash.speed * HEROINE.dash.time * PLAYER_LIMITS.dashFactor) / 1000;
  return {
    rise: Math.floor(height / TILE),
    distance: (rise) => {
      const fall = rise < 0 ? Math.sqrt((2 * -rise * TILE) / gravity) : 0;
      return Math.ceil((speed * (airTime + fall) + dash) / TILE);
    },
  };
}

/**
 * A player of this Klasa without any Ulepszenie or help: one jump at full speed, in the steps of the simulation,
 * which lose a few px of its height. She takes off from the edge at the latest, so no jump here is a matter of one frame.
 */
export function classReach(id: ClassId): Reach {
  const seconds = MATCH.stepMs / 1000;
  const run = runSpeedOf(id, {}) * seconds;
  /** Her way sideways before she is down on a ledge this many px higher; null when she does not get that high. */
  const way = (rise: number): number | null => {
    let velocity = -jumpSpeedOf(id, {});
    let height = 0;
    for (let steps = 1; ; steps++) {
      velocity = Math.min(velocity + HEROINE.gravity * seconds, HEROINE.maxFallSpeed);
      const before = height;
      height -= velocity * seconds;
      if (velocity > 0 && height <= rise) return before >= rise ? steps * run : null;
    }
  };
  let rise = 0;
  while (way((rise + 1) * TILE) !== null) rise++;
  return {
    rise,
    distance: (up) => {
      const sideways = way(up * TILE);
      return sideways === null ? 0 : Math.floor((sideways + HEROINE.body.width / 2) / TILE) + 1;
    },
  };
}

/**
 * Klasy that do not jump everywhere a vampire does. There must be none (§17.1): the validator lets vampires walk
 * everywhere in a Dzielnica and back, so whoever jumps as they do gets everywhere too, without Ulepszenia.
 */
export const classesLeftBehind = (): ClassId[] =>
  CLASS_IDS.filter((id) => {
    const reach = classReach(id);
    const rises = Array.from({ length: VAMPIRE_REACH.rise + 11 }, (_, index) => VAMPIRE_REACH.rise - index);
    return reach.rise < VAMPIRE_REACH.rise || rises.some((rise) => reach.distance(rise) < VAMPIRE_REACH.distance(rise));
  });

export class NavGraph {
  readonly segments: Segment[] = [];
  readonly edges: Edge[] = [];
  /** Edges leaving each segment. */
  readonly out: Edge[][] = [];
  /** Segment index by `column,row` of the ground tile. */
  private readonly byTile = new Map<string, number>();
  private incomingCache: Edge[][] | null = null;
  private rows = 0;
  private solidAt: (column: number, row: number) => boolean = () => false;

  constructor(grid: TileGrid, reach: Reach) {
    this.findSegments(grid);
    const free = new Clearance(grid);
    for (const from of this.segments) {
      const edges = this.segments.filter((to) => to !== from).flatMap((to) => connect(from, to, reach, free));
      this.out.push(edges);
      this.edges.push(...edges);
    }
  }

  /** The segment whose ground tile this is. */
  segmentAt(column: number, row: number): Segment | null {
    const index = this.byTile.get(`${column},${row}`);
    return index === undefined ? null : this.segments[index]!;
  }

  /** The segment under a point: what an object standing or hanging there belongs to. */
  segmentBelow(x: number, y: number): Segment | null {
    const column = Math.floor(x / TILE);
    for (let row = Math.ceil(y / TILE - 1e-6); row < this.rows; row++) {
      const segment = this.segmentAt(column, row);
      if (segment) return segment;
      if (this.solidAt(column, row)) return null;
    }
    return null;
  }

  /** Segments reachable from these along the edges, the starting ones included; `backwards` follows them the other way. */
  reachable(from: Iterable<number>, allowed: (index: number) => boolean = () => true, backwards = false): Set<number> {
    const seen = new Set<number>(from);
    const queue = [...seen];
    const incoming = backwards ? this.incoming() : null;
    while (queue.length > 0) {
      const index = queue.pop()!;
      for (const edge of incoming ? incoming[index]! : this.out[index]!) {
        const next = incoming ? edge.from : edge.to;
        if (!seen.has(next) && allowed(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    return seen;
  }

  /** Groups of segments joined by edges in either direction. */
  components(): number[][] {
    const neighbours = this.segments.map(() => [] as number[]);
    for (const { from, to } of this.edges) {
      neighbours[from]!.push(to);
      neighbours[to]!.push(from);
    }
    const seen = new Set<number>();
    const groups: number[][] = [];
    for (const { index } of this.segments) {
      if (seen.has(index)) continue;
      const group = [index];
      seen.add(index);
      for (let at = 0; at < group.length; at++) {
        for (const next of neighbours[group[at]!]!) {
          if (!seen.has(next)) {
            seen.add(next);
            group.push(next);
          }
        }
      }
      groups.push(group);
    }
    return groups;
  }

  /** Edges arriving at each segment. */
  incoming(): Edge[][] {
    if (!this.incomingCache) {
      this.incomingCache = this.segments.map(() => []);
      for (const edge of this.edges) this.incomingCache[edge.to]!.push(edge);
    }
    return this.incomingCache;
  }

  private findSegments(grid: TileGrid): void {
    this.rows = grid.rows;
    this.solidAt = (column, row) => grid.isSolid(column, row);
    const standable = (column: number, row: number): boolean => {
      if (!grid.isSolid(column, row)) return false;
      for (let above = 1; above <= CLEARANCE; above++) if (grid.isSolid(column, row - above)) return false;
      return true;
    };
    for (let row = 0; row < grid.rows; row++) {
      for (let column = 0; column < grid.columns; column++) {
        if (!standable(column, row)) continue;
        const first = column;
        while (column + 1 < grid.columns && standable(column + 1, row)) column++;
        const segment = { index: this.segments.length, row, first, last: column };
        this.segments.push(segment);
        for (let at = first; at <= column; at++) this.byTile.set(`${at},${row}`, segment.index);
      }
    }
  }
}

/** Answers "is this stretch free" in constant time, from counts of solid tiles. */
class Clearance {
  private readonly grid: TileGrid;
  /** Per row: solid tiles left of each column. */
  private readonly byRow: Int32Array[];
  /** Per column: solid tiles above each row. */
  private readonly byColumn: Int32Array[];

  constructor(grid: TileGrid) {
    this.grid = grid;
    this.byRow = Array.from({ length: grid.rows }, (_, row) => {
      const sums = new Int32Array(grid.columns + 1);
      for (let column = 0; column < grid.columns; column++) sums[column + 1] = sums[column]! + (grid.isSolid(column, row) ? 1 : 0);
      return sums;
    });
    this.byColumn = Array.from({ length: grid.columns }, (_, column) => {
      const sums = new Int32Array(grid.rows + 1);
      for (let row = 0; row < grid.rows; row++) sums[row + 1] = sums[row]! + (grid.isSolid(column, row) ? 1 : 0);
      return sums;
    });
  }

  /** Rows from `top` to `bottom` free in a column; rows outside the grid as the grid says. */
  column(column: number, top: number, bottom: number): boolean {
    if (column < 0 || column >= this.grid.columns) return false;
    if (top < 0 && this.grid.isSolid(column, -1)) return false;
    const from = Math.max(top, 0);
    const to = Math.min(bottom, this.grid.rows - 1);
    return from > to || this.byColumn[column]![to + 1]! - this.byColumn[column]![from]! === 0;
  }

  /** The room a body needs above the ground of `row`, free from column `a` to `b`. */
  band(row: number, a: number, b: number): boolean {
    const [from, to] = a < b ? [a, b] : [b, a];
    if (from < 0 || to >= this.grid.columns) return false;
    for (let at = row - CLEARANCE; at < row; at++) {
      if (at < 0) {
        if (this.grid.isSolid(from, at)) return false;
        continue;
      }
      if (this.byRow[at]![to + 1]! - this.byRow[at]![from]! > 0) return false;
    }
    return true;
  }
}

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/**
 * The ways from one segment to another, if there are any: along the room above `from` to some column,
 * up or down that column, then along the room above `to`. Arcs are not traced; this path needs about the same room.
 */
function connect(from: Segment, to: Segment, reach: Reach, free: Clearance): Edge[] {
  const rise = from.row - to.row;
  if (rise > reach.rise) return [];
  const distance = reach.distance(rise);
  const gap = Math.max(0, to.first - from.last, from.first - to.last);
  if (gap > distance) return [];
  const low = Math.min(from.first, to.first) - 1;
  const high = Math.max(from.last, to.last) + 1;
  const top = Math.min(from.row, to.row) - CLEARANCE;
  const bottom = Math.max(from.row, to.row) - 1;
  const tryColumn = (column: number): Edge | null => {
    if (column < low || column > high) return null;
    const takeoff = clamp(column, from.first, from.last);
    const landing = clamp(column, to.first, to.last);
    if (Math.abs(landing - takeoff) > distance) return null;
    if (!free.band(from.row, takeoff, column) || !free.column(column, top, bottom) || !free.band(to.row, column, landing)) return null;
    return { from: from.index, to: to.index, kind: rise >= 0 ? 'jump' : 'drop', takeoff, landing, via: column };
  };
  // Nearest columns first, so the edge takes the shortest way; one on each side, e.g. off both ends of a platform.
  const centre = Math.floor((Math.max(from.first, to.first) + Math.min(from.last, to.last)) / 2);
  let left: Edge | null = null;
  let right: Edge | null = null;
  for (let offset = 0; offset <= high - low && !(left && right); offset++) {
    left ??= tryColumn(centre - offset);
    right ??= offset > 0 || left === null ? tryColumn(centre + offset) : null;
  }
  if (left && right && left.takeoff === right.takeoff && left.landing === right.landing) return [left];
  return [left, right].filter((edge) => edge !== null);
}

import { TILE } from '../config/gameplay.ts';
import type { Edge, NavGraph, Segment } from '../district/navigation.ts';
import { bodyBox, type Body } from './body.ts';

/** Middle of a column, in px. */
export const columnX = (column: number): number => (column + 0.5) * TILE;

/** Length of the way along an edge: across and up or down. */
const edgeLength = (graph: NavGraph, { from, to, takeoff, landing }: Edge): number =>
  (Math.abs(landing - takeoff) + Math.abs(graph.segments[from]!.row - graph.segments[to]!.row)) * TILE;

/** The segment a body stands on, or the one under it while in the air; null over nothing to stand on. */
export function segmentOf(graph: NavGraph, body: Body): Segment | null {
  if (body.blocked.down) {
    const row = Math.round(body.y / TILE);
    const { left, right } = bodyBox(body);
    // The column under its middle first, then any other it stands on.
    const middle = Math.floor(body.x / TILE);
    for (const column of [middle, ...Array.from({ length: Math.ceil(right / TILE) - Math.floor(left / TILE) }, (_, at) => Math.floor(left / TILE) + at)]) {
      const segment = graph.segmentAt(column, row);
      if (segment) return segment;
    }
  }
  return graph.segmentBelow(body.x, body.y);
}

/** Smallest first. */
class Heap {
  private readonly items: [number, number][] = [];

  get size(): number {
    return this.items.length;
  }

  push(cost: number, value: number): void {
    const items = this.items;
    items.push([cost, value]);
    let at = items.length - 1;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (items[parent]![0] <= cost) break;
      [items[at], items[parent]] = [items[parent]!, items[at]!];
      at = parent;
    }
  }

  pop(): [number, number] {
    const items = this.items;
    const top = items[0]!;
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let at = 0;
      for (;;) {
        const left = at * 2 + 1;
        const right = left + 1;
        let least = at;
        if (left < items.length && items[left]![0] < items[least]![0]) least = left;
        if (right < items.length && items[right]![0] < items[least]![0]) least = right;
        if (least === at) break;
        [items[at], items[least]] = [items[least]!, items[at]!];
        at = least;
      }
    }
    return top;
  }
}

/** The way a walking vampire takes from where it stands. */
export interface Step {
  /** Length of the whole way, in px. */
  cost: number;
  /** The edge to take next; null on the goal's own segment. */
  edge: Edge | null;
}

/**
 * How far every edge of the graph is from one goal, e.g. a player: one search serves every vampire following them.
 * The cost of an edge counts from standing at its takeoff to the goal.
 */
export class PathField {
  readonly graph: NavGraph;
  readonly goal: number;
  readonly goalX: number;
  private readonly cost: Float64Array;
  private readonly index: Map<Edge, number>;

  constructor(graph: NavGraph, goal: Segment, goalX: number) {
    this.graph = graph;
    this.goal = goal.index;
    this.goalX = goalX;
    const { edges } = graph;
    const index = new Map(edges.map((edge, at) => [edge, at]));
    this.index = index;
    const incoming = graph.incoming();
    this.cost = new Float64Array(edges.length).fill(Infinity);
    const heap = new Heap();
    for (const edge of incoming[goal.index]!) {
      const at = index.get(edge)!;
      this.cost[at] = edgeLength(graph, edge) + Math.abs(columnX(edge.landing) - goalX);
      heap.push(this.cost[at]!, at);
    }
    while (heap.size > 0) {
      const [cost, at] = heap.pop();
      if (cost > this.cost[at]!) continue;
      const edge = edges[at]!;
      for (const before of incoming[edge.from]!) {
        const previous = index.get(before)!;
        const next = cost + edgeLength(graph, before) + Math.abs(columnX(before.landing) - columnX(edge.takeoff));
        if (next < this.cost[previous]!) {
          this.cost[previous] = next;
          heap.push(next, previous);
        }
      }
    }
  }

  /** The way from a point on a segment; null when the goal cannot be walked to from there. */
  from(segment: number, x: number): Step | null {
    if (segment === this.goal) return { cost: Math.abs(x - this.goalX), edge: null };
    let best: Step | null = null;
    for (const edge of this.graph.out[segment]!) {
      const cost = Math.abs(x - columnX(edge.takeoff)) + this.cost[this.index.get(edge)!]!;
      if (cost < (best?.cost ?? Infinity)) best = { cost, edge };
    }
    return best;
  }
}

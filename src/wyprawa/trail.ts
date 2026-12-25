/** Smuga: faint smoke of paints along the way to the Posąg. Worked out on the page alone, nothing of it is sent. */
import type Phaser from 'phaser';
import { TILE } from '../config/gameplay';
import type { Land } from '../land/types';
import type { Body } from '../sim/body';
import { waysOf, type Ways } from '../sim/expedition/state';
import { columnX, PathField, segmentOf } from '../sim/paths';

interface Point {
  x: number;
  y: number;
}

/** All in px, but `every`, in ms: how often the way is found again. */
const TRAIL = { every: 200, gap: 5, speed: 26, from: 22, shown: 21 * TILE, over: 9, alpha: 0.075 } as const;
const PAINTS = [0xff4f8b, 0xffc233, 0x4dd0c0, 0xa98bff] as const;

/** Corners cut off, twice. */
function smooth(points: readonly Point[]): Point[] {
  let line = [...points];
  for (let round = 0; round < 2 && line.length > 2; round++) {
    const cut = (a: Point, b: Point, part: number): Point => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });
    line = [line[0]!, ...line.slice(1).flatMap((to, at) => [cut(line[at]!, to, 0.25), cut(line[at]!, to, 0.75)]), line[line.length - 1]!];
  }
  return line;
}

/** The way on foot and by jumps from where she stands to the goal of the field; empty when there is none. */
export function wayTo(ways: Ways, field: PathField, body: Body): Point[] {
  const { graph } = ways;
  let segment = segmentOf(graph, body);
  let { x } = body;
  if (!segment) return [];
  const floor = (row: number): number => row * TILE - TRAIL.over;
  const points: Point[] = [{ x, y: floor(segment.row) }];
  for (let steps = 0; steps < graph.segments.length; steps++) {
    const step = field.from(segment.index, x);
    if (!step) return [];
    if (!step.edge) {
      points.push({ x: field.goalX, y: floor(segment.row) });
      return points;
    }
    const { takeoff, via, landing, to } = step.edge;
    const next = graph.segments[to]!;
    // Up or down in the free column, then onto the ledge.
    points.push({ x: columnX(takeoff), y: floor(segment.row) }, { x: columnX(via), y: floor(Math.min(segment.row, next.row)) }, { x: columnX(landing), y: floor(next.row) });
    segment = next;
    x = columnX(landing);
  }
  return [];
}

export class Trail {
  private readonly ways: Ways;
  private readonly field: PathField | null;
  private readonly graphics: Phaser.GameObjects.Graphics;
  private line: Point[] = [];
  private wait = 0;

  constructor(land: Land, goal: Point, graphics: Phaser.GameObjects.Graphics) {
    this.ways = waysOf(land);
    const target = this.ways.graph.segmentBelow(goal.x, goal.y - 1);
    this.field = target ? new PathField(this.ways.graph, target, goal.x) : null;
    this.graphics = graphics;
  }

  hide(): void {
    this.graphics.clear();
  }

  draw(body: Body, now: number, delta: number): void {
    this.graphics.clear();
    if (!this.field) return;
    this.wait -= delta;
    // In the air the last way holds.
    if (this.wait <= 0 && body.blocked.down) {
      this.wait = TRAIL.every;
      this.line = smooth(wayTo(this.ways, this.field, body));
    }
    const lengths = this.line.slice(1).map((to, at) => Math.hypot(to.x - this.line[at]!.x, to.y - this.line[at]!.y));
    const whole = lengths.reduce((sum, length) => sum + length, 0);
    // Counted from the Posąg, so the puffs do not jump as she walks; they drift towards it.
    const flow = ((now / 1000) * TRAIL.speed) / TRAIL.gap;
    let passed = 0;
    let at = 0;
    for (let puff = Math.floor((whole - TRAIL.from) / TRAIL.gap + flow); puff >= flow; puff--) {
      const far = whole - (puff - flow) * TRAIL.gap;
      if (far > TRAIL.shown) break;
      while (at < lengths.length - 1 && passed + lengths[at]! < far) passed += lengths[at++]!;
      const [a, b] = [this.line[at]!, this.line[at + 1]!];
      const part = Math.min(1, (far - passed) / Math.max(1, lengths[at]!));
      const sway = Math.sin(puff * 0.45 + now / 900) * 3 + Math.sin(puff * 1.9) * 2.5;
      const fade = Math.min(1, (far - TRAIL.from) / 30) * (1 - far / TRAIL.shown);
      // Many faint puffs over one another: a streak without edges.
      this.graphics.fillStyle(PAINTS[Math.floor(puff / 12) % PAINTS.length]!, TRAIL.alpha * fade);
      for (const size of [10, 6.5, 3.5]) this.graphics.fillCircle(a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part + sway, size + 1.5 * Math.sin(puff * 2.3));
    }
  }
}

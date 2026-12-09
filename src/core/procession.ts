// Pochód: the rules of a procession level, without Phaser. Run by tests under Node too: imports of values name their files.
import { TILE } from '../config/gameplay.ts';
import { isSolid } from '../level/terrain.ts';
import type { Area, ProcessionSettings, StopObject, WaveObject } from '../level/types.ts';

/** How the procession walks, in pixels and milliseconds. */
export const PROCESSION = {
  speed: 30,
  /** A member who has stood up again hurries back to its place this many times faster. */
  catchUp: 1.8,
  /** A bite of a member takes this long; a hit on the vampire stops it. */
  biteTime: 1500,
  /** Pędzle for each member, not drained, at the finish. */
  brushesPerMember: 2,
  /** Interaction this near the head of the procession ends Zapas czasu. */
  callRange: 2 * TILE,
  /** A hook is reached from this far. */
  hookRange: TILE,
  /** A wreath on a hook stops the waves this near it, for good. */
  blockRange: 2 * TILE,
} as const;

export type ProcessionPhase = 'waiting' | 'prep' | 'march' | 'done';

export interface Stop {
  id: string;
  x: number;
  y: number;
  /** Zapas czasu in milliseconds; 0 when she walks with them. */
  time: number;
}

/** What one step brought. */
export interface ProcessionEvents {
  /** The procession has reached this stop: it is the checkpoint now. */
  arrived?: string;
  /** Zapas czasu is over (or she called them): the march goes on. */
  departed?: boolean;
  /** The bell: Zapas czasu ran out by itself. */
  bell?: boolean;
  /** The head has reached the last stop, where the procession ends. */
  done?: boolean;
  /** Waves whose next vampire comes out now. */
  spawns: WaveObject[];
}

interface Running {
  wave: WaveObject;
  /** Until the next one, in milliseconds. */
  next: number;
  left: number;
}

/** Stops from left to right, with the level's values where a stop has none. Zapas czasu counts only when she went ahead. */
export function stopsOf(objects: readonly { type: string }[], settings: ProcessionSettings): Stop[] {
  return (objects.filter((object) => object.type === 'stop') as StopObject[])
    .sort((a, b) => a.x - b.x)
    .map(({ id, x, y, time }) => ({ id, x, y, time: (time ?? settings.time) * 1000 }));
}

/** Special services wear masks: a wreath does not stop them. */
export const blockable = (wave: WaveObject): boolean => wave.enemy !== 'specialVampire';

/** The waves a wreath on this hook stops. */
export function wavesAtHook(hook: { x: number }, waves: readonly WaveObject[]): WaveObject[] {
  return waves.filter((wave) => blockable(wave) && Math.abs(wave.x - hook.x) <= PROCESSION.blockRange);
}

/** The stop whose departure starts a wave: its own, or the nearest on its left (the first when none is). */
export function stopOfWave(wave: WaveObject, stops: readonly Stop[]): number {
  if (wave.stopId !== undefined) {
    const index = stops.findIndex(({ id }) => id === wave.stopId);
    if (index >= 0) return index;
  }
  let found = 0;
  stops.forEach(({ x }, index) => {
    if (x <= wave.x) found = index;
  });
  return found;
}

/**
 * Where the head of the procession is and what it is doing: it waits for the choice, stands at a stop during Zapas czasu,
 * and marches to the next stop; the last stop is where it ends. Members follow the head at their own distance.
 */
export class ProcessionClock {
  readonly stops: readonly Stop[];
  /** Index of the stop it stands at or has left last. */
  stop: number;
  phase: ProcessionPhase = 'waiting';
  head: number;
  /** Zapas czasu left, in milliseconds. */
  timeLeft = 0;
  /** Wreaths she still carries: one stock for the whole way. */
  wreaths: number;
  /** Milliseconds since the procession entered the level. */
  now = 0;
  private ahead = false;
  private readonly waves: readonly WaveObject[];
  private running: Running[] = [];
  /** Waves a wreath has stopped for good. */
  private readonly blocked = new Set<string>();
  /** Waves all of whose vampires have come out, or whose segment is behind. */
  private readonly ended = new Set<string>();

  constructor(stops: readonly Stop[], waves: readonly WaveObject[], fromStopId: string | null, wreaths: number) {
    this.stops = stops;
    this.waves = waves;
    this.wreaths = wreaths;
    const from = stops.findIndex(({ id }) => id === fromStopId);
    this.stop = Math.max(0, from);
    this.head = stops[this.stop]?.x ?? 0;
    for (const wave of waves) if (stopOfWave(wave, stops) < this.stop) this.ended.add(wave.id);
  }

  /** A wreath could still stop this wave: some of its vampires have yet to come out. */
  open(wave: WaveObject): boolean {
    return blockable(wave) && !this.blocked.has(wave.id) && !this.ended.has(wave.id);
  }

  /** A wreath hung: these waves send out no more vampires. */
  block(waves: readonly WaveObject[]): void {
    this.wreaths = Math.max(0, this.wreaths - 1);
    for (const wave of waves) if (blockable(wave)) this.blocked.add(wave.id);
    this.running = this.running.filter(({ wave }) => !this.blocked.has(wave.id));
  }

  /** The choice is known: she went ahead, or they walk together. */
  begin(ahead: boolean): void {
    if (this.phase !== 'waiting') return;
    this.ahead = ahead;
    // Back at the last stop: it has arrived already.
    if (this.stop >= this.stops.length - 1) this.phase = 'done';
    else this.arriveAt(this.stop);
  }

  /** She calls them before Zapas czasu runs out. */
  call(): boolean {
    if (this.phase !== 'prep') return false;
    this.depart();
    return true;
  }

  get target(): number {
    return this.stops[this.stop + 1]?.x ?? this.head;
  }

  /** Moves the head on; returns what happened. */
  step(deltaMs: number): ProcessionEvents {
    const events: ProcessionEvents = { spawns: [] };
    if (this.phase === 'waiting' || this.phase === 'done') return events;
    this.now += deltaMs;
    if (this.phase === 'prep') {
      this.timeLeft = Math.max(0, this.timeLeft - deltaMs);
      if (this.timeLeft === 0) {
        this.depart();
        events.departed = true;
        events.bell = true;
      }
    } else {
      this.head = Math.min(this.target, this.head + (PROCESSION.speed * deltaMs) / 1000);
      if (this.head >= this.target) {
        events.arrived = this.stops[this.stop + 1]!.id;
        if (this.stop + 2 >= this.stops.length) {
          this.stop++;
          this.phase = 'done';
          events.done = true;
        } else {
          this.arriveAt(this.stop + 1);
          if (this.phase === 'march') events.departed = true;
        }
      }
    }
    for (const run of this.running) {
      run.next -= deltaMs;
      while (run.next <= 0 && run.left > 0) {
        events.spawns.push(run.wave);
        run.left--;
        run.next += Math.max(run.wave.every * 1000, 1);
      }
      if (run.left === 0) this.ended.add(run.wave.id);
    }
    this.running = this.running.filter(({ left }) => left > 0);
    return events;
  }

  private arriveAt(index: number): void {
    this.stop = index;
    const stop = this.stops[index];
    this.head = stop?.x ?? this.head;
    if (this.ahead && stop && stop.time > 0) {
      this.phase = 'prep';
      this.timeLeft = stop.time;
    } else this.depart();
  }

  private depart(): void {
    this.phase = 'march';
    this.timeLeft = 0;
    for (const wave of this.waves) {
      if (stopOfWave(wave, this.stops) !== this.stop || this.blocked.has(wave.id)) continue;
      if (wave.count > 0) this.running.push({ wave, next: wave.delay * 1000, left: wave.count });
      else this.ended.add(wave.id);
    }
  }
}

/**
 * The ground the procession walks on: for each column the top of the floor, found from the first stop both ways.
 * It climbs steps up to two tiles; over a hole it jumps in an arc to the other side.
 */
export function routeGround(area: Area, from: { x: number; y: number }): (x: number) => number {
  const columns = area.terrain[0]?.length ?? 0;
  const rows = area.terrain.length;
  const surface: (number | null)[] = new Array<number | null>(columns).fill(null);
  const start = Math.min(columns - 1, Math.max(0, Math.floor(from.x / TILE)));
  const startRow = Math.round(from.y / TILE);
  const find = (column: number, near: number): number | null => {
    for (let row = Math.max(0, near - 2); row < rows; row++) if (isSolid(area, column, row)) return row;
    return null;
  };
  surface[start] = find(start, startRow) ?? startRow;
  for (const direction of [1, -1]) {
    let last = surface[start]!;
    for (let column = start + direction; column >= 0 && column < columns; column += direction) {
      const row = find(column, last);
      surface[column] = row;
      if (row !== null) last = row;
    }
  }
  const floorAt = (column: number): number | null => {
    const row = surface[column];
    return row === null || row === undefined ? null : row * TILE;
  };
  return (x: number): number => {
    const column = Math.min(columns - 1, Math.max(0, Math.floor(x / TILE)));
    const here = floorAt(column);
    if (here !== null) return here;
    let left = column;
    while (left > 0 && floorAt(left) === null) left--;
    let right = column;
    while (right < columns - 1 && floorAt(right) === null) right++;
    const fromY = floorAt(left) ?? startRow * TILE;
    const toY = floorAt(right) ?? fromY;
    const span = (right - left - 1) * TILE;
    const t = span <= 0 ? 0 : (x - (left + 1) * TILE) / span;
    return fromY + (toY - fromY) * t - Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * (TILE + span / 4);
  };
}

/** The procession falls apart when half of those a vampire can bite are drained at once. */
export const fallsApart = (drained: number, biteable: number): boolean => biteable > 0 && drained >= Math.ceil(biteable / 2);

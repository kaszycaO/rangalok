/** Attacks a boss of a Fala and a Strażnik Krainy share: what they throw, how it goes on, and their leap. */
import { BOSS_ATTACKS, TILE } from '../config/gameplay.ts';
import { boxAt, type Box } from '../core/box.ts';
import type { Body } from './body.ts';
import type { TileGrid } from './grid.ts';
import type { WaveVampire } from './vampire.ts';

export type ThreatKind = 'folder' | 'brush' | 'coin' | 'yarn' | 'wave' | 'stamp';

/** Something thrown by a vampire; its middle at x, y. */
export interface Threat<Source = string> {
  id: number;
  kind: ThreatKind;
  /** The vampire it goes with. */
  owner: number;
  source: Source;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  gravity: number;
  width: number;
  height: number;
  left: number;
  /** A stamp: until it falls on its mark. */
  wait: number;
}

/** One as it leaves its vampire: whose it is, its match adds. */
export type Thrown = Omit<Threat, 'id' | 'owner' | 'source'>;

export interface ThreatView {
  id: number;
  kind: ThreatKind;
  x: number;
  y: number;
  width: number;
  height: number;
  /** A stamp that has not fallen yet: only its mark. */
  waiting: boolean;
}

type Point = { x: number; y: number };

/** These go on after they have hit somebody. */
export const LASTING: ReadonlySet<ThreatKind> = new Set<ThreatKind>(['wave', 'stamp', 'yarn']);
/** What a breath sweeps away. */
export const SWEPT: ReadonlySet<ThreatKind> = new Set<ThreatKind>(['folder', 'brush', 'coin']);

export const threatBox = ({ x, y, width, height }: Pick<Threat, 'x' | 'y' | 'width' | 'height'>): Box => boxAt(x, y + height / 2, width, height);

const thrown = (kind: ThreatKind, from: Point, velocity: Point, more: Partial<Thrown> = {}): Thrown => ({
  kind,
  x: from.x,
  y: from.y,
  velocityX: velocity.x,
  velocityY: velocity.y,
  gravity: BOSS_ATTACKS.gravity,
  width: 10,
  height: 10,
  left: 5000,
  wait: 0,
  ...more,
});

/** Over an arc that ends where a player is; `spread` moves the end aside. */
export function arcTo(kind: ThreatKind, from: Point, to: Point, spread = 0): Thrown {
  const { throwTime: time, gravity } = BOSS_ATTACKS;
  return thrown(kind, from, { x: (to.x + spread - from.x) / time, y: (to.y - 13 - from.y) / time - (gravity * time) / 2 });
}

/** A mark on the ground under a player; the stamp falls there after a while. */
export function stampOn(body: Body): Thrown {
  const { wait, width, height } = BOSS_ATTACKS.stamp;
  // Where she will be if she runs on: standing still is no way out either.
  return thrown('stamp', { x: body.x + body.velocityX * 0.25, y: body.y - height / 2 }, { x: 0, y: 0 }, { gravity: 0, width, height, wait, left: wait + 160 });
}

/** Two, away from its feet along the ground. */
export function shockwavesFrom({ x, y }: Point): Thrown[] {
  const { speed, life, width, height } = BOSS_ATTACKS.wave;
  return [-1, 1].map((side) => thrown('wave', { x: x + side * 12, y: y - height / 2 }, { x: side * speed, y: 0 }, { gravity: 0, width, height, left: life }));
}

export function coinsFrom({ x, y }: Point): Thrown[] {
  const { count, spread, up } = BOSS_ATTACKS.coins;
  return Array.from({ length: count }, (_, at) => {
    const side = (at / (count - 1)) * 2 - 1;
    return thrown('coin', { x, y: y - 24 }, { x: side * spread, y: -up * (1 - 0.35 * Math.abs(side)) });
  });
}

/** `luck` from 0 to 1: how fast this ball goes. */
export function yarnFrom({ x, y }: Point, facing: number, luck: number): Thrown {
  const { speed, life, size } = BOSS_ATTACKS.yarn;
  return thrown('yarn', { x: x + facing * 14, y: y - size }, { x: facing * speed * (0.85 + 0.3 * luck), y: -60 }, { width: size, height: size, left: life });
}

/** Off the ground towards a player, down where she was. */
export function leapAt({ body, facing }: WaveVampire, to: Point | null, { time, most }: { time: number; most: number }): void {
  const dx = to ? to.x - body.x : facing * TILE * 4;
  const dy = to ? Math.max(-7 * TILE, Math.min(8 * TILE, to.y - body.y)) : 0;
  body.velocityX = Math.max(-most, Math.min(most, dx / time));
  body.velocityY = dy / time - (body.gravity * time) / 2;
}

/** How fast the sack of the Poborca pulls a player standing here, in px/s; 0 out of its reach. */
export function pullOf(from: Point, { x, y }: Point): number {
  const { reach, pull } = BOSS_ATTACKS.sack;
  return Math.hypot(x - from.x, y - from.y) > reach || Math.abs(x - from.x) < 4 ? 0 : Math.sign(from.x - x) * pull;
}

/** Of her Pędzle, how many go into the sack in place of a heart. */
export const stolenOf = (brushes: number): number => Math.min(brushes, Math.max(BOSS_ATTACKS.sack.least, Math.round(brushes * BOSS_ATTACKS.sack.part)));

/**
 * One step of all of them: those still there. Balls of yarn roll and turn at walls, a shockwave runs along its ground, a
 * stamp waits over its mark; the rest flies.
 */
export function moveThreats<T extends Threat<unknown>>(threats: readonly T[], grid: TileGrid, stepMs: number, onStamp: (threat: T) => void): T[] {
  const seconds = stepMs / 1000;
  const solid = (x: number, y: number): boolean => grid.isSolid(Math.floor(x / TILE), Math.floor(y / TILE));
  return threats.filter((threat) => {
    threat.left -= stepMs;
    if (threat.left <= 0) return false;
    if (threat.kind === 'stamp') {
      const before = threat.wait;
      threat.wait = Math.max(0, threat.wait - stepMs);
      if (before > 0 && threat.wait === 0) onStamp(threat);
      return true;
    }
    threat.velocityY += threat.gravity * seconds;
    const x = threat.x + threat.velocityX * seconds;
    const y = threat.y + threat.velocityY * seconds;
    const half = threat.height / 2;
    if (threat.kind === 'wave') {
      threat.x = x;
      return !solid(x, y) && solid(x, y + half + 4);
    }
    if (threat.kind === 'yarn') {
      if (solid(x + (Math.sign(threat.velocityX) * threat.width) / 2, threat.y)) threat.velocityX *= -1;
      else threat.x = x;
      if (solid(threat.x, y + half)) {
        threat.y = Math.floor((y + half) / TILE) * TILE - half;
        threat.velocityY = 0;
      } else threat.y = y;
      return threat.y < grid.height + TILE;
    }
    threat.x = x;
    threat.y = y;
    return !solid(x, y + half) && y < grid.height + TILE;
  });
}

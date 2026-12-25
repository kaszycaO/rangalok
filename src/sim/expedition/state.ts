/** The state of a Wyprawa and the small rules everything in it shares (docs/Wyprawa-multiplayer.md). */
import { DIFFICULTY, EXPEDITION, FOES, THRESHOLDS } from '../../config/expedition.ts';
import { TILE } from '../../config/gameplay.ts';
import { NavGraph, VAMPIRE_REACH, type Segment } from '../../district/navigation.ts';
import type { Land } from '../../land/types.ts';
import { landGrid } from '../../land/validate.ts';
import type { ClassId } from '../classes.ts';
import type { TileGrid } from '../grid.ts';
import type { PathField } from '../paths.ts';
import type { Arms, Character, WeaponId } from '../player.ts';
import type { Dice } from '../random.ts';
import type { Signal } from '../signals.ts';
import type { Box } from '../../core/box.ts';
import type { WaveVampireType } from '../vampire.ts';
import type { Foe, FoeType, RunElite } from './foes.ts';

export type RunPhase = 'countdown' | 'play' | 'over';

/** Numbers that follow from her Klasa, Znaleziska and Klątwy; see refresh(). */
export interface Powers {
  /** Of every Broń, and of the garlic ones and the others on top of it. */
  damage: number;
  garlic: number;
  plain: number;
  stomp: number;
  reach: number;
  reviveRate: number;
  regen: number;
  pay: number;
}

/** A player of a Wyprawa. */
export interface Traveller extends Character {
  arms: Arms;
  nick: string;
  classId: ClassId;
  powers: Powers;
  hearts: number;
  maxHearts: number;
  invulnerableLeft: number;
  /** Half her ping, in steps: the breath hits vampires where she saw them. */
  lag: number;
  /** Until the next heart comes back; starts again with every hit. */
  regenLeft: number;
  downedLeft: number;
  revive: number;
  reviving: number | null;
  reviveBlocked: boolean;
  brushes: number;
  earned: number;
  kills: number;
  downs: number;
  revives: number;
  onions: number;
  /** Down with a Cebula: she stands up by herself after this. */
  onionLeft: number;
  /** Disconnected: the time she has left to come back. */
  awayLeft: number;
  /** Krainy completed when she left for good; null while she plays. */
  left: number | null;
  /** Feet at the bottom of the previous step, for stomps. */
  previousBottom: number;
  /** Where a fall into a Dziura puts her back. */
  safeX: number;
  safeY: number;
  /** Vampires do not see her. */
  hidden: boolean;
  /** Frames of her last Pingi and emotki. */
  signals: number[];
}

export type RunHitSource = Exclude<WaveVampireType, 'boss'> | 'folder' | 'fall';

export type RunEvent =
  | { type: 'phase'; phase: RunPhase }
  /** Everyone is in another Kraina now. */
  | { type: 'land'; id: string }
  | { type: 'threshold'; index: number }
  | { type: 'spawned'; id: number; foe: WaveVampireType }
  | { type: 'defeated'; id: number; by: number | null; brushes: number }
  | { type: 'armour'; id: number }
  | { type: 'hurt'; player: number; by: RunHitSource }
  | { type: 'fell'; player: number }
  | { type: 'healed'; player: number }
  | { type: 'thrown'; id: number }
  | { type: 'crumbled'; ids: number[] }
  | { type: 'downed' | 'out' | 'up' | 'onion' | 'away' | 'back' | 'gone' | 'boost' | 'stomp' | 'dash'; player: number }
  | { type: 'revived'; player: number; by: number[] }
  | { type: 'jump'; player: number; air: boolean }
  | { type: 'used'; player: number; weapon: WeaponId }
  | ({ type: 'signal'; player: number; x: number; y: number } & Signal)
  | { type: 'over'; won: boolean };

export type RunCommand =
  | { player: number; type: 'away' | 'back' | 'quit' }
  | ({ player: number; type: 'signal' } & Signal);

/** Something thrown by a vampire. */
export interface Threat {
  id: number;
  kind: 'folder';
  /** The vampire it goes with. */
  owner: number;
  source: RunHitSource;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  gravity: number;
  width: number;
  height: number;
  left: number;
}

/** Ground to stand on, for vampires to come out at and Wampiry to land on. */
export interface GroundPoint {
  x: number;
  y: number;
}

/** What follows from a Kraina alone: worked out once, shared by every run in it. */
export interface Ways {
  grid: TileGrid;
  graph: NavGraph;
  /** Where vampires come out: walked to from the start and back. */
  ground: GroundPoint[];
  landings: GroundPoint[];
}

export interface Director {
  points: number;
  /** What he saves for, and how long he has. */
  goal: { types: FoeType[]; elites: RunElite[]; price: number } | null;
  patience: number;
  thinkLeft: number;
  gapLeft: number;
}

/** A whole Wyprawa. Everything in it follows from the seed and the inputs. */
export interface Run {
  /** Every Kraina it may go to. */
  lands: readonly Land[];
  land: Land;
  ways: Ways;
  dice: Dice;
  frame: number;
  phase: RunPhase;
  phaseLeft: number;
  /** Time that counts: it stands still at the Nocny targ. */
  time: number;
  /** Krainy completed. */
  completed: number;
  threshold: number;
  players: Traveller[];
  foes: Foe[];
  threats: Threat[];
  director: Director;
  nextId: number;
  fields: (PathField | null)[];
  fieldsLeft: number;
  /** Where the vampires were in the last steps, newest last. */
  history: { id: number; box: Box }[][];
  /** Beaten vampires of the whole team. */
  beaten: number;
  events: RunEvent[];
}

const known = new WeakMap<Land, Ways>();

/** Middle of a tile column, on the ground of a segment. */
const pointOn = (segment: Segment, column: number): GroundPoint => ({ x: (column + 0.5) * TILE, y: segment.row * TILE });

export function waysOf(land: Land): Ways {
  const cached = known.get(land);
  if (cached) return cached;
  const grid = landGrid(land);
  const graph = new NavGraph(grid, VAMPIRE_REACH);
  const start = land.objects.find(({ type }) => type === 'start')!;
  const home = graph.segmentBelow(start.x, start.y - 1)!.index;
  const back = graph.reachable([home], undefined, true);
  const ground: GroundPoint[] = [];
  const landings: GroundPoint[] = [];
  for (const index of graph.reachable([home])) {
    const segment = graph.segments[index]!;
    if (!back.has(index)) continue;
    // Not on the very edge, where it would hang over a Dziura.
    for (let column = segment.first + 1; column < segment.last; column += 2) ground.push(pointOn(segment, column));
    for (let column = segment.first + 2; column < segment.last - 1; column += 12) landings.push(pointOn(segment, column));
  }
  const ways = { grid, graph, ground, landings };
  known.set(land, ways);
  return ways;
}

/** On her feet and here: the disconnected count for nothing. */
export const isStanding = (player: Traveller): boolean => player.state === 'standing' && player.awayLeft === 0;
export const team = (run: Run): number => Math.max(1, run.players.filter(({ left }) => left === null).length);
export const lapOf = (run: Pick<Run, 'completed'>): number => Math.floor(run.completed / EXPEDITION.stages);

export function difficultyOf(run: Pick<Run, 'time' | 'completed' | 'players'>): number {
  const { perMinute, perPlayer, perLand } = DIFFICULTY;
  const players = Math.max(1, run.players.filter(({ left }) => left === null).length);
  return (1 + perMinute * (1 + perPlayer * (players - 1)) * (run.time / 60_000)) * perLand ** run.completed;
}

/** The Próg trudności as an index into THRESHOLDS. */
export const thresholdAt = (difficulty: number): number => THRESHOLDS.filter(({ from }) => difficulty >= from).length - 1;

/** How many times the life at the start a vampire has now. */
export const lifeFactor = (difficulty: number): number => 1 + DIFFICULTY.life * (difficulty - 1);
export const speedFactor = (difficulty: number): number => Math.min(DIFFICULTY.mostSpeed, 1 + DIFFICULTY.speed * (difficulty - 1));
/** A price in Pędzle, now. */
export const priceNow = (base: number, difficulty: number): number => Math.round(base * difficulty ** DIFFICULTY.price);

export const lifeOf = (type: FoeType, difficulty: number): number => FOES[type].life * lifeFactor(difficulty);

export function pay(player: Traveller, brushes: number): void {
  player.brushes += brushes;
  player.earned += brushes;
}

export function heal(run: Run, index: number, hearts: number): void {
  const player = run.players[index]!;
  if (player.hearts >= player.maxHearts) return;
  player.hearts = Math.min(player.maxHearts, player.hearts + hearts);
  run.events.push({ type: 'healed', player: index });
}

/** The standing player nearest to a point; null when nobody stands. */
export function nearestPlayer(run: Run, x: number, y: number, seen = false): { index: number; distance: number } | null {
  let best: { index: number; distance: number } | null = null;
  run.players.forEach((player, index) => {
    if (!isStanding(player) || (seen && player.hidden)) return;
    const distance = Math.hypot(player.mover.body.x - x, player.mover.body.y - y);
    if (!best || distance < best.distance) best = { index, distance };
  });
  return best;
}

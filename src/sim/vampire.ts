import { CLERK_VAMPIRE, ELITE, GUARD_VAMPIRE, HEDGE_VAMPIRE, HEROINE, LIGHT_VAMPIRE, TILE, VAMPIRE, WAVES, WAVE_TRAITS, WAVE_VAMPIRES } from '../config/gameplay.ts';
import type { BossBrain } from '../core/bossBrain.ts';
import type { Box } from '../core/box.ts';
import type { AirField } from './air.ts';
import type { Edge, NavGraph } from '../district/navigation.ts';
import type { EntryEnemy } from '../district/types.ts';
import { OBJECTS } from '../level/objects.ts';
import { createBody, stepBody, type Body } from './body.ts';
import type { TileGrid } from './grid.ts';
import { rollBetween, type Dice } from './random.ts';
import { columnX, segmentOf, type PathField } from './paths.ts';
import type { WaveBoss } from './waves.ts';

export type WaveVampireType = EntryEnemy | 'mother' | 'boss';

/** Elitarny modifier of §5.7: Pancerny, Szybki, Inteligentny. Uparty comes only in the Wyprawa. */
export type Elite = 'armoured' | 'fast' | 'smart' | 'stubborn';
export const ELITES = ['armoured', 'fast', 'smart'] as const satisfies readonly Elite[];

/** A vampire of a Fala. Plain data, like the rest of the match. */
export interface WaveVampire {
  id: number;
  type: WaveVampireType;
  boss: WaveBoss | null;
  body: Body;
  facing: -1 | 1;
  speed: number;
  hits: number;
  armour: number;
  /** Coming out of its Punkt wejścia: still and harmless. */
  emergeLeft: number;
  /** Running from the breath, away from `fleeFrom`. */
  fleeLeft: number;
  fleeFrom: number;
  /** Its armour just fell: nothing hurts it. */
  shakenLeft: number;
  /** It has just bitten: it stands still. */
  restLeft: number;
  /** Index of the player it follows. */
  target: number | null;
  targetCost: number;
  thinkLeft: number;
  /** The edge it is taking, kept through the air. */
  edge: Edge | null;
  /** How it is going up a jump edge, see stepLeap. */
  leap: 'arc' | 'across' | 'up' | 'over' | null;
  leapLeft: number;
  /** Gathering itself for a jump: still, and where it will land is shown, so the jump can be read. */
  gather: Gather | null;
  /** A boss up as a bat: the ground of its dive, see dive.ts. */
  mark: { x: number; y: number } | null;
  /** Where it last got somewhere, for telling a stuck one. */
  anchorX: number;
  anchorY: number;
  stuckLeft: number;
  /** Wampir: flying as a harmless bat to a Punkt lądowania. */
  flight: Flight | null;
  /** Until its own trick may come again: a flight, a throw, a leap. */
  trickLeft: number;
  /** The gesture before a throw, the bubbles before a leap: it stands still. */
  warningLeft: number;
  /** Urzędnik: a folder to throw at this point, taken by the match. */
  throwAt: { x: number; y: number } | null;
  /** Niewidek: shown by the breath for a while. */
  shownLeft: number;
  /** Oświetleniowiec: time of its sweep. */
  lightTime: number;
  /** A Wampirek of a Wampirza Mama or of a boss: it does not count for the Fala and goes with her (§5.4). */
  parent: number | null;
  /** Wampirza Mama: until her next Wampirek. */
  spawnLeft: number;
  elite: Elite | null;
  /** As many times as large as its body, which walks: where it is hit and bites, see vampireBox. */
  size: number;
  /** Poborca Barw: Pędzle of each player in his sack. */
  stolen: number[];
  /** A boss: until the next of a move that goes on, e.g. another ball of yarn. */
  beatLeft: number;
  /** Inteligentny: jumping aside, which way, then out of breath, and how long it has waited out of reach of a breath. */
  dodgeLeft: number;
  dodgeSide: -1 | 1;
  tiredLeft: number;
  waited: number;
  /** A boss: its pattern of attacks (§6). */
  brain: BossBrain | null;
}

export interface Gather {
  edge: Edge;
  left: number;
  /** Its feet when it lands. */
  x: number;
  y: number;
}

export interface Flight {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  time: number;
  length: number;
}

/** What vampires follow in a step. */
export interface Chase {
  graph: NavGraph;
  grid: TileGrid;
  /** Feet of each player a vampire may follow; null for the fallen, the gone and the absent. */
  targets: ({ x: number; y: number } | null)[];
  /** The way to each of them, in step with `targets`. */
  fields: (PathField | null)[];
  /** The way through the air to each of them, for the Nietoperki; without it they fly straight at them. */
  air?: readonly (AirField | null)[];
  /** Punkty lądowania in open Strefy. */
  landings: readonly { x: number; y: number }[];
  dice: Dice;
  /** How much nearer each player seems: Wampirzy magnes (§7.8). 1 when missing. */
  pull?: readonly number[];
  /** What an Inteligentny sees of each player; null for those in no `targets`. */
  guards?: readonly (Guard | null)[];
}

export interface Guard {
  /** How far her breath would get now, in px; 0 while it recharges. */
  reach: number;
  /** On her way down through the air. */
  falling: boolean;
}

export const isFlier = (type: WaveVampireType): boolean => type === 'batling';

const sizeOf = (type: WaveVampireType): { width: number; height: number } =>
  type === 'boss' ? OBJECTS.vampire : type === 'mother' ? { width: 24, height: 36 } : OBJECTS[type];

export function createVampire(id: number, type: WaveVampireType, x: number, y: number, speedFactor: number, thinkLeft: number, hits?: number): WaveVampire {
  const { width, height } = sizeOf(type);
  const stats = WAVE_VAMPIRES[type];
  const body = createBody(x, y, width, height, HEROINE.gravity);
  body.maxVelocityY = HEROINE.maxFallSpeed;
  body.allowGravity = !isFlier(type);
  return {
    id,
    type,
    boss: null,
    body,
    facing: 1,
    speed: stats.speed * speedFactor,
    hits: hits ?? stats.hits,
    armour: stats.armour,
    emergeLeft: WAVES.emerge,
    fleeLeft: 0,
    fleeFrom: 0,
    shakenLeft: 0,
    restLeft: 0,
    target: null,
    targetCost: Infinity,
    thinkLeft,
    edge: null,
    leap: null,
    leapLeft: 0,
    gather: null,
    mark: null,
    anchorX: x,
    anchorY: y,
    stuckLeft: WAVES.stuck,
    flight: null,
    trickLeft: type === 'clerkVampire' ? CLERK_VAMPIRE.warningTime : 0,
    warningLeft: 0,
    throwAt: null,
    shownLeft: 0,
    lightTime: thinkLeft * 7,
    parent: null,
    spawnLeft: 0,
    elite: null,
    size: 1,
    stolen: [],
    beatLeft: 0,
    dodgeLeft: 0,
    dodgeSide: 1,
    tiredLeft: 0,
    waited: 0,
    brain: null,
  };
}

/** Where it is hit and where it bites. */
export function vampireBox({ body, size }: Pick<WaveVampire, 'body' | 'size'>): Box {
  const width = body.width * size;
  return { left: body.x - width / 2, right: body.x + width / 2, top: body.y - body.height * size, bottom: body.y };
}

/** Makes it elite: Pancerny gets armour, Szybki speed, Inteligentny its wits, see stepSmart (§5.7). */
export function makeElite(vampire: WaveVampire, elite: Elite): void {
  vampire.elite = elite;
  if (elite === 'armoured') vampire.armour++;
  if (elite === 'fast') vampire.speed *= ELITE.fast;
}

/** Inteligentny, on its feet and not out of breath: it will jump aside from a blow. */
const canDodge = (vampire: WaveVampire): boolean =>
  vampire.elite === 'smart' && vampire.tiredLeft <= 0 && vampire.dodgeLeft <= 0 && isAwake(vampire) && vampire.leap === null && (isFlier(vampire.type) || vampire.body.blocked.down);

/** Aside from a blow coming from `fromX`, unless it is out of breath or in the air; true when the blow misses it. */
export function dodge(vampire: WaveVampire, fromX: number, grid: TileGrid): boolean {
  if (vampire.dodgeLeft > 0) return true;
  if (!canDodge(vampire)) return false;
  const { body } = vampire;
  const { time, speed } = ELITE.smart.dodge;
  const free = (side: number): boolean => {
    const column = Math.floor((body.x + side * ((time * speed) / 1000 + body.width / 2)) / TILE);
    const row = Math.floor((body.y - 1) / TILE);
    return !grid.isSolid(column, row) && (isFlier(vampire.type) || grid.isSolid(column, row + 1));
  };
  const away = body.x < fromX ? -1 : 1;
  vampire.dodgeSide = free(away) || !free(-away) ? away : away === 1 ? -1 : 1;
  vampire.dodgeLeft = time;
  Object.assign(vampire, { warningLeft: 0, gather: null, edge: null, fleeLeft: 0, waited: 0 });
  return true;
}

/** Whether touching it hurts; also whether it can be hit. */
export const isAwake = (vampire: WaveVampire): boolean => vampire.emergeLeft <= 0 && vampire.flight === null;

/** Where it will come down, to be shown: a boss's dive, the end of a jump it gathers itself for, or of its flight as a bat. */
export function landingOf(vampire: WaveVampire): { x: number; y: number } | null {
  if (vampire.mark) return { ...vampire.mark };
  if (vampire.gather) return { x: vampire.gather.x, y: vampire.gather.y };
  if (vampire.flight) return { x: Math.round(vampire.flight.toX), y: Math.round(vampire.flight.toY) };
  return null;
}

/** Niewidek is almost invisible until the breath shows it. */
export const isHidden = (vampire: WaveVampire): boolean => vampire.type === 'hedgeVampire' && vampire.shownLeft <= 0;

/** Where the light of an Oświetleniowiec falls now: it sweeps the floor in front of it. */
export function lightSpot(vampire: WaveVampire): Box | null {
  if (vampire.type !== 'lightVampire' || !isAwake(vampire)) return null;
  const { near, far } = WAVE_TRAITS.light;
  const { width, height } = LIGHT_VAMPIRE.spot;
  const swing = 0.5 - 0.5 * Math.cos((vampire.lightTime / LIGHT_VAMPIRE.period) * 2 * Math.PI);
  const x = vampire.body.x + vampire.facing * (near + width / 2 + swing * (far - near - width / 2));
  return { left: x - width / 2, right: x + width / 2, top: vampire.body.y - height, bottom: vampire.body.y };
}

export type HitResult = 'none' | 'armour' | 'defeated' | 'hurt';

/** A hit by the breath or a stomp. Armour or a mask may take it. */
/** `breath` is any garlic: the breath, Ząbki, Chmura; `mask` lets it through the mask of Służby (§7.4). `trail` of Czerwień III hurts all. */
export function hitVampire(vampire: WaveVampire, kind: 'breath' | 'stomp' | 'trail', mask = false): HitResult {
  if (!isAwake(vampire) || vampire.shakenLeft > 0 || vampire.hits <= 0) return 'none';
  if (kind === 'breath' && WAVE_VAMPIRES[vampire.type].breathProof && !mask) return 'none';
  if (kind === 'stomp' && WAVE_VAMPIRES[vampire.type].stompProof) return 'none';
  vampire.shownLeft = HEDGE_VAMPIRE.shownTime;
  if (vampire.armour > 0) {
    vampire.armour--;
    vampire.shakenLeft = GUARD_VAMPIRE.shakenTime;
    return 'armour';
  }
  vampire.hits--;
  // A boss takes one hit per breath, not one per step of it.
  if (vampire.hits > 0) vampire.shakenLeft = GUARD_VAMPIRE.shakenTime / 2;
  return vampire.hits > 0 ? 'hurt' : 'defeated';
}

/** Sees the breath close: backs away from it for a while, then chooses whom to follow again. */
export function scareVampire(vampire: WaveVampire, fromX: number): void {
  if (!isAwake(vampire)) return;
  vampire.shownLeft = HEDGE_VAMPIRE.shownTime;
  if (!WAVE_VAMPIRES[vampire.type].flees || vampire.elite === 'stubborn') return;
  vampire.warningLeft = 0;
  vampire.gather = null;
  vampire.fleeLeft = WAVES.flee;
  vampire.fleeFrom = fromX;
  vampire.target = null;
  vampire.targetCost = Infinity;
}

const sign = (value: number): -1 | 0 | 1 => (value > 0 ? 1 : value < 0 ? -1 : 0);

/** Velocity that gets to `to` without passing it in this step. */
function towards(from: number, to: number, speed: number, seconds: number): number {
  const distance = to - from;
  return Math.abs(distance) <= speed * seconds ? distance / seconds : sign(distance) * speed;
}

/** How far a Nietoperek flies to a player: round the walls when it knows the way. */
function flightTo({ body }: WaveVampire, chase: Chase, index: number, target: { x: number; y: number }): number {
  return chase.air?.[index]?.distance({ x: body.x, y: body.y - body.height / 2 }) ?? Math.hypot(target.x - body.x, target.y - body.y);
}

/** The nearest player by the way there, keeping the one it follows unless another is clearly nearer. */
function chooseTarget(vampire: WaveVampire, chase: Chase, segment: number | null): void {
  const { body } = vampire;
  let best: number | null = null;
  let bestCost = Infinity;
  let currentCost = Infinity;
  chase.targets.forEach((target, index) => {
    if (!target) return;
    const way = isFlier(vampire.type)
      ? flightTo(vampire, chase, index, target)
      : segment === null
        ? Infinity
        : (chase.fields[index]?.from(segment, body.x)?.cost ?? Infinity);
    const cost = way * (chase.pull?.[index] ?? 1);
    if (index === vampire.target) currentCost = cost;
    if (cost < bestCost) {
      best = index;
      bestCost = cost;
    }
  });
  if (vampire.target !== null && currentCost < Infinity && bestCost >= currentCost * (1 - WAVES.hysteresis)) {
    vampire.targetCost = currentCost;
    return;
  }
  vampire.target = best;
  vampire.targetCost = bestCost;
}

/** Upward speed that lifts the feet this high. */
const speedFor = (height: number): number => Math.sqrt(2 * HEROINE.gravity * height);

/** Lowest jump along an edge that is long enough in the air to get across. */
function launchSpeed(graph: NavGraph, edge: Edge, fromX: number): number {
  const gravity = HEROINE.gravity;
  const rise = (graph.segments[edge.from]!.row - graph.segments[edge.to]!.row) * TILE;
  const across = Math.abs(columnX(edge.via) - fromX) + Math.abs(columnX(edge.landing) - columnX(edge.via)) + 4;
  for (let height = rise + 8; ; height += 2) {
    const speed = speedFor(height);
    // From the jump until it comes down to the ledge again.
    const time = (speed + Math.sqrt(speed ** 2 - 2 * gravity * rise)) / gravity;
    if (time * WAVE_VAMPIRES.airSpeed >= across || height > rise + 5 * TILE) return speed;
  }
}

/** In the air along an edge: towards its free column, then, once level with the ledge or below the edge, to the landing. */
function steer(body: Body, graph: NavGraph, edge: Edge, seconds: number): void {
  const cleared =
    edge.kind === 'jump' ? body.y <= graph.segments[edge.to]!.row * TILE - 1 : body.y >= graph.segments[edge.from]!.row * TILE + TILE / 2;
  body.velocityX = towards(body.x, columnX(cleared ? edge.landing : edge.via), WAVE_VAMPIRES.airSpeed, seconds);
}

/** Longest a jump may take before the vampire gives it up. */
const LEAP_TIME = 3000;

/** A jump that lands on the edge's ledge, tried on a copy of the body, and where; null when no arc gets there without a bump. */
function arcOf(chase: Chase, body: Body, edge: Edge, deltaMs: number): { speed: number; x: number; y: number } | null {
  const lowest = launchSpeed(chase.graph, edge, body.x);
  for (let extra = 0; extra <= 3 * TILE; extra += TILE / 2) {
    const speed = Math.sqrt(lowest ** 2 + 2 * HEROINE.gravity * extra);
    const probe: Body = { ...body, blocked: { ...body.blocked }, velocityY: -speed, allowGravity: true };
    for (let time = 0; time < LEAP_TIME; time += deltaMs) {
      steer(probe, chase.graph, edge, deltaMs / 1000);
      stepBody(probe, chase.grid, deltaMs);
      if (probe.blocked.down && probe.velocityY >= 0) {
        if (segmentOf(chase.graph, probe)?.index === edge.to) return { speed, x: probe.x, y: probe.y };
        break;
      }
    }
  }
  return null;
}

/**
 * Still at the takeoff for a while before a jump, so a player can see it coming and where it will land; true while it
 * gathers. `before` is the gather of the last step, kept only for the same edge.
 */
function gathering(vampire: WaveVampire, chase: Chase, edge: Edge, before: Gather | null, deltaMs: number): boolean {
  if (before?.edge === edge) {
    before.left -= deltaMs;
    vampire.gather = before;
    return before.left > 0;
  }
  const arc = arcOf(chase, vampire.body, edge, deltaMs);
  const to = chase.graph.segments[edge.to]!;
  const landing = arc ?? { x: columnX(edge.landing), y: to.row * TILE };
  vampire.gather = { edge, left: WAVE_VAMPIRES.jumpGather, x: Math.round(landing.x), y: Math.round(landing.y) };
  if (landing.x !== vampire.body.x) vampire.facing = landing.x < vampire.body.x ? -1 : 1;
  return true;
}

/**
 * Along a jump edge. An `arc` is a plain jump. Where no arc fits, e.g. under a ledge, it goes the way the graph
 * found: `across` to the free column at the height it is, `up` it, and `over` onto the ledge.
 */
function stepLeap(vampire: WaveVampire, chase: Chase, deltaMs: number): void {
  const { body } = vampire;
  const edge = vampire.edge!;
  const seconds = deltaMs / 1000;
  const to = chase.graph.segments[edge.to]!;
  vampire.leapLeft -= deltaMs;
  const done = (): void => {
    vampire.leap = null;
    vampire.edge = null;
    body.allowGravity = true;
  };
  if (vampire.leapLeft <= 0 || (body.blocked.down && body.velocityY >= 0 && vampire.leap !== 'across' && vampire.leapLeft < LEAP_TIME - deltaMs)) {
    done();
  } else if (vampire.leap === 'arc') {
    steer(body, chase.graph, edge, seconds);
  } else if (vampire.leap === 'across') {
    body.allowGravity = false;
    body.velocityY = 0;
    body.velocityX = towards(body.x, columnX(edge.via), WAVE_VAMPIRES.airSpeed, seconds);
    if (Math.abs(body.x - columnX(edge.via)) < 0.5) {
      vampire.leap = 'up';
      body.allowGravity = true;
      body.velocityX = 0;
      body.velocityY = -speedFor(Math.max(0, body.y - to.row * TILE) + 6);
    }
  } else if (vampire.leap === 'up') {
    body.velocityX = 0;
    if (body.y <= to.row * TILE - 1) vampire.leap = 'over';
  } else {
    // Level with the ledge until over it, then down onto it.
    const over = Math.abs(body.x - columnX(edge.landing)) < 0.5;
    body.allowGravity = over;
    if (!over) body.velocityY = 0;
    body.velocityX = towards(body.x, columnX(edge.landing), WAVE_VAMPIRES.airSpeed, seconds);
  }
  if (body.velocityX !== 0) vampire.facing = sign(body.velocityX) as -1 | 1;
  stepBody(body, chase.grid, deltaMs);
}

/** Wampir: off as a bat when the walk to its player is long and a Punkt lądowania is much nearer them. (§5.1) */
function takeOff(vampire: WaveVampire, chase: Chase, goal: { x: number; y: number }, cost: number): boolean {
  if (vampire.type !== 'vampire' || vampire.trickLeft > 0 || cost < WAVE_TRAITS.batShortcut || chase.landings.length === 0) return false;
  const { body } = vampire;
  const toGoal = (point: { x: number; y: number }): number => Math.hypot(point.x - goal.x, point.y - goal.y);
  const landing = chase.landings.reduce((best, point) => (toGoal(point) < toGoal(best) ? point : best));
  if (toGoal(landing) > Math.min(cost, toGoal(body)) - WAVE_TRAITS.batGain) return false;
  const distance = Math.hypot(landing.x - body.x, landing.y - body.y);
  vampire.flight = {
    fromX: body.x,
    fromY: body.y,
    toX: landing.x,
    toY: landing.y,
    time: 0,
    length: Math.max(WAVE_TRAITS.batMinTime, (distance / WAVE_TRAITS.batSpeed) * 1000),
  };
  vampire.edge = null;
  vampire.leap = null;
  body.allowGravity = false;
  return true;
}

/** As a bat along an arc over everything, like in the story; then down on the Punkt lądowania. */
function stepFlight(vampire: WaveVampire, deltaMs: number): void {
  const flight = vampire.flight!;
  const { body } = vampire;
  flight.time = Math.min(flight.length, flight.time + deltaMs);
  const part = flight.time / flight.length;
  body.x = flight.fromX + (flight.toX - flight.fromX) * part;
  body.y = flight.fromY + (flight.toY - flight.fromY) * part - Math.sin(part * Math.PI) * VAMPIRE.flightArc;
  body.velocityX = 0;
  body.velocityY = 0;
  vampire.facing = flight.toX < flight.fromX ? -1 : 1;
  if (part < 1) return;
  vampire.flight = null;
  vampire.trickLeft = WAVE_TRAITS.batRest;
  body.allowGravity = true;
}

/**
 * Urzędnik throws a folder and Topielec leaps straight up, each after a warning, at a player near enough.
 * True while it stands still for it.
 */
function stepTrick(vampire: WaveVampire, chase: Chase, goal: { x: number; y: number } | null, deltaMs: number): boolean {
  const { body } = vampire;
  if (vampire.warningLeft > 0) {
    vampire.warningLeft -= deltaMs;
    body.velocityX = 0;
    if (goal && goal.x !== body.x) vampire.facing = goal.x < body.x ? -1 : 1;
    if (vampire.warningLeft > 0) return true;
    vampire.warningLeft = 0;
    if (vampire.type === 'clerkVampire') {
      if (goal) vampire.throwAt = { x: goal.x, y: goal.y - HEROINE.body.height / 2 };
      vampire.trickLeft = rollBetween(chase.dice, CLERK_VAMPIRE.rest);
    } else {
      body.velocityY = -speedFor(WAVE_TRAITS.leap.height);
      vampire.trickLeft = rollBetween(chase.dice, WAVE_TRAITS.leap.rest);
    }
    return true;
  }
  if (!goal || vampire.trickLeft > 0) return false;
  const across = Math.abs(goal.x - body.x);
  if (vampire.type === 'clerkVampire' && across < CLERK_VAMPIRE.sight.x && Math.abs(goal.y - body.y) < CLERK_VAMPIRE.sight.y) {
    vampire.warningLeft = CLERK_VAMPIRE.warningTime;
  } else if (vampire.type === 'waterVampire' && across < WAVE_TRAITS.leap.sense) {
    vampire.warningLeft = WAVE_TRAITS.leap.warningTime;
  } else {
    return false;
  }
  body.velocityX = 0;
  return true;
}

function stepWalker(vampire: WaveVampire, chase: Chase, deltaMs: number): void {
  // Kept only by a step that goes on gathering for the same jump.
  const gather = vampire.gather;
  vampire.gather = null;
  if (vampire.flight) {
    stepFlight(vampire, deltaMs);
    return;
  }
  if (vampire.leap) {
    stepLeap(vampire, chase, deltaMs);
    return;
  }
  const { body } = vampire;
  const { graph } = chase;
  const seconds = deltaMs / 1000;
  const segment = segmentOf(graph, body);
  const grounded = body.blocked.down;
  const half = body.width / 2;
  const within = (x: number): number =>
    segment ? Math.max(segment.first * TILE + half, Math.min((segment.last + 1) * TILE - half, x)) : x;

  if (vampire.fleeLeft > 0) {
    vampire.fleeLeft -= deltaMs;
    if (grounded) {
      const away = sign(body.x - vampire.fleeFrom) || -vampire.facing;
      body.velocityX = towards(body.x, within(body.x + away * TILE * 4), vampire.speed * 1.5, seconds);
      if (body.velocityX !== 0) vampire.facing = sign(body.velocityX) as -1 | 1;
    }
    stepBody(body, chase.grid, deltaMs);
    return;
  }

  if (grounded) {
    vampire.edge = null;
    vampire.thinkLeft -= deltaMs;
    const target = vampire.target === null ? null : chase.targets[vampire.target];
    if (vampire.thinkLeft <= 0 || !target) {
      vampire.thinkLeft = WAVES.retarget;
      chooseTarget(vampire, chase, segment?.index ?? null);
    }
    const goal = vampire.target === null ? null : chase.targets[vampire.target];
    const way = goal && segment ? chase.fields[vampire.target!]?.from(segment.index, body.x) : null;
    if (goal && takeOff(vampire, chase, goal, way?.cost ?? Infinity)) return;
    if (stepTrick(vampire, chase, goal ?? null, deltaMs)) {
      stepBody(body, chase.grid, deltaMs);
      return;
    }
    if (!goal) {
      body.velocityX = 0;
    } else if (!way) {
      body.velocityX = towards(body.x, goal.x, vampire.speed, seconds);
    } else if (!way.edge) {
      body.velocityX = towards(body.x, within(goal.x), vampire.speed, seconds);
    } else if (way.edge.kind === 'drop') {
      vampire.edge = way.edge;
      body.velocityX = sign(columnX(way.edge.via) - body.x) * vampire.speed;
    } else {
      const launch = within(columnX(way.edge.via));
      if (Math.abs(launch - body.x) < 0.5) {
        if (gathering(vampire, chase, way.edge, gather, deltaMs)) {
          body.velocityX = 0;
          stepBody(body, chase.grid, deltaMs);
          return;
        }
        vampire.gather = null;
        const arc = arcOf(chase, body, way.edge, deltaMs);
        vampire.edge = way.edge;
        vampire.leap = arc === null ? 'across' : 'arc';
        vampire.leapLeft = LEAP_TIME;
        if (arc !== null) body.velocityY = -arc.speed;
        stepLeap(vampire, chase, deltaMs);
        return;
      }
      body.velocityX = towards(body.x, launch, vampire.speed, seconds);
    }
  } else if (vampire.edge) {
    // Off the edge it walked to.
    steer(body, graph, vampire.edge, seconds);
  }
  if (body.velocityX !== 0) vampire.facing = sign(body.velocityX) as -1 | 1;
  stepBody(body, chase.grid, deltaMs);
}

/** The players an Inteligentny jumps aside from: falling on its head from just above. */
function fallingOn({ body }: WaveVampire, chase: Chase): { x: number; y: number } | null {
  const { x, y } = ELITE.smart.sees;
  const top = body.y - body.height;
  const found = chase.targets.find((target, index) => target && chase.guards?.[index]?.falling && Math.abs(target.x - body.x) <= x && target.y <= top + 4 && target.y >= top - y);
  return found ?? null;
}

/**
 * Inteligentny (§5.7): aside from a player falling on its head, and just out of reach of a breath that is ready, until
 * it recharges or its patience ends. True when this was its whole step.
 */
function stepSmart(vampire: WaveVampire, chase: Chase, deltaMs: number): boolean {
  const { body } = vampire;
  const flies = isFlier(vampire.type);
  const move = (velocityX: number): true => {
    body.velocityX = velocityX;
    if (flies) body.velocityY = 0;
    stepBody(body, chase.grid, deltaMs);
    return true;
  };
  const threat = canDodge(vampire) ? fallingOn(vampire, chase) : null;
  if (threat) dodge(vampire, threat.x, chase.grid);
  const segment = flies ? null : segmentOf(chase.graph, body);
  /** Not off the ledge it stands on. */
  const kept = (side: number, speed: number): number => {
    const next = body.x + side * ((speed * deltaMs) / 1000 + body.width / 2);
    return flies || (segment && next >= segment.first * TILE && next <= (segment.last + 1) * TILE) ? side * speed : 0;
  };
  if (vampire.dodgeLeft > 0) {
    vampire.dodgeLeft -= deltaMs;
    if (vampire.dodgeLeft <= 0) vampire.tiredLeft = ELITE.smart.tired;
    return move(kept(vampire.dodgeSide, ELITE.smart.dodge.speed));
  }
  if (vampire.tiredLeft > 0 || vampire.leap || vampire.flight || vampire.gather || vampire.fleeLeft > 0 || vampire.warningLeft > 0) return false;
  if ((!flies && !body.blocked.down) || WAVE_VAMPIRES[vampire.type].breathProof) return false;
  const goal = vampire.target === null ? null : chase.targets[vampire.target];
  const reach = vampire.target === null ? 0 : (chase.guards?.[vampire.target]?.reach ?? 0);
  if (!goal || reach === 0) {
    vampire.waited = 0;
    return false;
  }
  const distance = Math.abs(goal.x - body.x) - body.width / 2;
  if (Math.abs(goal.y - body.y) > 2 * TILE || distance > reach + ELITE.smart.gap || vampire.waited >= ELITE.smart.patience) return false;
  vampire.waited += deltaMs;
  vampire.facing = goal.x < body.x ? -1 : 1;
  return move(distance < reach + ELITE.smart.gap / 2 ? kept(goal.x < body.x ? 1 : -1, vampire.speed) : 0);
}

/** Nietoperek: flies at its player, through the open air around walls. */
function stepFlier(vampire: WaveVampire, chase: Chase, deltaMs: number): void {
  const { body } = vampire;
  const seconds = deltaMs / 1000;
  vampire.thinkLeft -= deltaMs;
  if (vampire.fleeLeft > 0) {
    vampire.fleeLeft -= deltaMs;
    body.velocityX = sign(body.x - vampire.fleeFrom) * vampire.speed * 1.5;
    body.velocityY = -vampire.speed / 2;
  } else {
    if (vampire.thinkLeft <= 0 || vampire.target === null || !chase.targets[vampire.target]) {
      vampire.thinkLeft = WAVES.retarget;
      chooseTarget(vampire, chase, null);
    }
    const goal = vampire.target === null ? null : chase.targets[vampire.target];
    if (goal) {
      const at = { x: goal.x, y: goal.y - HEROINE.body.height / 2 };
      const aim = chase.air?.[vampire.target!]?.aim(body, at) ?? at;
      const dx = aim.x - body.x;
      const dy = aim.y - (body.y - body.height / 2);
      const length = Math.hypot(dx, dy) || 1;
      const speed = Math.min(vampire.speed, length / seconds);
      body.velocityX = (dx / length) * speed;
      body.velocityY = (dy / length) * speed;
    } else {
      body.velocityX = 0;
      body.velocityY = 0;
    }
  }
  if (body.velocityX !== 0) vampire.facing = sign(body.velocityX) as -1 | 1;
  stepBody(body, chase.grid, deltaMs);
}

/** One step; returns false when it has been stuck too long and should go back to the queue. */
export function stepVampire(vampire: WaveVampire, chase: Chase, deltaMs: number): boolean {
  if (vampire.emergeLeft > 0) {
    vampire.emergeLeft -= deltaMs;
    return true;
  }
  vampire.shakenLeft = Math.max(0, vampire.shakenLeft - deltaMs);
  vampire.trickLeft = Math.max(0, vampire.trickLeft - deltaMs);
  vampire.shownLeft = Math.max(0, vampire.shownLeft - deltaMs);
  vampire.lightTime += deltaMs;
  const { body } = vampire;
  // Wampirza Mama stands where she came out.
  if (vampire.type === 'mother') {
    body.velocityX = 0;
    stepBody(body, chase.grid, deltaMs);
    return true;
  }
  if (vampire.restLeft > 0 && !vampire.leap && !vampire.flight) {
    vampire.restLeft -= deltaMs;
    body.velocityX = 0;
    if (isFlier(vampire.type)) body.velocityY = 0;
    stepBody(body, chase.grid, deltaMs);
    return true;
  }
  const { speed } = vampire;
  if (vampire.tiredLeft > 0) {
    vampire.tiredLeft -= deltaMs;
    vampire.speed *= ELITE.smart.slow;
  }
  const waiting = vampire.elite === 'smart' && stepSmart(vampire, chase, deltaMs);
  if (waiting) vampire.stuckLeft = WAVES.stuck;
  else if (isFlier(vampire.type)) stepFlier(vampire, chase, deltaMs);
  else stepWalker(vampire, chase, deltaMs);
  vampire.speed = speed;
  if (Math.hypot(body.x - vampire.anchorX, body.y - vampire.anchorY) >= TILE || vampire.target === null) {
    vampire.anchorX = body.x;
    vampire.anchorY = body.y;
    vampire.stuckLeft = WAVES.stuck;
    return true;
  }
  vampire.stuckLeft -= deltaMs;
  return vampire.stuckLeft > 0;
}

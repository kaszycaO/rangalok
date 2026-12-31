/** Strażnicy Krain: who comes out of the Posąg and how each fights. Every attack comes after a gesture. */
import { CHESTS, THRONE, WARDENS, WARDEN_RULES } from '../../config/expedition.ts';
import { MATCH, TILE, WAVES, WAVE_TRAITS } from '../../config/gameplay.ts';
import { BOSS_PATTERNS, BossBrain, isWarning, patternOf, type Beat, type BossMove } from '../../core/bossBrain.ts';
import { stepBody } from '../body.ts';
import { diveDown, flyOver } from '../dive.ts';
import { roll, rollItem, rollWeighted, shuffle } from '../random.ts';
import type { Quality } from '../upgrades.ts';
import { stepVampire, type Chase } from '../vampire.ts';
import { hurt, removeFoe } from './combat.ts';
import { rollElites, spawnFoe } from './director.ts';
import { drawLoot } from './finds.ts';
import { createFoe, type Foe, type FoeType } from './foes.ts';
import { dropLoot, tasteOf } from './loot.ts';
import { hover } from './throne.ts';
import { difficultyOf, isStanding, lapOf, lifeFactor, pay, priceNow, speedFactor, team, type Run, type Threat, type Traveller } from './state.ts';

export type WardenId = keyof typeof WARDENS;
/** Those a Posąg may call; Rani Izabela waits in the Sala Tronowa. */
export const STATUE_WARDENS = ['vladimir', 'masked', 'granny', 'commander', 'collector'] as const satisfies readonly WardenId[];
export const WARDEN_NAMES: Record<WardenId, string> = {
  vladimir: 'Vladimir',
  masked: 'Zamaskowana Wampirzyca',
  granny: 'Wampirza Prababcia',
  commander: 'Komendant Straży',
  collector: 'Poborca Barw',
  izabela: 'Rani Izabela',
};

const LINES: Record<WardenId, readonly string[]> = {
  izabela: ['Następny w kolejce!', 'Brakuje pieczątki.', 'Czosnek? Jak prowincjonalnie.', 'Ten bazar będzie szary jak ja.'],
  vladimir: ['Uśmiech do kamery!', 'Raz, dwa, trzy — błysk!', 'Nie odwracajcie wzroku. Albo właśnie tak.'],
  masked: ['Pod maską nie widać, kto się śmieje.', 'Te kolory i tak będą moje!', 'Moje pędzle są szybsze!'],
  granny: ['Kto mi depcze po wełnie?', 'Za moich czasów czosnek był grzeczniejszy.', 'Chodź, zrobię ci na drutach coś szarego.'],
  commander: ['Dokumenty do kontroli!', 'Proszę się cofnąć. Bardzo.', 'Ten pancerz ma pieczątkę!'],
  collector: ['Podatek od koloru!', 'Kwitka nie wydaję.', 'Pędzle? Dziękuję, zaksięgowane.'],
};

const PATTERNS: Record<Exclude<WardenId, 'izabela'>, readonly Beat[]> = {
  vladimir: BOSS_PATTERNS.vladimir,
  masked: patternOf(['scream', 'brushes', 'shield', 'burst'], 1.2),
  granny: [
    ['rest', 900],
    ['rollWarning', 700],
    ['roll', 1200],
    ['rest', 1300],
    ['callWarning', 800],
    ['call', 300],
    ['rest', 900],
    ['shawlWarning', 450],
    ['shawl', 2400],
    ['rollWarning', 600],
    ['roll', 1200],
    ['rest', 1600],
  ],
  commander: [
    ['rest', 1100],
    ['leapWarning', 750],
    ['leap', 1800],
    ['slam', 450],
    ['rest', 1000],
    ['throwWarning', 700],
    ['throw', 500],
    ['rest', 900],
    ['leapWarning', 650],
    ['leap', 1800],
    ['slam', 450],
    ['rest', 1700],
  ],
  collector: [
    ['rest', 1000],
    ['sackWarning', 900],
    ['sack', 1700],
    ['rest', 1200],
    ['stampWarning', 700],
    ['stamp', 500],
    ['stamp', 500],
    ['stamp', 900],
    ['rest', 1000],
    ['coinsWarning', 700],
    ['coins', 500],
    ['rest', 1500],
  ],
};

export interface Warden {
  id: WardenId;
  brain: BossBrain;
  /** Pancerz of the Komendant: damage it still takes in his place. */
  plate: number;
  mostPlate: number;
  /** Poborca Barw: Pędzle of each player in his sack. */
  stolen: number[];
  /** Until the next of a move that goes on, e.g. another ball of yarn. */
  beatLeft: number;
  /** Rani Izabela: her phase, from 0. */
  phase: number;
  /** The flat ground of its Posąg, which it never leaves; Rani Izabela has a whole room. */
  ledge: Ledge | null;
  /** How long nobody has stood on its ledge, in ms. */
  alone: number;
}

/** Where the feet of a Strażnik may be, in px. */
export interface Ledge {
  left: number;
  right: number;
  y: number;
}

/** Nobody has stood on its ledge for a while: nothing hurts it until somebody comes back. */
export const isShielded = ({ warden }: Foe): boolean => warden !== null && warden.ledge !== null && warden.alone >= WARDEN_RULES.ledge.alone;

/** Nobody touches it, and it touches nobody. */
export const isAway = ({ warden }: Foe): boolean => warden !== null && (warden.brain.move === 'fly' || warden.brain.move === 'gather');
export const isGuarded = (foe: Foe): boolean =>
  isShielded(foe) || (foe.warden !== null && (foe.warden.brain.move === 'gather' || foe.warden.brain.move === 'shield' || foe.warden.brain.move === 'shawl'));

function ledgeOf(run: Run, id: WardenId, half: number): Ledge | null {
  if (id === 'izabela' || !run.statue) return null;
  const segment = run.ways.graph.segmentBelow(run.statue.x, run.statue.y - 1);
  return segment && { left: segment.first * TILE + half, right: (segment.last + 1) * TILE - half, y: segment.row * TILE };
}

export function createWarden(run: Run, id: WardenId, x: number, y: number, pattern: readonly Beat[], part = 1): Foe {
  const { life, speed, size } = WARDENS[id];
  const difficulty = difficultyOf(run);
  const ease = id === 'izabela' ? 1 : (WARDEN_RULES.ease[run.completed] ?? 1);
  const most = life * ease * lifeFactor(difficulty) * (1 + WARDEN_RULES.perPlayer * (team(run) - 1)) * part;
  const foe = createFoe(run.dice, { id: run.nextId++, type: 'boss', x, y, life: most, speed: (speed / 34) * speedFactor(difficulty), price: 0, players: run.players.length });
  const plate = id === 'commander' ? Math.ceil(most * WARDENS.commander.plate) : 0;
  foe.size = size;
  foe.emergeLeft = WARDEN_RULES.emerge;
  foe.warden = { id, brain: new BossBrain(pattern), plate, mostPlate: plate, stolen: run.players.map(() => 0), beatLeft: 0, phase: 0, ledge: ledgeOf(run, id, foe.body.width / 2), alone: 0 };
  run.foes.push(foe);
  run.events.push({ type: 'spawned', id: foe.id, foe: 'boss' });
  return foe;
}

/** Interakcja at the Posąg: one of those not met yet, from the second Pętla now and then two. */
export function wakeStatue(run: Run, index: number): void {
  const { statue, dice } = run;
  if (!statue || statue.state !== 'idle') return;
  statue.state = 'awake';
  const count = lapOf(run) > 0 && roll(dice) < WARDEN_RULES.pair ? 2 : 1;
  const ids: Exclude<WardenId, 'izabela'>[] = [];
  while (ids.length < count) {
    if (run.wardensLeft.length === 0) run.wardensLeft = shuffle(dice, STATUE_WARDENS.filter((id) => !(ids as WardenId[]).includes(id)));
    ids.push(run.wardensLeft.pop() as Exclude<WardenId, 'izabela'>);
  }
  run.events.push({ type: 'woken', player: index, wardens: ids });
  ids.forEach((id, at) => {
    const side = count === 1 ? 1 : at === 0 ? -1 : 1;
    const foe = createWarden(run, id, statue.x + side * 48, statue.y, PATTERNS[id], count === 2 ? WARDEN_RULES.pairLife : 1);
    say(run, foe, LINES[id], true);
  });
}

export function say(run: Run, foe: Foe, lines: readonly string[], always = false): void {
  if (!always && roll(run.dice) >= WARDEN_RULES.lineChance) return;
  run.events.push({ type: 'line', id: foe.id, text: rollItem(run.dice, lines)! });
}

/** The nearest player it sees. */
export function aimOf(run: Run, foe: Foe): { index: number; x: number; y: number } | null {
  let best: { index: number; x: number; y: number } | null = null;
  let nearest: number = WARDEN_RULES.sight;
  run.players.forEach((player, index) => {
    if (!isStanding(player) || player.hidden) return;
    const { x, y } = player.mover.body;
    const distance = Math.hypot(x - foe.body.x, y - foe.body.y);
    if (distance >= nearest) return;
    best = { index, x, y };
    nearest = distance;
  });
  return best;
}

export function hurtWithin(run: Run, foe: Foe, reach: number, keep: (player: Traveller) => boolean = () => true): void {
  run.players.forEach((player, index) => {
    const { x, y } = player.mover.body;
    if (isStanding(player) && keep(player) && Math.hypot(x - foe.body.x, y - foe.body.y) <= reach) hurt(run, player, index, foe, foe.warden!.id);
  });
}

export function threaten(run: Run, foe: Foe, kind: Threat['kind'], from: { x: number; y: number }, velocity: { x: number; y: number }, more: Partial<Threat> = {}): void {
  run.threats.push({
    id: run.nextId++,
    kind,
    owner: foe.id,
    source: foe.warden!.id,
    x: from.x,
    y: from.y,
    velocityX: velocity.x,
    velocityY: velocity.y,
    gravity: WARDEN_RULES.gravity,
    width: 10,
    height: 10,
    left: 5000,
    wait: 0,
    ...more,
  });
}

/** Over an arc that ends where a player is; `spread` moves the end aside. */
export function throwAt(run: Run, foe: Foe, kind: Threat['kind'], to: { x: number; y: number }, spread = 0): void {
  const from = { x: foe.body.x, y: foe.body.y - foe.body.height * foe.size * 0.7 };
  const { throwTime: time, gravity } = WARDEN_RULES;
  threaten(run, foe, kind, from, { x: (to.x + spread - from.x) / time, y: (to.y - 13 - from.y) / time - (gravity * time) / 2 });
}

const seen = (run: Run, foe: Foe): Traveller[] =>
  run.players.filter((player) => isStanding(player) && !player.hidden && Math.hypot(player.mover.body.x - foe.body.x, player.mover.body.y - foe.body.y) < WARDEN_RULES.sight);

/** A mark on the ground under each player it sees; the stamp falls there after a while. */
export function stampAll(run: Run, foe: Foe): void {
  const { wait, width, height } = WARDEN_RULES.stamp;
  for (const { mover } of seen(run, foe)) {
    const { body } = mover;
    // Where she will be if she runs on: standing still is no way out either.
    threaten(run, foe, 'stamp', { x: body.x + body.velocityX * 0.25, y: body.y - height / 2 }, { x: 0, y: 0 }, { gravity: 0, width, height, wait, left: wait + 160 });
  }
}

export function shockwaves(run: Run, foe: Foe): void {
  const { speed, life, width, height } = WARDEN_RULES.wave;
  run.events.push({ type: 'slammed', x: Math.round(foe.body.x), y: Math.round(foe.body.y) });
  for (const side of [-1, 1]) {
    threaten(run, foe, 'wave', { x: foe.body.x + side * 12, y: foe.body.y - height / 2 }, { x: side * speed, y: 0 }, { gravity: 0, width, height, left: life });
  }
}

/** The nearest point of its ledge; anywhere for one without a ledge. */
const onLedge = ({ warden }: Foe, to: { x: number; y: number }): { x: number; y: number } =>
  warden?.ledge ? { x: Math.max(warden.ledge.left, Math.min(warden.ledge.right, to.x)), y: warden.ledge.y } : to;

/** Off the ground towards a player, down where she was. */
export function leapAt(foe: Foe, to: { x: number; y: number } | null, { time, most }: { time: number; most: number }): void {
  const { body } = foe;
  const dx = to ? to.x - body.x : foe.facing * TILE * 4;
  const dy = to ? Math.max(-7 * TILE, Math.min(8 * TILE, to.y - body.y)) : 0;
  body.velocityX = Math.max(-most, Math.min(most, dx / time));
  body.velocityY = dy / time - (body.gravity * time) / 2;
}

/** Helpers of a boss, on both its sides: they go with it and pay nothing. */
export function call(run: Run, foe: Foe, type: FoeType, count: number, elite = false): void {
  for (let at = 0; at < count; at++) {
    const x = foe.body.x + (at - (count - 1) / 2) * TILE * 2.5;
    const column = Math.floor(x / TILE);
    const inside = !run.ways.grid.isSolid(column, Math.floor((foe.body.y - 1) / TILE));
    spawnFoe(run, type, { x: inside ? x : foe.body.x, y: foe.body.y - (type === 'batling' ? TILE * 2 : 0) }, elite ? rollElites(run) : [], 0).called = true;
  }
}

/** What a move does as it begins. */
function begin(run: Run, foe: Foe, previous: BossMove): void {
  const warden = foe.warden!;
  const { move } = warden.brain;
  const aim = aimOf(run, foe);
  const { body } = foe;
  if (aim && (isWarning(move) || move === 'dash')) foe.facing = aim.x < body.x ? -1 : 1;
  if (!isWarning(move) && move !== 'rest') run.events.push({ type: 'attack', id: foe.id, move });
  if (isWarning(move)) say(run, foe, LINES[warden.id]);
  warden.beatLeft = 0;
  switch (move) {
    case 'scream':
      hurtWithin(run, foe, WARDEN_RULES.scream);
      break;
    case 'burst':
      hurtWithin(run, foe, WARDEN_RULES.burst);
      break;
    case 'flash':
      // Only those who look at him.
      hurtWithin(run, foe, WARDEN_RULES.flash, (player) => Math.sign(body.x - player.mover.body.x) === player.mover.facing);
      break;
    case 'throw':
      for (const { mover } of seen(run, foe)) {
        if (warden.id === 'commander') for (const spread of [-52, 0, 52]) throwAt(run, foe, 'folder', mover.body, spread);
        else throwAt(run, foe, 'brush', mover.body);
      }
      break;
    case 'fan':
      if (aim) for (let at = 0; at < THRONE.fan.count; at++) throwAt(run, foe, 'folder', aim, (at - (THRONE.fan.count - 1) / 2) * THRONE.fan.spread);
      break;
    case 'gather':
      // The helpers are seen before the first stamps.
      warden.beatLeft = THRONE.hover.stampEvery;
      call(run, foe, rollItem(run.dice, ['vampire', 'guardVampire', 'clerkVampire'] as const)!, THRONE.hover.helpers + team(run) - 1, true);
      break;
    case 'call':
      call(run, foe, 'batling', WARDEN_RULES.called);
      break;
    case 'leap':
      leapAt(foe, aim && onLedge(foe, aim), warden.id === 'izabela' ? THRONE.leap : WARDEN_RULES.leap);
      break;
    case 'slam':
      shockwaves(run, foe);
      break;
    case 'stamp':
      stampAll(run, foe);
      break;
    case 'coins': {
      const { count, spread, up } = WARDEN_RULES.coins;
      for (let at = 0; at < count; at++) {
        const side = (at / (count - 1)) * 2 - 1;
        threaten(run, foe, 'coin', { x: body.x, y: body.y - 24 }, { x: side * spread, y: -up * (1 - 0.35 * Math.abs(side)) });
      }
      break;
    }
    default:
      if (previous === 'fly' && diveDown(foe)) hurtWithin(run, foe, WARDEN_RULES.dive);
  }
}

/** What goes on while a move lasts. */
function goOn(run: Run, foe: Foe): void {
  const warden = foe.warden!;
  const { body } = foe;
  if (warden.brain.move === 'roll') {
    warden.beatLeft -= MATCH.stepMs;
    if (warden.beatLeft > 0) return;
    const { speed, life, size, every } = WARDEN_RULES.yarn;
    warden.beatLeft = every;
    threaten(run, foe, 'yarn', { x: body.x + foe.facing * 14, y: body.y - size }, { x: foe.facing * speed * (0.85 + 0.3 * roll(run.dice)), y: -60 }, { width: size, height: size, left: life });
  }
  if (warden.brain.move === 'sack') {
    const { reach, pull } = WARDEN_RULES.sack;
    for (const player of run.players) {
      const { x, y } = player.mover.body;
      if (!isStanding(player) || Math.hypot(x - body.x, y - body.y) > reach || Math.abs(x - body.x) < 4) continue;
      player.arms.drift = Math.sign(body.x - x) * pull;
    }
  }
}

/** Into the sack of the Poborca: some of her Pędzle in place of a heart. */
export function rob(run: Run, foe: Foe, player: Traveller, index: number): void {
  if (player.invulnerableLeft > 0) return;
  player.invulnerableLeft = WAVES.invulnerable;
  const { part, least } = WARDEN_RULES.sack;
  const brushes = Math.min(player.brushes, Math.max(least, Math.round(player.brushes * part)));
  if (brushes === 0) return;
  player.brushes -= brushes;
  foe.warden!.stolen[index]! += brushes;
  run.robbed = true;
  run.events.push({ type: 'robbed', player: index, brushes });
}

/** One step of a Strażnik Krainy: through its pattern, walking after the players between attacks. */
export function stepWarden(run: Run, foe: Foe, chase: Chase): void {
  const { brain, ledge } = foe.warden!;
  // Coming out, or on the way back as a bat: its pattern waits.
  if (foe.emergeLeft > 0 || foe.flight) {
    stepVampire(foe, chase, MATCH.stepMs);
    return;
  }
  if (ledge) foe.warden!.alone = run.players.some((player) => isOn(ledge, player)) ? 0 : foe.warden!.alone + MATCH.stepMs;
  const previous = brain.move;
  // Alone it ends what it is doing, then waits at its Posąg.
  if (!(isShielded(foe) && previous === 'rest') && brain.update(MATCH.stepMs)) begin(run, foe, previous);
  goOn(run, foe);
  const { body } = foe;
  if (brain.move === 'gather') {
    if (hover(run, foe)) nextMove(run, foe);
    return;
  }
  if (brain.move === 'fly') {
    const aim = aimOf(run, foe);
    flyOver(foe, run.ways.grid, aim && onLedge(foe, aim), brain.remaining, WARDEN_RULES.fly, MATCH.stepMs);
    return;
  }
  if (brain.move === 'rest' && ledge) {
    if (!walkLedge(run, foe, ledge)) backToStatue(run, foe);
  } else if (brain.move === 'rest' && !(foe.warden!.id === 'commander' && !body.blocked.down)) {
    if (!stepVampire(foe, chase, MATCH.stepMs)) backToStatue(run, foe);
  } else {
    foe.shakenLeft = Math.max(0, foe.shakenLeft - MATCH.stepMs);
    foe.stuckLeft = WAVES.stuck;
    foe.leap = null;
    foe.edge = null;
    foe.gather = null;
    body.allowGravity = true;
    if (brain.move !== 'leap') body.velocityX = brain.move === 'dash' ? foe.facing * foe.speed * WARDEN_RULES.dash : 0;
    stepBody(body, run.ways.grid, MATCH.stepMs);
    const ended = ledge !== null && keepOn(foe, ledge);
    if (brain.move === 'dash' && (ended || (foe.facing < 0 ? body.blocked.left : body.blocked.right))) nextMove(run, foe);
    if (brain.move === 'leap' && body.blocked.down && body.velocityY >= 0) nextMove(run, foe);
  }
  if (body.y > (ledge ? ledge.y : run.ways.grid.height) + TILE) backToStatue(run, foe);
}

/** On her feet on the ledge of a Strażnik, or on something low over it. */
function isOn(ledge: Ledge, player: Traveller): boolean {
  const { x, y } = player.mover.body;
  return isStanding(player) && x >= ledge.left - TILE && x <= ledge.right + TILE && y <= ledge.y + 1 && y >= ledge.y - WARDEN_RULES.ledge.above;
}

/** Back over its ledge when it got past an end of it; whether it did. */
function keepOn({ body }: Foe, ledge: Ledge): boolean {
  const x = Math.max(ledge.left, Math.min(ledge.right, body.x));
  if (x === body.x) return false;
  Object.assign(body, { x, velocityX: 0 });
  return true;
}

/** After a player along its ledge, or to its Posąg while alone; false when it has been kept off the ledge too long. */
function walkLedge(run: Run, foe: Foe, ledge: Ledge): boolean {
  const { body } = foe;
  const step = MATCH.stepMs;
  foe.shakenLeft = Math.max(0, foe.shakenLeft - step);
  Object.assign(foe, { edge: null, leap: null, gather: null });
  body.allowGravity = true;
  const aim = isShielded(foe) ? null : aimOf(run, foe);
  let to = onLedge(foe, aim ?? run.statue ?? body).x;
  const shelf = body.blocked.down && body.y < ledge.y ? run.ways.graph.segmentAt(Math.floor(body.x / TILE), Math.round(body.y / TILE)) : null;
  if (shelf) {
    // It came down on something over its ledge: off it at the end nearer to where it is going.
    const half = body.width / 2 + 2;
    const ends = [shelf.first * TILE - half, (shelf.last + 1) * TILE + half].filter((x) => x >= ledge.left && x <= ledge.right);
    to = ends.sort((a, b) => Math.abs(a - to) - Math.abs(b - to))[0] ?? to;
  }
  const distance = to - body.x;
  body.velocityX = foe.restLeft > 0 || !body.blocked.down ? 0 : Math.sign(distance) * Math.min(foe.speed, (Math.abs(distance) * 1000) / step);
  foe.restLeft = Math.max(0, foe.restLeft - step);
  if (Math.abs(distance) > 1 && body.velocityX !== 0) foe.facing = distance < 0 ? -1 : 1;
  stepBody(body, run.ways.grid, step);
  keepOn(foe, ledge);
  foe.stuckLeft = body.blocked.down && body.y < ledge.y ? foe.stuckLeft - step : WAVES.stuck;
  return foe.stuckLeft > 0 && body.y <= ledge.y + TILE;
}

/** The move ends before its time: the next one begins properly. */
function nextMove(run: Run, foe: Foe): void {
  const { brain } = foe.warden!;
  const previous = brain.move;
  brain.next();
  begin(run, foe, previous);
}

/**
 * Off its ledge or somewhere it cannot get out of: back to its Posąg as a harmless bat, seen all the way, onto ground
 * that is shown and that nobody stands on. Its pattern goes on from a rest, so it does not land in the middle of an attack.
 */
function backToStatue(run: Run, foe: Foe): void {
  const { body } = foe;
  const { clear, least } = WARDEN_RULES.back;
  const home = run.statue ?? run.ways.landings[0]!;
  const free = (point: { x: number; y: number }): boolean =>
    run.players.every((player) => !isStanding(player) || Math.hypot(player.mover.body.x - point.x, player.mover.body.y - point.y) >= clear);
  const byHome = (point: { x: number; y: number }): number => Math.hypot(point.x - home.x, point.y - home.y);
  const { ledge } = foe.warden!;
  const landings = run.ways.landings.filter(({ x, y }) => !ledge || (y === ledge.y && x >= ledge.left && x <= ledge.right));
  const place = free(home) ? home : (landings.sort((a, b) => byHome(a) - byHome(b)).find(free) ?? home);
  const from = { x: body.x, y: Math.min(body.y, run.ways.grid.height) };
  const distance = Math.hypot(place.x - from.x, place.y - from.y);
  foe.flight = { fromX: from.x, fromY: from.y, toX: place.x, toY: place.y, time: 0, length: Math.max(least, (distance / WAVE_TRAITS.batSpeed) * 1000) };
  Object.assign(body, { x: from.x, y: from.y, velocityX: 0, velocityY: 0, allowGravity: false });
  Object.assign(foe, { leap: null, edge: null, gather: null, mark: null, stuckLeft: WAVES.stuck, anchorX: place.x, anchorY: place.y });
  const warden = foe.warden!;
  for (let beat = 0; beat < warden.brain.pattern.length && warden.brain.move !== 'rest'; beat++) warden.brain.next();
}

/** Beaten: its helpers go, the sack of the Poborca is emptied, everybody standing is paid. */
export function wardenBeaten(run: Run, foe: Foe, by: number | null): void {
  const { id, stolen } = foe.warden!;
  run.events.push({ type: 'beaten', warden: id, by });
  if (!run.met.includes(id)) run.met.push(id);
  run.players.forEach((player, index) => {
    const brushes = stolen[index]!;
    if (brushes > 0 && player.left === null) {
      player.brushes += brushes;
      run.events.push({ type: 'repaid', player: index, brushes });
    }
    if (isStanding(player)) pay(player, priceNow(WARDEN_RULES.pay, difficultyOf(run)));
  });
  if (run.foes.some(({ warden }) => warden !== null)) return;
  for (const helper of run.foes.filter(({ called }) => called)) removeFoe(run, helper);
}

/** A thing of a Rare quality or better for each of them, in front of the Posąg. */
export function rewardTeam(run: Run): void {
  const { statue, players } = run;
  if (!statue) return;
  const here = players.filter(({ left }) => left === null);
  here.forEach((player, at) => {
    const quality = rollWeighted<Quality>(run.dice, CHESTS.odds.large) ?? 'rare';
    dropLoot(run, drawLoot(run.dice, quality, tasteOf(player)), statue.x + (at - (here.length - 1) / 2) * TILE * 1.5, statue.y);
  });
}

import { BOSS, BREATH, CLERK_VAMPIRE, HEROINE, MATCH, STOMP, TILE, WAVES, WAVE_REWARDS, WAVE_TRAITS, WAVE_VAMPIRES } from '../config/gameplay.ts';
import { BreathController } from '../core/breath.ts';
import { boxAt, isStomp, overlaps, type Box } from '../core/box.ts';
import { NavGraph, VAMPIRE_REACH } from '../district/navigation.ts';
import { DISTRICT_OBJECTS, type District, type EntryObject } from '../district/types.ts';
import { blockTile, districtGrid, greyBlocks, ZoneLayout } from '../district/zones.ts';
import { bodyBox } from './body.ts';
import type { TileGrid } from './grid.ts';
import { PathField, segmentOf } from './paths.ts';
import { bounceOffHeads, bouncePlayer, createPlayer, NO_INPUT, reaches, stepCharacter, type Character, type PlayerInput, type PlayerState } from './player.ts';
import type { Signal } from './signals.ts';
import { createDice, roll, rollBetween, rollWeighted, shuffle, type Dice } from './random.ts';
import { createVampire, hitVampire, isAwake, isFlier, lightSpot, scareVampire, stepVampire, type Chase, type WaveVampire, type WaveVampireType } from './vampire.ts';
import { waveAt, waveSize, type WaveDefinition, type WaveSize } from './waves.ts';

export type MatchPhase = 'countdown' | 'break' | 'wave' | 'over';
export type { PlayerState };

export interface MatchPlayer extends Character {
  nick: string;
  hearts: number;
  maxHearts: number;
  maxGarlic: number;
  invulnerableLeft: number;
  /** Half her ping, in steps: the breath hits vampires where she saw them (§11.1). */
  lag: number;
  /** Time left for a Wskrzeszenie. */
  downedLeft: number;
  ready: boolean;
  brushes: number;
  kills: number;
  downs: number;
  revives: number;
  /** Cebule: at most one (§3.4). */
  onions: number;
  /** Down with a Cebula: she stands up by herself after this. */
  onionLeft: number;
  /** Her Wskrzeszenie, 0 to 1, while she is down. */
  revive: number;
  /** The fallen player she is reviving. */
  reviving: number | null;
  /** Hit while reviving: she must let go of Interakcja first. */
  reviveBlocked: boolean;
  /** How fast she revives; Szybkie ręce double it. */
  reviveRate: number;
  /** Frames of her last Pingi and emotki. */
  signals: number[];
  /** Feet at the bottom of the previous step, for stomps. */
  previousBottom: number;
  /** An Oświetleniowiec's light took her Czosnek: not again for a while. */
  drainedLeft: number;
  /** Punkt startu. */
  startX: number;
  startY: number;
}

export type MatchEvent =
  | { type: 'phase'; phase: MatchPhase; wave: number }
  | { type: 'spawned'; id: number; vampire: WaveVampireType }
  | { type: 'defeated'; id: number; by: number | null; brushes: number; points: number }
  | { type: 'armour'; id: number }
  | { type: 'hurt'; player: number; lost: 'garlic' | 'heart' }
  | { type: 'drained'; player: number }
  | { type: 'thrown'; id: number }
  | { type: 'downed'; player: number }
  | { type: 'out'; player: number }
  | { type: 'up'; player: number }
  | { type: 'onion'; player: number }
  | { type: 'revived'; player: number; by: number[] }
  | { type: 'boost'; player: number }
  | ({ type: 'signal'; player: number; x: number; y: number } & Signal)
  | { type: 'breath'; player: number }
  | { type: 'jump'; player: number; air: boolean }
  | { type: 'dash'; player: number }
  | { type: 'stomp'; player: number }
  | { type: 'broken'; blocks: string[] }
  | { type: 'opened'; zone: string; name: string }
  | { type: 'cleared'; wave: number; points: number; flawless: boolean }
  | { type: 'over'; wave: number; points: number; time: number };

/** Something a player asks for besides moving. */
export type MatchCommand = { player: number; type: 'ready' } | ({ player: number; type: 'signal' } & Signal);

interface Entry {
  object: EntryObject;
  zone: string | null;
}

/** A folder an Urzędnik threw. */
export interface Folder {
  id: number;
  /** The Urzędnik's: its folders go with it. */
  owner: number;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
}

const folderBox = ({ x, y }: Folder): Box => boxAt(x, y + 5, 10, 10);

/** A whole Mecz of Fale. Everything in it follows from the seed and the inputs. */
export interface Match {
  district: District;
  layout: ZoneLayout;
  definitions: readonly WaveDefinition[];
  dice: Dice;
  frame: number;
  phase: MatchPhase;
  phaseLeft: number;
  /** The Fala going on, or the last one, in a Przerwa. */
  wave: number;
  size: WaveSize | null;
  /** Vampires of the Fala still to come out. */
  queue: WaveVampireType[];
  spawnLeft: number;
  broken: Set<string>;
  open: Set<string>;
  grid: TileGrid;
  graph: NavGraph;
  entries: Entry[];
  /** Punkty lądowania with their Strefa. */
  landings: { x: number; y: number; zone: string | null }[];
  turpentine: Box[];
  folders: Folder[];
  players: MatchPlayer[];
  vampires: WaveVampire[];
  nextId: number;
  fields: (PathField | null)[];
  fieldsLeft: number;
  /** Where the vampires were in the last steps, newest last: for the breath of a player with a ping (§11.1). */
  history: { id: number; box: Box }[][];
  points: number;
  /** Powalenia in this Fala: none gives more Punkty. */
  waveDowns: number;
  /** Played time, and the time when the last Fala was beaten: the Ranking's tie-break. */
  time: number;
  rankedTime: number;
  /** What happened in the last step. */
  events: MatchEvent[];
}

export interface MatchOptions {
  district: District;
  waves: readonly WaveDefinition[];
  seed: number;
  nicks: string[];
}

export function createMatch({ district, waves, seed, nicks }: MatchOptions): Match {
  const layout = new ZoneLayout(district);
  const broken = new Set<string>();
  const grid = districtGrid(district, broken);
  const starts = district.objects.filter(({ type }) => type === 'start').sort((a, b) => a.x - b.x);
  const players = nicks.map((nick, index): MatchPlayer => {
    const { x, y } = starts[index % starts.length]!;
    return {
      nick,
      mover: createPlayer(x, y),
      state: 'standing',
      hearts: WAVES.hearts,
      maxHearts: WAVES.hearts,
      garlic: WAVES.garlic,
      maxGarlic: 1,
      breath: new BreathController(),
      invulnerableLeft: 0,
      lag: 0,
      thrownLeft: 0,
      downedLeft: 0,
      ready: false,
      brushes: 0,
      kills: 0,
      downs: 0,
      revives: 0,
      onions: 0,
      onionLeft: 0,
      revive: 0,
      reviving: null,
      reviveBlocked: false,
      reviveRate: 1,
      signals: [],
      previousBottom: y,
      drainedLeft: 0,
      startX: x,
      startY: y,
    };
  });
  const { width, height } = DISTRICT_OBJECTS.turpentine;
  return {
    district,
    layout,
    definitions: waves,
    dice: createDice(seed),
    frame: 0,
    phase: 'countdown',
    phaseLeft: WAVES.countdown,
    wave: 0,
    size: null,
    queue: [],
    spawnLeft: 0,
    broken,
    open: layout.openZones(broken),
    grid,
    graph: new NavGraph(grid, VAMPIRE_REACH),
    entries: district.objects
      .filter((object): object is EntryObject => object.type === 'entry')
      .map((object) => ({ object, zone: layout.zoneOf(object) })),
    landings: district.objects.filter(({ type }) => type === 'landing').map((object) => ({ x: object.x, y: object.y, zone: layout.zoneOf(object) })),
    turpentine: district.objects.filter(({ type }) => type === 'turpentine').map(({ x, y }) => boxAt(x, y, width, height)),
    folders: [],
    players,
    vampires: [],
    nextId: 1,
    fields: players.map(() => null),
    fieldsLeft: 0,
    history: [],
    points: 0,
    waveDowns: 0,
    time: 0,
    rankedTime: 0,
    events: [],
  };
}

const isStanding = (player: MatchPlayer): boolean => player.state === 'standing';
const overlapsSpot = (spot: Box | null, box: Box): boolean => spot !== null && overlaps(spot, box);
const feetOf = ({ mover: { body } }: MatchPlayer): { x: number; y: number } => ({ x: body.x, y: body.y });

/** Vampires of the Fala still to come or still about. */
export const vampiresLeft = (match: Match): number => match.queue.length + match.vampires.length;

function setPhase(match: Match, phase: MatchPhase, left: number): void {
  match.phase = phase;
  match.phaseLeft = left;
  match.events.push({ type: 'phase', phase, wave: match.wave });
}

/** The Fala's vampires in a random order: the guaranteed ones and the rest drawn by weight; a boss first. */
function roster(match: Match, wave: WaveDefinition, size: WaveSize): WaveVampireType[] {
  const queue: WaveVampireType[] = [];
  for (const [type, count] of Object.entries(wave.guaranteed ?? {}) as [WaveVampireType, number][]) {
    for (let at = 0; at < count && queue.length < size.count; at++) queue.push(type);
  }
  while (queue.length < size.count) queue.push(rollWeighted(match.dice, wave.types) ?? 'vampling');
  shuffle(match.dice, queue);
  return wave.boss ? ['boss', ...queue] : queue;
}

function startWave(match: Match): void {
  match.wave++;
  const wave = waveAt(match.definitions, match.wave);
  match.size = waveSize(wave, match.players.length);
  match.queue = roster(match, wave, match.size);
  match.spawnLeft = WAVES.emerge;
  match.waveDowns = 0;
  for (const player of match.players) player.ready = false;
  setPhase(match, 'wave', 0);
}

/** Przerwa: the fallen stand up, the gone come back to their Punkt startu, everyone gets a heart. (§1) */
function startBreak(match: Match, length: number): void {
  match.players.forEach((player, index) => {
    player.ready = false;
    if (player.state === 'downed') {
      standUp(player, 1);
      match.events.push({ type: 'up', player: index });
    } else if (player.state === 'out') {
      player.state = 'standing';
      player.hearts = player.maxHearts;
      player.garlic = 0;
      player.mover = createPlayer(player.startX, player.startY);
      player.previousBottom = player.startY;
      match.events.push({ type: 'up', player: index });
    } else {
      player.hearts = Math.min(player.maxHearts, player.hearts + 1);
    }
  });
  setPhase(match, 'break', length);
}

const distanceToPlayers = (match: Match, { x, y }: EntryObject): number =>
  Math.min(...match.players.filter(isStanding).map((player) => Math.hypot(player.mover.body.x - x, player.mover.body.y - y)));

/** A Punkt wejścia of an open Strefa for this type, away from the players; the farthest when all are near. (§5.4) */
function chooseEntry(match: Match, type: WaveVampireType): EntryObject | null {
  const open = match.entries.filter(({ zone }) => zone !== null && match.open.has(zone));
  const fitting = open.filter(({ object }) => type === 'boss' ? !object.types : !object.types || object.types.includes(type));
  const usable = (fitting.length > 0 ? fitting : open).map(({ object }) => object);
  if (usable.length === 0) return null;
  const far = usable.filter((object) => distanceToPlayers(match, object) >= WAVES.entryGap * TILE);
  if (far.length > 0) return far[Math.floor(roll(match.dice) * far.length)]!;
  return usable.reduce((best, object) => (distanceToPlayers(match, object) > distanceToPlayers(match, best) ? object : best));
}

function spawn(match: Match): void {
  const size = match.size!;
  if (match.queue.length === 0 || match.vampires.length >= size.maxAlive) return;
  match.spawnLeft -= MATCH.stepMs;
  if (match.spawnLeft > 0) return;
  const type = match.queue[0]!;
  const arena = type === 'boss' ? match.district.objects.find((object) => object.type === 'bossArena') : undefined;
  const place = arena ?? chooseEntry(match, type);
  if (!place) return;
  match.queue.shift();
  const wave = waveAt(match.definitions, match.wave);
  match.spawnLeft = rollBetween(match.dice, wave.spawnEvery) * 1000;
  const hits = type === 'boss' ? Math.round(BOSS.hits * size.bossHits) : undefined;
  const vampire = createVampire(match.nextId++, type, place.x, place.y, size.speed, roll(match.dice) * WAVES.retarget, hits);
  if (type === 'boss') vampire.boss = wave.boss;
  match.vampires.push(vampire);
  match.events.push({ type: 'spawned', id: vampire.id, vampire: type });
}

/** Where the breath of a player reaches now; walls stop it. */
export function breathArea(match: Match, player: MatchPlayer): Box | null {
  if (!player.breath.active) return null;
  const { body, facing } = player.mover;
  const mouthX = body.x + facing * 6;
  const mouthY = body.y - BREATH.mouth;
  const row = Math.floor(mouthY / TILE);
  let reach: number = BREATH.reach;
  for (let distance = 0; distance < BREATH.reach; distance++) {
    if (match.grid.isSolid(Math.floor((mouthX + facing * distance) / TILE), row)) {
      reach = Math.max(1, distance);
      break;
    }
  }
  return {
    left: facing > 0 ? mouthX : mouthX - reach,
    right: facing > 0 ? mouthX + reach : mouthX,
    top: mouthY - BREATH.height / 2,
    bottom: mouthY + BREATH.height / 2,
  };
}

function defeat(match: Match, vampire: WaveVampire, by: number | null): void {
  match.vampires.splice(match.vampires.indexOf(vampire), 1);
  match.folders = match.folders.filter(({ owner }) => owner !== vampire.id);
  const [brushes, points] = WAVE_REWARDS[vampire.type];
  const cycle = Math.max(1, Math.floor(match.wave / 10));
  if (vampire.type === 'boss') {
    for (const player of match.players) if (isStanding(player)) player.brushes += brushes;
    match.points += points * cycle;
  } else {
    if (by !== null) match.players[by]!.brushes += brushes;
    match.points += points;
  }
  if (by !== null) match.players[by]!.kills++;
  match.events.push({ type: 'defeated', id: vampire.id, by, brushes, points: vampire.type === 'boss' ? points * cycle : points });
}

function strike(match: Match, vampire: WaveVampire, kind: 'breath' | 'stomp', by: number): void {
  const result = hitVampire(vampire, kind);
  if (result === 'defeated') defeat(match, vampire, by);
  else if (result === 'armour') {
    match.events.push({ type: 'armour', id: vampire.id });
    scareVampire(vampire, match.players[by]!.mover.body.x);
  }
}

/** Up again after a Powalenie: these hearts, and a while nothing hurts her. */
function standUp(player: MatchPlayer, hearts: number): void {
  player.state = 'standing';
  player.hearts = hearts;
  player.invulnerableLeft = WAVES.upInvulnerable;
  player.revive = 0;
  player.onionLeft = 0;
  player.downedLeft = 0;
  player.reviving = null;
}

/** A vampire (`by`) or turpentine touched her. */
function hurt(match: Match, player: MatchPlayer, index: number, by: WaveVampire | null): void {
  if (player.invulnerableLeft > 0) return;
  player.invulnerableLeft = WAVES.invulnerable;
  // A hit stops her Wskrzeszenie of another (§3.3).
  if (player.reviving !== null) {
    player.reviving = null;
    player.reviveBlocked = true;
  }
  if (by) {
    const { body } = player.mover;
    const away = Math.sign(body.x - by.body.x) || -player.mover.facing;
    player.mover.dash.stop();
    body.allowGravity = true;
    body.velocityX = away * WAVES.knockback.x;
    body.velocityY = -WAVES.knockback.y;
    player.thrownLeft = WAVES.knockback.time;
    by.restLeft = WAVES.biteRest;
  }
  if (player.garlic > 0) {
    player.garlic--;
    match.events.push({ type: 'hurt', player: index, lost: 'garlic' });
    return;
  }
  player.hearts--;
  match.events.push({ type: 'hurt', player: index, lost: 'heart' });
  if (player.hearts > 0) return;
  player.state = 'downed';
  player.downedLeft = WAVES.downed;
  player.revive = 0;
  player.downs++;
  player.breath.reset();
  match.waveDowns++;
  match.events.push({ type: 'downed', player: index });
  if (player.onions > 0) {
    player.onions--;
    player.onionLeft = WAVES.onionDown;
    match.events.push({ type: 'onion', player: index });
  }
}

/** The nearest fallen player she can reach, by feet. */
function fallenNear(match: Match, reviver: MatchPlayer): number | null {
  let best: number | null = null;
  let bestDistance = Infinity;
  match.players.forEach((player, index) => {
    if (player === reviver || player.state !== 'downed') return;
    const { body } = player.mover;
    if (!reaches(reviver.mover.body, body)) return;
    const distance = Math.abs(body.x - reviver.mover.body.x);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/** Everyone holding Interakcja over a fallen player raises her, faster together (§3.3). */
function stepRevives(match: Match): void {
  match.players.forEach((fallen, index) => {
    if (fallen.state !== 'downed') return;
    const helpers = match.players.flatMap((player, at) => (player.state === 'standing' && player.reviving === index ? [at] : []));
    if (helpers.length === 0) {
      fallen.revive = 0;
      return;
    }
    // The fastest counts whole, everyone else half.
    const rates = helpers.map((at) => match.players[at]!.reviveRate).sort((a, b) => b - a);
    const tempo = rates[0]! + 0.5 * rates.slice(1).reduce((sum, rate) => sum + rate, 0);
    fallen.revive += (MATCH.stepMs / WAVES.revive) * tempo;
    // Steps of 1/60 s do not add up to 1 exactly.
    if (fallen.revive < 1 - 1e-9) return;
    standUp(fallen, 1);
    fallen.garlic = 0;
    for (const at of helpers) {
      const helper = match.players[at]!;
      helper.brushes += WAVE_REWARDS.revive[0];
      helper.revives++;
      helper.reviving = null;
    }
    match.points += WAVE_REWARDS.revive[1];
    match.events.push({ type: 'revived', player: index, by: helpers });
  });
}

/** The Zryw breaks every Szary blok it reaches in this step; the Strefy behind them open. */
function breakBlocks(match: Match, player: MatchPlayer): void {
  const { body, dash } = player.mover;
  if (!dash.active) return;
  const box = bodyBox(body);
  const reach = (HEROINE.dash.speed * MATCH.stepMs) / 1000 + 2;
  const ahead = { ...box, left: dash.direction < 0 ? box.left - reach : box.left, right: dash.direction > 0 ? box.right + reach : box.right };
  const hit = greyBlocks(match.district).filter((block) => {
    if (match.broken.has(block.id)) return false;
    const [column, row] = blockTile(block);
    return overlaps(ahead, { left: column * TILE, right: (column + 1) * TILE, top: row * TILE, bottom: (row + 1) * TILE });
  });
  if (hit.length === 0) return;
  for (const block of hit) {
    match.broken.add(block.id);
    match.grid.set(...blockTile(block), false);
  }
  match.events.push({ type: 'broken', blocks: hit.map(({ id }) => id) });
  const open = match.layout.openZones(match.broken);
  for (const zone of open) {
    if (!match.open.has(zone)) match.events.push({ type: 'opened', zone, name: match.layout.zone(zone)?.name ?? zone });
  }
  match.open = open;
  match.graph = new NavGraph(match.grid, VAMPIRE_REACH);
  match.fieldsLeft = 0;
  // Their edges belong to the old graph.
  for (const vampire of match.vampires) {
    vampire.edge = null;
    vampire.leap = null;
    vampire.body.allowGravity = !isFlier(vampire.type);
  }
}

function stepPlayers(match: Match, inputs: readonly PlayerInput[]): void {
  const frozen = match.phase === 'countdown' || match.phase === 'over';
  // Who revives whom, from where they stand before moving.
  match.players.forEach((player, index) => {
    const input = frozen ? NO_INPUT : (inputs[index] ?? NO_INPUT);
    if (!input.interact) player.reviveBlocked = false;
    player.reviving = isStanding(player) && input.interact && !player.reviveBlocked ? fallenNear(match, player) : null;
  });
  match.players.forEach((player, index) => {
    if (player.state === 'out') return;
    const input = frozen ? NO_INPUT : (inputs[index] ?? NO_INPUT);
    player.invulnerableLeft = Math.max(0, player.invulnerableLeft - MATCH.stepMs);
    player.previousBottom = player.mover.body.y;
    if (player.state === 'downed' && player.onionLeft > 0) {
      player.onionLeft -= MATCH.stepMs;
      if (player.onionLeft <= 0) {
        standUp(player, WAVES.onionHearts);
        match.events.push({ type: 'up', player: index });
      }
    } else if (player.state === 'downed') {
      player.downedLeft -= MATCH.stepMs;
      if (player.downedLeft <= 0) {
        player.state = 'out';
        player.revive = 0;
        match.events.push({ type: 'out', player: index });
        return;
      }
    }
    const moved = stepCharacter(player, input, match.grid, MATCH.stepMs, false, player.reviving !== null);
    if (player.state === 'downed') return;
    if (moved.breathed) match.events.push({ type: 'breath', player: index });
    if (moved.jumped) match.events.push({ type: 'jump', player: index, air: moved.jumped === 'air' });
    if (moved.dashed) match.events.push({ type: 'dash', player: index });
    breakBlocks(match, player);
  });
}

function stepVampires(match: Match): void {
  match.fieldsLeft -= MATCH.stepMs;
  if (match.fieldsLeft <= 0) {
    match.fieldsLeft = WAVES.retarget;
    match.fields = match.players.map((player) => {
      if (!isStanding(player)) return null;
      const segment = segmentOf(match.graph, player.mover.body);
      return segment ? new PathField(match.graph, segment, player.mover.body.x) : null;
    });
  }
  const chase: Chase = {
    graph: match.graph,
    grid: match.grid,
    targets: match.players.map((player) => (isStanding(player) ? feetOf(player) : null)),
    fields: match.fields,
    landings: match.landings.filter(({ zone }) => zone !== null && match.open.has(zone)),
    dice: match.dice,
  };
  for (const vampire of [...match.vampires]) {
    const going = stepVampire(vampire, chase, MATCH.stepMs);
    if (vampire.throwAt) {
      throwFolder(match, vampire, vampire.throwAt);
      vampire.throwAt = null;
    }
    if (going) continue;
    // Stuck: back to the queue, to come out somewhere else.
    match.vampires.splice(match.vampires.indexOf(vampire), 1);
    match.folders = match.folders.filter(({ owner }) => owner !== vampire.id);
    match.queue.push(vampire.type);
  }
  stepFolders(match);
  match.history.push(match.vampires.map((vampire) => ({ id: vampire.id, box: bodyBox(vampire.body) })));
  if (match.history.length > MAX_LAG + 1) match.history.shift();
}

/** The most a breath is judged in the past: 150 ms. */
export const MAX_LAG = Math.round(150 / MATCH.stepMs);

/** Where a player `lag` steps behind saw this vampire. */
function seenBox(match: Match, vampire: WaveVampire, lag: number): Box {
  if (lag <= 0) return bodyBox(vampire.body);
  const past = match.history[match.history.length - 1 - Math.min(lag, MAX_LAG)];
  return past?.find(({ id }) => id === vampire.id)?.box ?? bodyBox(vampire.body);
}

/** Over an arc that ends where the player was, like the folders of Rozdział I. */
function throwFolder(match: Match, vampire: WaveVampire, to: { x: number; y: number }): void {
  const x = vampire.body.x;
  const y = vampire.body.y - CLERK_VAMPIRE.hand;
  const time = CLERK_VAMPIRE.folderTime;
  match.folders.push({
    id: match.nextId++,
    owner: vampire.id,
    x,
    y,
    velocityX: (to.x - x) / time,
    velocityY: (to.y - y) / time - (BOSS.folderGravity * time) / 2,
  });
  match.events.push({ type: 'thrown', id: vampire.id });
}

function stepFolders(match: Match): void {
  const seconds = MATCH.stepMs / 1000;
  match.folders = match.folders.filter((folder) => {
    folder.velocityY += BOSS.folderGravity * seconds;
    folder.x += folder.velocityX * seconds;
    folder.y += folder.velocityY * seconds;
    return !match.grid.isSolid(Math.floor(folder.x / TILE), Math.floor((folder.y + 8) / TILE)) && folder.y < match.grid.height + TILE;
  });
}

function fight(match: Match): void {
  match.players.forEach((player, index) => {
    if (!isStanding(player)) return;
    const area = breathArea(match, player);
    if (area) match.folders = match.folders.filter((folder) => !overlaps(folderBox(folder), area));
    if (area) {
      const { facing } = player.mover;
      const near = { ...area, left: area.left - (facing < 0 ? TILE : 0), right: area.right + (facing > 0 ? TILE : 0) };
      for (const vampire of [...match.vampires]) {
        const seen = seenBox(match, vampire, player.lag);
        if (overlaps(seen, area)) strike(match, vampire, 'breath', index);
        if (match.vampires.includes(vampire) && overlaps(seen, near)) scareVampire(vampire, player.mover.body.x);
      }
    }
    const heads = match.players.filter((other) => other !== player && isStanding(other)).map((other) => bodyBox(other.mover.body));
    if (bounceOffHeads(player.mover, player.previousBottom, heads) !== null) match.events.push({ type: 'boost', player: index });
    const box = bodyBox(player.mover.body);
    const stomped = match.vampires.filter(
      (vampire) => isAwake(vampire) && !WAVE_VAMPIRES[vampire.type].stompProof && isStomp(player.previousBottom, box, bodyBox(vampire.body)),
    );
    if (stomped.length > 0) {
      for (const vampire of stomped) strike(match, vampire, 'stomp', index);
      bouncePlayer(player.mover, player.mover.held.jump ? STOMP.highBounceSpeed : STOMP.bounceSpeed);
      match.events.push({ type: 'stomp', player: index });
      return;
    }
    player.drainedLeft = Math.max(0, player.drainedLeft - MATCH.stepMs);
    if (player.garlic > 0 && player.drainedLeft === 0 && match.vampires.some((vampire) => overlapsSpot(lightSpot(vampire), box))) {
      player.garlic--;
      player.drainedLeft = WAVE_TRAITS.light.drainRest;
      match.events.push({ type: 'drained', player: index });
    }
    const biter = match.vampires.find((vampire) => isAwake(vampire) && overlaps(bodyBox(vampire.body), box)) ?? null;
    const folder = match.folders.find((one) => overlaps(folderBox(one), box));
    if (folder && player.invulnerableLeft <= 0) match.folders.splice(match.folders.indexOf(folder), 1);
    if (biter || folder || match.turpentine.some((puddle) => overlaps(puddle, box))) hurt(match, player, index, biter);
  });
}

function endWave(match: Match): void {
  const flawless = match.waveDowns === 0;
  const points = Math.round(100 * match.wave * (flawless ? 1.5 : 1));
  match.points += points;
  for (const player of match.players) if (player.state !== 'out') player.brushes += 5 + match.wave;
  match.rankedTime = match.time;
  match.events.push({ type: 'cleared', wave: match.wave, points, flawless });
  startBreak(match, WAVES.break);
}

/** A Ping or an emotka, unless she has sent too many lately (§9). */
function signal(match: Match, index: number, given: Signal): void {
  const player = match.players[index]!;
  const { most, within } = WAVES.signals;
  player.signals = player.signals.filter((frame) => frame > match.frame - within / MATCH.stepMs);
  if (player.signals.length >= most) return;
  player.signals.push(match.frame);
  const { x, y } = player.mover.body;
  match.events.push({ type: 'signal', player: index, x, y, kind: given.kind, id: given.id } as MatchEvent);
}

/** One fixed step of the whole match: MATCH.stepMs long. */
export function stepMatch(match: Match, inputs: readonly PlayerInput[], commands: readonly MatchCommand[] = []): void {
  match.events = [];
  if (match.phase === 'over') return;
  match.frame++;
  if (match.phase !== 'countdown') match.time += MATCH.stepMs;
  for (const command of commands) {
    const player = match.players[command.player];
    if (!player) continue;
    if (command.type === 'ready' && match.phase === 'break') player.ready = true;
    else if (command.type === 'signal' && player.state !== 'out') signal(match, command.player, command);
  }

  match.phaseLeft -= MATCH.stepMs;
  if (match.phase === 'countdown' && match.phaseLeft <= 0) startBreak(match, WAVES.firstBreak);
  else if (match.phase === 'break' && (match.phaseLeft <= 0 || match.players.every((player) => player.ready))) startWave(match);

  stepPlayers(match, inputs);
  stepVampires(match);
  fight(match);
  stepRevives(match);
  if (match.phase === 'wave') {
    spawn(match);
    if (vampiresLeft(match) === 0) endWave(match);
  }
  // A Cebula will stand her up: not over yet.
  if (match.phase !== 'countdown' && !match.players.some((player) => isStanding(player) || player.onionLeft > 0)) {
    // Ranked by the last Fala beaten.
    const wave = match.phase === 'wave' ? match.wave - 1 : match.wave;
    setPhase(match, 'over', 0);
    match.events.push({ type: 'over', wave, points: match.points, time: match.rankedTime });
  }
}

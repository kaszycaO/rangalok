import { CLOUD, DIRECTOR, EXPEDITION, FIND_EFFECTS, RUN_MOTHER, RUN_STOMP } from '../../config/expedition.ts';
import { BOSS, BREATH, CLERK_VAMPIRE, DISCONNECT, HEROINE, LATE, MATCH, STOMP, TILE, WAVES, WAVE_VAMPIRES } from '../../config/gameplay.ts';
import { isStomp, overlaps, type Box } from '../../core/box.ts';
import { BreathController } from '../../core/breath.ts';
import type { Land } from '../../land/types.ts';
import { bodyBox } from '../body.ts';
import { LASTING, moveThreats, threatBox } from '../bossAttacks.ts';
import { DEFAULT_CLASS, statsOf, type ClassId } from '../classes.ts';
import { DEFAULT_JUNK, MAX_LAG } from '../match.ts';
import { PathField, segmentOf } from '../paths.ts';
import { fromStart, settle, waiting } from '../stays.ts';
import { bounceOffHeads, bouncePlayer, createPlayer, isGuarding, NO_INPUT, reaches, stepCharacter, type PlayerInput } from '../player.ts';
import { createDice, rollBetween, rollItem } from '../random.ts';
import { lightSpot, stepVampire, type Chase } from '../vampire.ts';
import { friendsNear, hurt, ignite, isLast, loseHearts, removeFoe, parry, standUp, stepEffects, strike } from './combat.ts';
import { createDirector, spawnFoe, stepDirector, isFull } from './director.ts';
import { foeBox, isActive, type Foe, type FoeType } from './foes.ts';
import { finishStatue, stepGates } from './gates.ts';
import { copiesOf, drawFind, drawQuality, drawStartingWeapon } from './finds.ts';
import { giveLoot, heldBy, interact, placeChests, refresh, rulesOf, tasteOf } from './loot.ts';
import { isMarket, openMarket, openStalls, trade } from './market.ts';
import { beginThrone, stepThrone } from './throne.ts';
import { difficultyOf, heal, isStanding, nearestPlayer, pay, team, thresholdAt, waysOf, type Run, type RunCommand, type GateKind, type RunPhase, type Traveller } from './state.ts';
import { appear, areSpikesOut, breathe, stepAround, stepPuddles, stepShots, stepVanish, stompDamage, useWeapon } from './weapons.ts';
import { isAway, isGuarded, rob, stepWarden } from './wardens.ts';

export interface RunOptions {
  lands: readonly Land[];
  seed: number;
  nicks: readonly string[];
  classes?: readonly ClassId[];
  /** For tests and trials: this Kraina first. */
  first?: string;
  /** Words for the Hazard. */
  junk?: readonly string[];
}

export function createRun({ lands, seed, nicks, classes = [], first, junk = DEFAULT_JUNK }: RunOptions): Run {
  const dice = createDice(seed);
  const land = lands.find(({ id }) => id === first) ?? drawLand(dice, lands, 0)!;
  const run: Run = {
    lands,
    land,
    ways: waysOf(land),
    dice,
    frame: 0,
    phase: 'countdown',
    phaseLeft: EXPEDITION.countdown,
    time: 0,
    completed: 0,
    reached: 0,
    threshold: 0,
    players: nicks.map((nick, index) => createTraveller(dice, nick, classes[index] ?? DEFAULT_CLASS)),
    foes: [],
    threats: [],
    shots: [],
    puddles: [],
    chests: [],
    drops: [],
    statue: null,
    gates: [],
    gateLeft: null,
    wardensLeft: [],
    sinceMarket: 0,
    met: [],
    robbed: false,
    grey: null,
    junk,
    won: false,
    director: createDirector(),
    nextId: 1,
    fields: nicks.map(() => null),
    fieldsLeft: 0,
    fieldNext: 0,
    history: [],
    beaten: 0,
    crew: nicks.length,
    events: [],
  };
  if (nicks.length === 1) run.players[0]!.onions = 1;
  enter(run, land);
  run.events = [];
  return run;
}

function createTraveller(dice: Run['dice'], nick: string, classId: ClassId): Traveller {
  const { hearts } = statsOf(classId);
  const [first, second] = rulesOf({ classId }).starts ?? ['breath', null];
  const player: Traveller = {
    nick,
    classId,
    mover: createPlayer(0, 0),
    state: 'standing',
    breath: new BreathController(BREATH.duration),
    garlic: 1,
    thrownLeft: 0,
    hasCloves: false,
    weapon: 'breath',
    cloveLeft: 0,
    arms: { slots: [first, second === 'random' ? drawStartingWeapon(dice) : second], active: 0, waits: [0, 0], cooldowns: [0, 0], blockedLeft: 0, disarmed: false, drift: 0, guardLeft: 0, guardWait: 0 },
    powers: { damage: 1, garlic: 1, plain: 1, stomp: 1, reach: 1, breathReach: 1, reviveRate: 1, regen: 1, pay: 1, chili: 0, garland: 0, push: 0, reek: 0, slayer: 1, mask: false, series: 0, longer: 1, tooth: 0, dear: 1, pull: 1, feet: 1, oil: 0, plunge: 0, shove: 0 },
    hearts,
    maxHearts: hearts,
    invulnerableLeft: 0,
    lag: 0,
    regenLeft: EXPEDITION.regen,
    downedLeft: 0,
    revive: 0,
    reviving: null,
    reviveBlocked: false,
    brushes: 0,
    earned: 0,
    kills: 0,
    spiked: 0,
    downs: 0,
    revives: 0,
    onions: 0,
    onionLeft: 0,
    awayLeft: 0,
    ...fromStart(),
    fallen: false,
    beatenBefore: 0,
    metBefore: 0,
    previousBottom: 0,
    safeX: 0,
    safeY: 0,
    finds: {},
    curses: {},
    attacks: 0,
    goldenBreath: false,
    goldenSmoke: false,
    smokeLeft: 0,
    warmth: 0,
    encore: 0,
    cut: null,
    scorched: [],
    shieldLeft: 0,
    plateUsed: 0,
    fallFrom: 0,
    coupons: { common: 0, rare: 0, epic: 0, legendary: 0 },
    vanishLeft: 0,
    vanishCooldown: 0,
    ghostLeft: 0,
    stock: { cards: [], weapons: [], rerolls: 0, gambles: 0 },
    greyLeft: 0,
    vote: null,
    dealt: {},
    hidden: false,
    signals: [],
  };
  refresh(player);
  return player;
}

/** One of the Krainy of the next Etap. */
function drawLand(dice: Run['dice'], lands: readonly Land[], completed: number): Land | undefined {
  const stage = (completed % EXPEDITION.stages) + 1;
  const fitting = lands.filter((land) => land.stage === stage);
  return rollItem(dice, fitting.length > 0 ? fitting : lands.filter(({ stage: at }) => typeof at === 'number'));
}

/** On the ground at a place, with nothing going on. */
function putAt(player: Traveller, x: number, y: number): void {
  const { held } = player.mover;
  player.mover = createPlayer(x, y);
  // A button held through the Brama is not pressed again.
  player.mover.held = held;
  Object.assign(player, { previousBottom: y, fallFrom: y, safeX: x, safeY: y, thrownLeft: 0, reviving: null, revive: 0, smokeLeft: 0, cut: null, vanishLeft: 0, hidden: false, vote: null });
  player.arms.drift = 0;
  player.breath.reset();
  refresh(player);
}

/** Everybody into a Kraina, at one of its starts; what was in the last one is gone. */
function enter(run: Run, land: Land): void {
  run.land = land;
  run.ways = waysOf(land);
  run.foes = [];
  run.threats = [];
  run.shots = [];
  run.puddles = [];
  run.drops = [];
  run.gates = [];
  run.gateLeft = null;
  run.history = [];
  run.fields = run.players.map(() => null);
  run.fieldsLeft = 0;
  run.fieldNext = 0;
  run.director = createDirector();
  const start = rollItem(run.dice, land.objects.filter(({ type }) => type === 'start'))!;
  run.players.forEach((player, index) => {
    const x = start.x + (index - (run.players.length - 1) / 2) * 12;
    putAt(player, x, start.y);
    player.plateUsed = 0;
    player.fallen = false;
    if (player.left !== null) return;
    if (player.state !== 'standing') {
      standUp(player, Math.ceil(player.maxHearts / 2));
      run.events.push({ type: 'up', player: index });
    }
    player.invulnerableLeft = WAVES.upInvulnerable;
  });
  const statue = rollItem(run.dice, land.objects.filter((object) => object.type === 'statue' && Math.hypot(object.x - start.x, object.y - start.y) > EXPEDITION.statueGap)) ?? land.objects.find(({ type }) => type === 'statue');
  run.statue = statue ? { x: statue.x, y: statue.y, state: 'idle' } : null;
  run.chests = [];
  run.grey = null;
  if (land.stage === 'market') openMarket(run);
  else if (land.stage === 'throne') beginThrone(run);
  else placeChests(run, [start, ...(statue ? [statue] : [])]);
  run.events.push({ type: 'land', id: land.id });
}

/** Through a Brama: to the Nocny targ, to Rani Izabela, or to the next Kraina of the Pętla. */
export function travel(run: Run, kind: GateKind = 'onward'): void {
  if (run.land.stage !== 'market') {
    run.completed++;
    run.reached = run.time;
  }
  const special = kind === 'onward' ? undefined : run.lands.find(({ stage }) => stage === kind);
  enter(run, special ?? drawLand(run.dice, run.lands, run.completed)!);
}

function setPhase(run: Run, phase: RunPhase): void {
  run.phase = phase;
  run.events.push({ type: 'phase', phase });
}

function presence(run: Run, index: number, what: 'away' | 'back' | 'quit', keep: number = DISCONNECT.back): void {
  const player = run.players[index]!;
  if (player.arriving) {
    // Nobody misses her yet: only whether she will come in.
    if (what === 'quit') leave(run, index);
    else player.awayLeft = what === 'away' ? player.awayLeft || keep : 0;
    return;
  }
  if (player.left !== null) return;
  if (what === 'quit') leave(run, index);
  else if (what === 'away' && player.awayLeft === 0) {
    player.awayLeft = keep;
    player.reviving = null;
    player.revive = 0;
    run.events.push({ type: 'away', player: index });
  } else if (what === 'back' && player.awayLeft > 0) {
    player.awayLeft = 0;
    player.invulnerableLeft = Math.max(player.invulnerableLeft, DISCONNECT.safe);
    run.events.push({ type: 'back', player: index });
  }
}

function leave(run: Run, index: number): void {
  const player = run.players[index]!;
  if (player.arriving) {
    Object.assign(player, { arriving: false, awayLeft: 0 });
    run.events.push({ type: 'gone', player: index });
    return;
  }
  Object.assign(player, { left: run.completed, fallen: player.state !== 'standing', state: 'out', awayLeft: 0, brushes: 0, reviving: null, revive: 0, onionLeft: 0 });
  run.events.push({ type: 'gone', player: index });
}

/** Where the team is: at one of them on her feet, else at any, else at a start. */
function besideTeam(run: Run): { x: number; y: number } {
  const here = run.players.filter(({ left }) => left === null);
  const mate = here.find(isStanding) ?? here[0];
  if (mate) return { x: mate.safeX, y: mate.safeY };
  const { x, y } = run.land.objects.find(({ type }) => type === 'start')!;
  return { x, y };
}

/** One more player for a Wyprawa that goes on: she is with the team from the next step. Her place is the last of `players`. */
export function admit(run: Run, nick: string, classId: ClassId): void {
  const player = Object.assign(createTraveller(run.dice, nick, classId), waiting(run.completed), { state: 'out' as const });
  const { x, y } = besideTeam(run);
  putAt(player, x, y);
  run.players.push(player);
  run.fields.push(null);
}

/** One who had left for good comes back to her place, with what she had; one who left fallen waits for the next Kraina. */
export function readmit(run: Run, index: number): void {
  const player = run.players[index]!;
  if (player.left === null) return;
  player.arriving = true;
  player.awayLeft = 0;
}

/** Beside the team, with Znaleziska up to a part of what the others hold on average. */
function arrive(run: Run, index: number): void {
  const player = run.players[index]!;
  const mates = run.players.filter(({ left }) => left === null);
  const { x, y } = besideTeam(run);
  if (settle(player, run.completed)) {
    player.beatenBefore = run.beaten;
    player.metBefore = run.met.length;
    if (isMarket(run)) openStalls(run, player);
  }
  player.state = 'standing';
  player.hearts = player.hearts > 0 ? player.hearts : Math.ceil(player.maxHearts / 2);
  putAt(player, x, y);
  player.invulnerableLeft = WAVES.upInvulnerable;
  const wanted = mates.length === 0 ? 0 : Math.round((LATE.share * mates.reduce((sum, mate) => sum + heldBy(mate), 0)) / mates.length);
  let given = 0;
  // Given, not picked up: nothing is said of each of them.
  const { events } = run;
  run.events = [];
  for (let left = wanted - heldBy(player); left > 0; left--) {
    const find = drawFind(run.dice, drawQuality(run.dice, 'small', rulesOf(player).luck), tasteOf(player, team(run) === 1));
    if (find === null) break;
    giveLoot(run, index, find);
    given++;
  }
  run.events = events;
  run.crew = Math.max(run.crew, mates.length + 1);
  run.events.push({ type: 'joined', player: index, finds: given });
}

function signal(run: Run, index: number, given: Extract<RunCommand, { type: 'signal' }>): void {
  const player = run.players[index]!;
  if (player.state === 'out') return;
  const { most, within } = WAVES.signals;
  player.signals = player.signals.filter((frame) => frame > run.frame - within / MATCH.stepMs);
  if (player.signals.length >= most) return;
  player.signals.push(run.frame);
  const { x, y } = player.mover.body;
  run.events.push({ type: 'signal', player: index, x, y, kind: given.kind, id: given.id } as Run['events'][number]);
}

/** The nearest fallen player she can reach. */
function fallenNear(run: Run, reviver: Traveller): number | null {
  let best: number | null = null;
  let bestDistance = Infinity;
  run.players.forEach((player, index) => {
    if (player === reviver || player.state !== 'downed' || player.awayLeft > 0 || !reaches(reviver.mover.body, player.mover.body)) return;
    const distance = Math.abs(player.mover.body.x - reviver.mover.body.x);
    if (distance >= bestDistance) return;
    best = index;
    bestDistance = distance;
  });
  return best;
}

/** Ground under her and a tile to both sides: a fall puts her back here. */
function keepSafePlace(run: Run, player: Traveller): void {
  const { body } = player.mover;
  if (!body.blocked.down || run.frame % 6 !== 0) return;
  const row = Math.round(body.y / TILE);
  const column = Math.floor(body.x / TILE);
  for (let at = column - 1; at <= column + 1; at++) if (!run.ways.grid.isSolid(at, row) || run.ways.grid.isSolid(at, row - 1)) return;
  player.safeX = body.x;
  player.safeY = body.y;
}

/** Out of the Kraina, which none in the game allows: a heart, and back to the last good place. A fallen one is only put back. */
function catchFall(run: Run, player: Traveller, index: number): void {
  if (player.mover.body.y - player.mover.body.height < run.ways.grid.height) return;
  const { held } = player.mover;
  player.mover = createPlayer(player.safeX, player.safeY);
  player.mover.held = held;
  player.previousBottom = player.safeY;
  player.fallFrom = player.safeY;
  player.thrownLeft = 0;
  refresh(player);
  run.events.push({ type: 'fell', player: index });
  // Safe just after a hit or another fall: running on into the same place must not cost everything at once.
  if (player.state !== 'standing' || player.invulnerableLeft > 0) return;
  loseHearts(run, player, index, 'fall');
  player.invulnerableLeft = EXPEDITION.fallSafe;
}

function stepPlayers(run: Run, inputs: readonly PlayerInput[]): void {
  const frozen = run.phase !== 'play';
  const inputOf = (index: number): PlayerInput => (frozen ? NO_INPUT : (inputs[index] ?? NO_INPUT));
  run.players.forEach((player, index) => {
    const input = inputOf(index);
    if (!input.interact) player.reviveBlocked = false;
    player.reviving = isStanding(player) && input.interact && !player.reviveBlocked ? fallenNear(run, player) : null;
  });
  run.players.forEach((player, index) => {
    if (player.state === 'out' || player.awayLeft > 0) return;
    player.invulnerableLeft = Math.max(0, player.invulnerableLeft - MATCH.stepMs);
    player.previousBottom = player.mover.body.y;
    if (player.state === 'downed' && !stepDowned(run, player, index)) return;
    const input = inputOf(index);
    const pressed = (key: 'vanish' | 'interact'): boolean => Boolean(input[key]) && !player.mover.held[key];
    stepVanish(run, player, index, pressed('vanish'));
    if (pressed('interact') && isStanding(player) && player.reviving === null) interact(run, index);
    if (player.mover.body.blocked.down) player.fallFrom = player.mover.body.y;
    const moved = stepCharacter(player, input, run.ways.grid, MATCH.stepMs, false, player.reviving !== null);
    // Rising she falls from nowhere yet.
    if (player.mover.body.velocityY < 0) player.fallFrom = player.mover.body.y;
    catchFall(run, player, index);
    if (player.state !== 'standing') return;
    if (moved.jumped) run.events.push({ type: 'jump', player: index, air: moved.jumped === 'air' });
    if (moved.dashed) {
      player.scorched = [];
      run.events.push({ type: 'dash', player: index });
    }
    if (moved.used) useWeapon(run, player, index, moved.used);
    if (moved.used || moved.dashed) appear(run, player, index);
    stepAround(run, player, index);
    player.shieldLeft = Math.max(0, player.shieldLeft - MATCH.stepMs);
    keepSafePlace(run, player);
    if (isMarket(run)) return;
    if (player.hearts >= player.maxHearts) player.regenLeft = EXPEDITION.regen;
    else {
      const { blanket } = FIND_EFFECTS;
      const warm = Math.max(0, ...friendsNear(run, player, blanket.reach).map((friend) => copiesOf(friend.finds, 'blanket')));
      player.regenLeft -= MATCH.stepMs * player.powers.regen * (1 + blanket.regen * warm);
      if (player.regenLeft <= 0) {
        player.regenLeft = EXPEDITION.regen;
        heal(run, index, 1);
      }
    }
  });
}

/** False when her time has run out: Wyłączona until the next Kraina. */
function stepDowned(run: Run, player: Traveller, index: number): boolean {
  if (player.onionLeft > 0) {
    player.onionLeft -= MATCH.stepMs;
    if (player.onionLeft > 0) return true;
    standUp(player, WAVES.onionHearts);
    run.events.push({ type: 'up', player: index });
    return true;
  }
  player.downedLeft -= MATCH.stepMs;
  if (player.downedLeft > 0) return true;
  player.state = 'out';
  player.revive = 0;
  run.events.push({ type: 'out', player: index });
  return false;
}

/** Everyone holding Interakcja over a fallen player raises her, faster together. */
function stepRevives(run: Run): void {
  run.players.forEach((fallen, index) => {
    if (fallen.state !== 'downed') return;
    const helpers = run.players.flatMap((player, at) => (isStanding(player) && player.reviving === index ? [at] : []));
    if (helpers.length === 0) {
      fallen.revive = 0;
      return;
    }
    const rateOf = (player: Traveller): number => player.powers.reviveRate * (isLast(run, player) ? 1 + FIND_EFFECTS.lastScene.revive * copiesOf(player.finds, 'lastScene') : 1);
    const rates = helpers.map((at) => rateOf(run.players[at]!)).sort((a, b) => b - a);
    fallen.revive += (MATCH.stepMs / WAVES.revive) * (rates[0]! + 0.5 * rates.slice(1).reduce((sum, rate) => sum + rate, 0));
    if (fallen.revive < 1 - 1e-9) return;
    standUp(fallen, 1);
    const angels = Math.max(...helpers.map((at) => copiesOf(run.players[at]!.finds, 'guardian')));
    if (angels > 0) {
      const { time, more } = FIND_EFFECTS.guardian;
      for (const safe of [fallen, ...helpers.map((at) => run.players[at]!)]) safe.invulnerableLeft = Math.max(safe.invulnerableLeft, time + more * (angels - 1));
    }
    for (const at of helpers) {
      pay(run.players[at]!, EXPEDITION.revivePay);
      run.players[at]!.revives++;
      run.players[at]!.reviving = null;
    }
    run.events.push({ type: 'revived', player: index, by: helpers });
  });
}

function chaseOf(run: Run): Chase {
  run.fieldsLeft -= MATCH.stepMs;
  if (run.fieldsLeft <= 0) {
    // One player at a time: four ways worked out in one step would be felt by every Mecz on the server.
    const { players } = run;
    run.fieldsLeft = WAVES.retarget / players.length;
    const index = run.fieldNext % players.length;
    run.fieldNext = index + 1;
    const player = players[index]!;
    const segment = isStanding(player) ? segmentOf(run.ways.graph, player.mover.body) : null;
    run.fields[index] = segment ? new PathField(run.ways.graph, segment, player.mover.body.x) : null;
  }
  return {
    graph: run.ways.graph,
    grid: run.ways.grid,
    targets: run.players.map((player) => (isStanding(player) && !player.hidden ? { x: player.mover.body.x, y: player.mover.body.y } : null)),
    fields: run.fields,
    landings: run.ways.landings,
    dice: run.dice,
    pull: run.players.map(({ powers }) => powers.pull),
  };
}

function stepMother(run: Run, mother: Foe): void {
  if (!isActive(mother)) return;
  mother.spawnLeft -= MATCH.stepMs;
  if (mother.spawnLeft > 0) return;
  mother.spawnLeft = rollBetween(run.dice, RUN_MOTHER.spawnEvery);
  if (isFull(run) || run.foes.filter(({ parent }) => parent === mother.id).length >= RUN_MOTHER.most) return;
  spawnFoe(run, 'vampling', { x: mother.body.x, y: mother.body.y }, [], 0).parent = mother.id;
}

/** Back to the Zarządca for its price: stuck, fallen out of the Kraina, or left far behind. */
function giveBack(run: Run, foe: Foe): void {
  run.director.points += foe.price;
  removeFoe(run, foe);
}

function stepFoes(run: Run): void {
  const chase = chaseOf(run);
  for (const { arms } of run.players) arms.drift = 0;
  for (const foe of [...run.foes]) {
    if (foe.life <= 0) continue;
    foe.stunLeft = Math.max(0, foe.stunLeft - MATCH.stepMs);
    if (foe.type === 'mother') stepMother(run, foe);
    if (foe.warden) {
      foe.speed = foe.pace * (foe.slowLeft > 0 ? CLOUD.slow : 1);
      foe.slowLeft = Math.max(0, foe.slowLeft - MATCH.stepMs);
      stepWarden(run, foe, chase);
      continue;
    }
    foe.slowLeft = Math.max(0, foe.slowLeft - MATCH.stepMs);
    foe.speed = foe.pace * (foe.slowLeft > 0 ? CLOUD.slow : 1);
    const going = stepVampire(foe, chase, MATCH.stepMs);
    if (foe.throwAt) {
      throwFolder(run, foe, foe.throwAt);
      foe.throwAt = null;
    }
    const { x, y } = foe.body;
    if (!going || y > run.ways.grid.height + 2 * TILE) {
      giveBack(run, foe);
      continue;
    }
    const near = nearestPlayer(run, x, y);
    foe.lostFor = near && near.distance > DIRECTOR.lost.distance ? foe.lostFor + MATCH.stepMs : 0;
    if (foe.lostFor > DIRECTOR.lost.after) giveBack(run, foe);
  }
  run.history.push(run.foes.map((foe) => ({ id: foe.id, box: foeBox(foe) })));
  if (run.history.length > MAX_LAG + 1) run.history.shift();
}

/** Over an arc that ends where the player was, as in Fale. */
function throwFolder(run: Run, foe: Foe, to: { x: number; y: number }): void {
  const { x } = foe.body;
  const y = foe.body.y - CLERK_VAMPIRE.hand;
  const time = CLERK_VAMPIRE.folderTime;
  run.threats.push({
    id: run.nextId++,
    kind: 'folder',
    owner: foe.id,
    source: 'folder',
    x,
    y,
    velocityX: (to.x - x) / time,
    velocityY: (to.y - y) / time - (BOSS.folderGravity * time) / 2,
    gravity: BOSS.folderGravity,
    width: 10,
    height: 10,
    left: 6000,
    wait: 0,
  });
  run.events.push({ type: 'thrown', id: foe.id });
}

function stepThreats(run: Run): void {
  run.threats = moveThreats(run.threats, run.ways.grid, MATCH.stepMs, ({ x, y, height }) => run.events.push({ type: 'stamped', x: Math.round(x), y: Math.round(y + height / 2) }));
}

function fight(run: Run): void {
  run.players.forEach((player, index) => {
    if (!isStanding(player)) return;
    breathe(run, player, index);
    const heads = run.players.filter((other) => other !== player && isStanding(other)).map((other) => bodyBox(other.mover.body));
    if (bounceOffHeads(player.mover, player.previousBottom, heads) !== null) run.events.push({ type: 'boost', player: index });
    const box = bodyBox(player.mover.body);
    const { feet, plunge } = player.powers;
    const wider = (HEROINE.body.width * (feet - 1)) / 2;
    const soles = { ...box, left: box.left - wider, right: box.right + wider };
    const stomped = areSpikesOut(player) ? [] : run.foes.filter((foe) => isActive(foe) && !isAway(foe) && (plunge > 0 || !WAVE_VAMPIRES[foe.type].stompProof) && isStomp(player.previousBottom, soles, foeBox(foe)));
    if (stomped.length > 0) {
      const damage = stompDamage(player);
      for (const foe of stomped) {
        if (foe.stomped > run.frame) continue;
        foe.stomped = run.frame + RUN_STOMP.every / MATCH.stepMs;
        strike(run, foe, index, { damage, kind: 'stomp', with: 'stomp' });
      }
      bouncePlayer(player.mover, player.mover.held.jump ? STOMP.highBounceSpeed : STOMP.bounceSpeed);
      player.fallFrom = player.mover.body.y;
      appear(run, player, index);
      run.events.push({ type: 'stomp', player: index });
      return;
    }
    if (run.foes.some((foe) => foe.type === 'lightVampire' && isLit(foe, box))) {
      player.arms.blockedLeft = EXPEDITION.lightBlock;
    }
    const trail = player.mover.dash.active ? scorch(run, player, index, box) : false;
    if (isGuarding(player.arms)) parry(run, index, box);
    const biter = run.foes.find((foe) => isActive(foe) && foe.stunLeft === 0 && !(trail && foe.warden === null) && !isAway(foe) && overlaps(foeBox(foe), box));
    if (biter?.warden?.brain.move === 'sack') rob(run, biter, player, index);
    else if (biter) hurt(run, player, index, biter, biter.warden?.id ?? (biter.type as FoeType));
    const threat = run.threats.find((one) => one.wait === 0 && overlaps(threatBox(one), box));
    if (threat && hurt(run, player, index, null, threat.source) && !LASTING.has(threat.kind)) run.threats.splice(run.threats.indexOf(threat), 1);
  });
}

/** Ognisty ślad: a Zryw sets every vampire on the way on fire, once; false without it. */
function scorch(run: Run, player: Traveller, index: number, box: Box): boolean {
  const copies = copiesOf(player.finds, 'trail');
  if (copies === 0) return false;
  for (const foe of run.foes) {
    if (!isActive(foe) || isAway(foe) || isGuarded(foe) || player.scorched.includes(foe.id) || !overlaps(foeBox(foe), box)) continue;
    player.scorched.push(foe.id);
    for (let stack = 0; stack < copies * FIND_EFFECTS.trail; stack++) ignite(foe, index);
  }
  return true;
}

function isLit(foe: Foe, box: Box): boolean {
  const spot = lightSpot(foe);
  return spot !== null && overlaps(spot, box);
}

/** One fixed step of the whole Wyprawa: MATCH.stepMs long. */
export function stepRun(run: Run, inputs: readonly PlayerInput[], commands: readonly RunCommand[] = []): void {
  run.events = [];
  if (run.phase === 'over') return;
  run.frame++;
  for (const command of commands) {
    if (!run.players[command.player]) continue;
    if (command.type === 'signal') signal(run, command.player, command);
    else if (command.type === 'trade') trade(run, command.player, command);
    else if (command.type === 'away') presence(run, command.player, 'away', command.keep);
    else presence(run, command.player, command.type);
  }
  run.players.forEach((player, index) => {
    if (player.awayLeft === 0) return;
    player.awayLeft = Math.max(0, player.awayLeft - MATCH.stepMs);
    if (player.awayLeft === 0) leave(run, index);
  });
  run.players.forEach((player, index) => {
    if (player.arriving && player.awayLeft === 0 && !player.fallen) arrive(run, index);
  });
  // Everyone disconnected at once: the Kraina waits for them.
  if (run.players.every(({ left, awayLeft }) => left !== null || awayLeft > 0) && run.players.some(({ awayLeft }) => awayLeft > 0)) return;
  if (run.phase === 'countdown') {
    run.phaseLeft -= MATCH.stepMs;
    if (run.phaseLeft <= 0) setPhase(run, 'play');
  } else if (!isMarket(run)) {
    run.time += MATCH.stepMs;
    const threshold = thresholdAt(difficultyOf(run));
    if (threshold !== run.threshold) {
      run.threshold = threshold;
      run.events.push({ type: 'threshold', index: threshold });
    }
  }
  stepPlayers(run, inputs);
  stepFoes(run);
  stepThreats(run);
  fight(run);
  stepShots(run);
  stepPuddles(run);
  stepEffects(run);
  stepRevives(run);
  finishStatue(run);
  if (run.phase === 'play' && typeof run.land.stage === 'number') stepDirector(run);
  if (run.land.stage === 'throne') stepThrone(run);
  if (run.won) {
    setPhase(run, 'over');
    run.events.push({ type: 'over', won: true });
    return;
  }
  const gate = stepGates(run);
  if (gate) travel(run, gate.kind);
  // A Cebula will stand her up: not over yet.
  if (!run.players.some((player) => isStanding(player) || (player.onionLeft > 0 && player.awayLeft === 0))) {
    setPhase(run, 'over');
    run.events.push({ type: 'over', won: false });
  }
}


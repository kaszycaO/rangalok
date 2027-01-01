/**
 * A Wyprawa on its way to a player: only what is near her, only what has changed since the last packet to her, as
 * whole numbers. Krainy are large and vampires many; a phone on mobile data must keep up (docs/Wyprawa-multiplayer.md,
 * Sieć). RunSender lives with her seat on the server, RunReceiver on her page.
 */
import { WARDENS } from '../../config/expedition.ts';
import type { BossMove } from '../../core/bossBrain.ts';
import type { ThreatView } from '../bossAttacks.ts';
import type { ClassId } from '../classes.ts';
import { characterData, isGuarding, type CharacterData, type PlayerState } from '../player.ts';
import { isHidden, landingOf, lightSpot } from '../vampire.ts';
import { plateLeft } from './combat.ts';
import { exhaleReach, holdsSword, holdsTorch, smokeReach } from './weapons.ts';
import type { ChestKind, CurseId, Curses, Finds, LootId } from './finds.ts';
import { FOE_TYPES, RUN_ELITE_IDS, type Foe, type FoeType, type RunElite } from './foes.ts';
import { votesOf } from './gates.ts';
import { costOf, isMarket } from './market.ts';
import { PatchReader, PatchWriter, RowReader, RowWriter, type Patch, type Row } from './rows.ts';
import { copiesOf, CURSE_IDS } from './finds.ts';
import { isStanding, type Coupons, type GateKind, type Offer, type Puddle, type Run, type RunEvent, type RunPhase, type Shot, type Statue, type Threat, type Traveller } from './state.ts';
import { isShielded, type WardenId } from './wardens.ts';

/** Half of what is sent around a player, in px: the widest screen sees less, and what comes in is known before it is seen. */
export const SIGHT = { x: 380, y: 250 } as const;

const TYPES: readonly (FoeType | 'boss')[] = [...FOE_TYPES, 'boss'];
const WARDEN_IDS = Object.keys(WARDENS) as WardenId[];
const THREATS: readonly Threat['kind'][] = ['folder', 'brush', 'coin', 'yarn', 'wave', 'stamp'];
const SHOTS: readonly Shot['kind'][] = ['cloves', 'knife', 'stake', 'boomerang', 'bomb', 'spikes'];
const PUDDLES: readonly Puddle['kind'][] = ['paste', 'cloud', 'stain'];
const STATES: readonly PlayerState[] = ['standing', 'downed', 'out'];
const MOVES: readonly BossMove[] = [
  'rest', 'hurt', 'burstWarning', 'burst', 'escape', 'glide', 'throwWarning', 'throw', 'summonWarning', 'summon', 'hover', 'land', 'dashWarning', 'dash', 'flashWarning', 'flash', 'flyWarning', 'fly',
  'screamWarning', 'scream', 'shieldWarning', 'shield', 'batWarning', 'bat', 'dive', 'stunned', 'hairWarning', 'hair', 'jokeWarning', 'joke',
  'rollWarning', 'roll', 'callWarning', 'call', 'shawlWarning', 'shawl', 'leapWarning', 'leap', 'slam', 'sackWarning', 'sack', 'stampWarning', 'stamp', 'coinsWarning', 'coins', 'fanWarning', 'fan', 'gather',
];

const FIELDS = { players: 5, foes: 14, threats: 6, shots: 4, puddles: 5 } as const;
type Table = keyof typeof FIELDS;
const TABLES = Object.keys(FIELDS) as Table[];

/** The state of a player stands over her 15 flags. */
const STATE = 2 ** 15;
const flags = (...on: boolean[]): number => on.reduce((sum, one, at) => sum + (one ? 2 ** at : 0), 0);
const bit = (value: number, at: number): boolean => Math.floor(value / 2 ** at) % 2 === 1;

export interface TravellerView {
  nick: string;
  classId: ClassId;
  state: PlayerState;
  x: number;
  y: number;
  /** Only whether she moves, for her animation. */
  velocityX: number;
  velocityY: number;
  facing: -1 | 1;
  onGround: boolean;
  dashing: boolean;
  breathing: boolean;
  invulnerable: boolean;
  hearts: number;
  maxHearts: number;
  downedLeft: number;
  away: number;
  left: number | null;
  /** Waits to come in with the next Kraina; `left` is set until then. */
  arriving: boolean;
  rising: boolean;
  revive: number;
  reviving: boolean;
  vanished: boolean;
  vanishLeft: number;
  /** How far her breath, or the Miecz in her hand, and her smoke reach, for drawing them. */
  breathReach: number;
  smoke: number;
  smoking: boolean;
  ghosts: number;
  shielded: boolean;
  /** Her breath is fire. */
  flaming: boolean;
  /** The Miecz is in her hand, and it is a Blok now. */
  sword: boolean;
  guarding: boolean;
  /** How many times as large her feet are. */
  feet: number;
}

export interface FoeView {
  id: number;
  type: FoeType | 'boss';
  x: number;
  y: number;
  facing: -1 | 1;
  elites: RunElite[];
  warden: WardenId | null;
  move: BossMove | null;
  phase: number;
  /** Life and Pancerz left, 0 to 100. */
  life: number;
  plate: number;
  light: number | null;
  emerging: boolean;
  hidden: boolean;
  warning: boolean;
  bat: boolean;
  shaken: boolean;
  slowed: boolean;
  reeking: boolean;
  bleeding: boolean;
  /** Stacks of Podpalenie. */
  burning: number;
  stunned: boolean;
  armoured: boolean;
  /** A Strażnik with nobody on his ledge: nothing hurts him. */
  shielded: boolean;
  /** Where it will come down: gathering itself for a jump, flying as a bat, Vladimir's dive. */
  landing: { x: number; y: number } | null;
}

export interface ShotView {
  id: number;
  kind: Shot['kind'];
  x: number;
  y: number;
  owner: number;
}
export interface PuddleView {
  id: number;
  kind: Puddle['kind'];
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface ChestView {
  id: number;
  kind: ChestKind;
  x: number;
  y: number;
  price: number;
  opened: boolean;
}
export interface DropView {
  id: number;
  loot: LootId;
  curse: CurseId | null;
  x: number;
  y: number;
}
export interface GateView {
  id: number;
  kind: GateKind;
  x: number;
  y: number;
  votes: number;
}
/** Only hers. */
export interface MineView {
  brushes: number;
  onions: number;
  finds: Finds;
  curses: Curses;
  dear: number;
  /** Seconds until the Osłona is whole, and of the Zniknięcie. */
  shield: number;
  vanish: number;
  vanishWait: number;
  /** Hits the Czosnkowy pancerz takes yet. */
  plate: number;
  coupons: Coupons;
  /** The Brama she is ready to go through. */
  vote: number | null;
}
/** Her offers at the Nocny targ, with what everything costs her now. */
export interface MarketView {
  cards: (Offer | null)[];
  weapons: (Offer | null)[];
  reroll: number;
  soup: number;
  onion: number;
  gamble: number;
  cure: number;
}

/** What changes seldom: a part goes only when it has changed. */
interface Slow {
  land: { id: string; completed: number };
  phase: { phase: RunPhase; threshold: number; left: number };
  clock: [seconds: number, beaten: number];
  team: { classId: ClassId; hearts: number; maxHearts: number; away: number; left: number | null; arriving: boolean; breath: number; smoke: number; ghosts: number; feet: number }[];
  chests: ChestView[];
  drops: DropView[];
  gates: { all: GateView[]; voters: number; left: number | null };
  statue: Statue | null;
  grey: [left: number, right: number] | null;
  mine: MineView;
  market: MarketView | null;
}

export interface RunPacket {
  type: 'run';
  ack: number;
  frame: number;
  /** Tables of what moves, see rows.ts. */
  rows?: Partial<Record<Table, number[]>>;
  slow?: Partial<Slow>;
  events?: RunEvent[];
  /** Her own character to predict from; left out when nothing in it changed. */
  me?: object | Patch | null;
}

/** A Wyprawa as a player sees it. */
export interface RunView extends Omit<Slow, 'land' | 'phase' | 'clock' | 'team' | 'gates' | 'grey'> {
  frame: number;
  land: string;
  completed: number;
  phase: RunPhase;
  threshold: number;
  phaseLeft: number;
  /** ms, in whole seconds. */
  time: number;
  beaten: number;
  players: TravellerView[];
  foes: FoeView[];
  threats: ThreatView[];
  shots: ShotView[];
  puddles: PuddleView[];
  gates: GateView[];
  voters: number;
  gateLeft: number | null;
  grey: { left: number; right: number } | null;
}

const travellerRow = (player: Traveller): Row => {
  const { body, facing, dash } = player.mover;
  return [
    Math.round(body.x),
    Math.round(body.y),
    flags(facing > 0, body.blocked.down, dash.active, player.breath.active, player.invulnerableLeft > 0, Math.abs(body.velocityX) > 5, body.velocityY < 0, player.reviving !== null, player.hidden, player.onionLeft > 0, player.smokeLeft > 0, (player.finds.shield ?? 0) > 0 && player.shieldLeft === 0, holdsTorch(player), holdsSword(player), isGuarding(player.arms)) + STATE * STATES.indexOf(player.state),
    Math.max(0, Math.ceil(player.downedLeft / 250)),
    Math.round(player.revive * 100),
  ];
};

function foeRow(foe: Foe): Row {
  const { body, warden } = foe;
  const light = lightSpot(foe);
  const landing = landingOf(foe);
  return [
    TYPES.indexOf(foe.type),
    foe.elites.reduce((sum, elite) => sum + 2 ** RUN_ELITE_IDS.indexOf(elite), 0),
    warden ? WARDEN_IDS.indexOf(warden.id) + 1 : 0,
    Math.round(body.x),
    Math.round(body.y),
    flags(foe.facing > 0, foe.emergeLeft > 0, isHidden(foe), foe.warningLeft > 0, foe.flight !== null, foe.shakenLeft > 0, foe.slowLeft > 0, foe.reek !== null, foe.bleed !== null, foe.armour > 0, landing !== null, foe.stunLeft > 0, isShielded(foe)),
    // Never 0 while it lives.
    Math.ceil((foe.life / foe.mostLife) * 100),
    warden ? MOVES.indexOf(warden.brain.move) + 1 : 0,
    light ? Math.round((light.left + light.right) / 2 - body.x) : 0,
    warden?.phase ?? 0,
    warden && warden.mostPlate > 0 ? Math.ceil((warden.plate / warden.mostPlate) * 100) : 0,
    landing ? Math.round(landing.x) : 0,
    landing ? Math.round(landing.y) : 0,
    foe.burn?.stacks ?? 0,
  ];
}

type Point = { x: number; y: number };
const near = (points: readonly Point[], { x, y }: Point, margin = 0): boolean => points.some((point) => Math.abs(point.x - x) <= SIGHT.x + margin && Math.abs(point.y - y) <= SIGHT.y + margin);
const rowsOf = <T extends { id: number }>(things: readonly T[], row: (thing: T) => Row): Map<number, Row> => new Map(things.map((thing) => [thing.id, row(thing)]));

/** What everyone gets alike, made once for the whole team. */
export function sharedOf(run: Run): Omit<Slow, 'mine' | 'market'> {
  return {
    land: { id: run.land.id, completed: run.completed },
    phase: { phase: run.phase, threshold: run.threshold, left: run.phase === 'countdown' ? Math.ceil(run.phaseLeft / 1000) : 0 },
    clock: [Math.floor(run.time / 1000), run.beaten],
    team: run.players.map((player) => ({
      classId: player.classId,
      hearts: player.hearts,
      maxHearts: player.maxHearts,
      away: Math.ceil(player.awayLeft / 1000),
      left: player.left,
      arriving: player.arriving,
      breath: Math.round(exhaleReach(player) * 100) / 100,
      smoke: Math.round(smokeReach(player)),
      ghosts: copiesOf(player.finds, 'ghost'),
      feet: player.powers.feet,
    })),
    chests: run.chests.map((chest) => ({ ...chest })),
    drops: run.drops.map(({ id, loot, curse, x, y }) => ({ id, loot, curse, x: Math.round(x), y: Math.round(y) })),
    gates: {
      all: run.gates.map((gate) => ({ ...gate, votes: votesOf(run, gate) })),
      voters: run.players.filter(isStanding).length,
      left: run.gateLeft === null ? null : Math.ceil(run.gateLeft / 1000),
    },
    statue: run.statue ? { ...run.statue } : null,
    grey: run.grey ? [Math.round(run.grey.left), Math.round(run.grey.right)] : null,
  };
}

function mineOf(player: Traveller): MineView {
  return {
    brushes: player.brushes,
    onions: player.onions,
    finds: player.finds,
    curses: player.curses,
    dear: player.powers.dear,
    shield: Math.ceil(player.shieldLeft / 1000),
    vanish: Math.ceil(player.vanishLeft / 1000),
    vanishWait: Math.ceil(player.vanishCooldown / 1000),
    plate: plateLeft(player),
    coupons: player.coupons,
    vote: player.vote,
  };
}

function marketOf(run: Run, player: Traveller): MarketView | null {
  if (!isMarket(run)) return null;
  const cost = (deal: 'reroll' | 'soup' | 'onion' | 'gamble'): number => costOf(run, player, { deal, at: 0 })!;
  const cursed = CURSE_IDS.findIndex((id) => player.curses[id]);
  return { cards: player.stock.cards, weapons: player.stock.weapons, reroll: cost('reroll'), soup: cost('soup'), onion: cost('onion'), gamble: cost('gamble'), cure: cursed < 0 ? 0 : costOf(run, player, { deal: 'cure', at: cursed })! };
}

/** One seat of a Wyprawa on the server: remembers what its page knows. A page that comes back gets a new one. */
export class RunSender {
  private readonly tables = Object.fromEntries(TABLES.map((table) => [table, new RowWriter(FIELDS[table])])) as Record<Table, RowWriter>;
  private readonly slow = new Map<keyof Slow, string>();
  private readonly me = new PatchWriter();
  private readonly index: number;

  constructor(index: number) {
    this.index = index;
  }

  /** `shared` of this same step: sharedOf(run). `events` since the last packet to this seat. */
  packet(run: Run, shared: Omit<Slow, 'mine' | 'market'>, ack: number, events: readonly RunEvent[]): RunPacket {
    const player = run.players[this.index]!;
    // Out of the game she watches the others: what is around each of them.
    const eyes = player.state !== 'out' ? [player.mover.body] : run.players.filter(({ state }) => state !== 'out').map(({ mover }) => mover.body);
    const packet: RunPacket = { type: 'run', ack, frame: run.frame };

    const known = (id: number): boolean => this.tables.foes.has(id);
    const heard = events.filter((event) => this.hears(run, event, eyes, known));
    if (heard.length > 0) packet.events = heard;

    const rows: Partial<Record<Table, number[]>> = {};
    const put = (table: Table, now: Map<number, Row>): void => {
      const changes = this.tables[table].write(now);
      if (changes) rows[table] = changes;
    };
    put('players', new Map(run.players.map((one, at) => [at, travellerRow(one)])));
    put('foes', rowsOf(run.foes.filter((foe) => foe.warden !== null || near(eyes, foe.body)), foeRow));
    put('threats', rowsOf(run.threats.filter((threat) => near(eyes, threat)), ({ kind, x, y, width, height, wait }) => [THREATS.indexOf(kind), Math.round(x), Math.round(y), Math.round(width), Math.round(height), wait > 0 ? 1 : 0]));
    put('shots', rowsOf(run.shots.filter((shot) => near(eyes, shot)), ({ kind, x, y, owner }) => [SHOTS.indexOf(kind), Math.round(x), Math.round(y), owner]));
    put('puddles', rowsOf(run.puddles.filter((puddle) => near(eyes, puddle)), ({ kind, x, y, width, height }) => [PUDDLES.indexOf(kind), Math.round(x), Math.round(y), Math.round(width), Math.round(height)]));
    if (Object.keys(rows).length > 0) packet.rows = rows;

    const slow: Partial<Record<keyof Slow, unknown>> = {};
    for (const [part, value] of Object.entries({ ...shared, mine: mineOf(player), market: marketOf(run, player) }) as [keyof Slow, unknown][]) {
      const text = JSON.stringify(value);
      if (this.slow.get(part) === text) continue;
      this.slow.set(part, text);
      slow[part] = value;
    }
    if (Object.keys(slow).length > 0) packet.slow = slow as Partial<Slow>;

    const me = this.me.write(player.state === 'out' ? null : characterData(player));
    if (!Array.isArray(me) || me.length > 0) packet.me = me;
    return packet;
  }

  /** Whether her page has any use for it: near enough to see or hear, or hers. */
  private hears(run: Run, event: RunEvent, eyes: readonly Point[], known: (id: number) => boolean): boolean {
    const mine = 'player' in event && event.player === this.index;
    switch (event.type) {
      case 'spawned':
        return false;
      case 'defeated':
      case 'armour':
      case 'thrown':
      case 'attack':
      case 'line':
        return known(event.id);
      case 'crumbled':
        return event.ids.some(known);
      case 'burst':
      case 'fire':
      case 'shoved':
      case 'stamped':
      case 'slammed':
        return near(eyes, event);
      case 'chain':
        return near(eyes, { x: event.points[0]![0], y: event.points[0]![1] });
      case 'refused':
      case 'gambled':
      case 'bought':
      case 'hurt':
      case 'healed':
      case 'fell':
      case 'blocked':
      case 'plated':
        return mine;
      // Hers her page knows from her own buttons.
      case 'jump':
      case 'dash':
      case 'used':
        return !mine && near(eyes, run.players[event.player]!.mover.body);
      case 'boost':
      case 'stomp':
      case 'parried':
        return mine || near(eyes, run.players[event.player]!.mover.body);
      default:
        return true;
    }
  }
}

function travellerView(row: Row, slow: Slow['team'][number], nick: string, vanish: number): TravellerView {
  const [x, y, on, downed, revive] = row as [number, number, number, number, number];
  const facing = bit(on, 0) ? 1 : -1;
  return {
    nick,
    classId: slow.classId,
    state: STATES[Math.floor(on / STATE)]!,
    x,
    y,
    velocityX: bit(on, 5) ? facing * 100 : 0,
    velocityY: bit(on, 6) ? -100 : 100,
    facing,
    onGround: bit(on, 1),
    dashing: bit(on, 2),
    breathing: bit(on, 3),
    invulnerable: bit(on, 4),
    hearts: slow.hearts,
    maxHearts: slow.maxHearts,
    downedLeft: downed * 250,
    away: slow.away * 1000,
    left: slow.left,
    arriving: slow.arriving,
    rising: bit(on, 9),
    revive: revive / 100,
    reviving: bit(on, 7),
    vanished: bit(on, 8),
    vanishLeft: vanish * 1000,
    breathReach: slow.breath,
    smoke: slow.smoke,
    smoking: bit(on, 10),
    ghosts: slow.ghosts,
    shielded: bit(on, 11),
    flaming: bit(on, 12),
    sword: bit(on, 13),
    guarding: bit(on, 14),
    feet: slow.feet,
  };
}

function foeView(id: number, row: Row): FoeView {
  const [type, elites, warden, x, y, on, life, move, light, phase, plate, landX, landY, burning] = row as [number, number, number, number, number, number, number, number, number, number, number, number, number, number];
  return {
    id,
    type: TYPES[type]!,
    x,
    y,
    facing: bit(on, 0) ? 1 : -1,
    elites: RUN_ELITE_IDS.filter((_, at) => bit(elites, at)),
    warden: WARDEN_IDS[warden - 1] ?? null,
    move: MOVES[move - 1] ?? null,
    phase,
    life,
    plate,
    light: light === 0 ? null : x + light,
    emerging: bit(on, 1),
    hidden: bit(on, 2),
    warning: bit(on, 3),
    bat: bit(on, 4),
    shaken: bit(on, 5),
    slowed: bit(on, 6),
    reeking: bit(on, 7),
    bleeding: bit(on, 8),
    burning,
    stunned: bit(on, 11),
    armoured: bit(on, 9),
    shielded: bit(on, 12),
    landing: bit(on, 10) ? { x: landX, y: landY } : null,
  };
}

export interface Received {
  /** The last input of hers the server has used. */
  ack: number;
  view: RunView;
  me: CharacterData | null;
  events: RunEvent[];
}

/** Her page's end of RunSender; a new one after every welcome. */
export class RunReceiver {
  private readonly tables = Object.fromEntries(TABLES.map((table) => [table, new RowReader(FIELDS[table])])) as Record<Table, RowReader>;
  private slow: Partial<Slow> = {};
  private readonly me = new PatchReader<CharacterData>();
  private last: CharacterData | null = null;
  /** Changed when somebody comes into the Wyprawa. */
  nicks: readonly string[];
  private readonly index: number;

  constructor(index: number, nicks: readonly string[]) {
    this.index = index;
    this.nicks = nicks;
  }

  read(packet: RunPacket): Received {
    for (const table of TABLES) this.tables[table].read(packet.rows?.[table]);
    this.slow = { ...this.slow, ...packet.slow };
    if (packet.me !== undefined) this.last = this.me.read(packet.me);
    const { land, phase, clock, team, gates, grey, mine, ...rest } = this.slow as Slow;
    const each = <T>(table: Table, view: (id: number, row: Row) => T): T[] => [...this.tables[table].rows].map(([id, row]) => view(id, row));
    return {
      ack: packet.ack,
      me: this.last,
      events: packet.events ?? [],
      view: {
        ...rest,
        mine,
        frame: packet.frame,
        land: land.id,
        completed: land.completed,
        phase: phase.phase,
        threshold: phase.threshold,
        phaseLeft: phase.left * 1000,
        time: clock[0] * 1000,
        beaten: clock[1],
        players: each('players', (id, row) => travellerView(row, team[id]!, this.nicks[id] ?? '', id === this.index ? mine.vanish : 0)),
        foes: each('foes', foeView),
        threats: each('threats', (id, [kind, x, y, width, height, waiting]) => ({ id, kind: THREATS[kind!]!, x: x!, y: y!, width: width!, height: height!, waiting: waiting === 1 })),
        shots: each('shots', (id, [kind, x, y, owner]) => ({ id, kind: SHOTS[kind!]!, x: x!, y: y!, owner: owner! })),
        puddles: each('puddles', (id, [kind, x, y, width, height]) => ({ id, kind: PUDDLES[kind!]!, x: x!, y: y!, width: width!, height: height! })),
        gates: gates.all,
        voters: gates.voters,
        gateLeft: gates.left === null ? null : gates.left * 1000,
        grey: grey ? { left: grey[0], right: grey[1] } : null,
      },
    };
  }
}

/** The state of a Wyprawa and the small rules everything in it shares (docs/Wyprawa-multiplayer.md). */
import { DIFFICULTY, EXPEDITION, FOES, THRESHOLDS } from '../../config/expedition.ts';
import { TILE } from '../../config/gameplay.ts';
import { NavGraph, VAMPIRE_REACH, type Segment } from '../../district/navigation.ts';
import type { Land } from '../../land/types.ts';
import { landGrid } from '../../land/validate.ts';
import type { Threat as BossThreat } from '../bossAttacks.ts';
import type { ClassId } from '../classes.ts';
import type { TileGrid } from '../grid.ts';
import type { PathField } from '../paths.ts';
import type { Arms, Character, WeaponId } from '../player.ts';
import type { Dice } from '../random.ts';
import type { Signal } from '../signals.ts';
import type { Stays } from '../stays.ts';
import type { Quality } from '../upgrades.ts';
import type { Box } from '../../core/box.ts';
import type { WaveVampireType } from '../vampire.ts';
import type { ChestKind, CurseId, Curses, Finds, LootId } from './finds.ts';
import type { Foe, FoeType, RunElite } from './foes.ts';
import type { WardenId } from './wardens.ts';
import type { BossMove } from '../../core/bossBrain.ts';

export type RunPhase = 'countdown' | 'play' | 'over';

/** Numbers that follow from her Klasa, Znaleziska and Klątwy; see refresh(). */
export interface Powers {
  /** Of every Broń, and of the garlic ones and the others on top of it. */
  damage: number;
  garlic: number;
  plain: number;
  stomp: number;
  /** Of what she throws and lays; the breath has a part of its own from her Klasa. */
  reach: number;
  breathReach: number;
  reviveRate: number;
  regen: number;
  pay: number;
  /** Chances: a blow twice as hard, one that leaps on. */
  chili: number;
  garland: number;
  /** px a blow pushes. */
  push: number;
  /** Damage a second of the Zaczadzenie her garlic leaves; 0 without. */
  reek: number;
  slayer: number;
  mask: boolean;
  /** Extra shots, and how many times longer the breath and the smoke last. */
  series: number;
  longer: number;
  /** Every n-th attack is three times as hard; 0 never. */
  tooth: number;
  /** Prices of Skrzynki for her, and how much nearer she seems to vampires. */
  dear: number;
  pull: number;
  /** How many times as wide her Kołki are: Duże stopy. */
  feet: number;
  /** px the fire of a vampire she has beaten reaches; 0 without Rozgrzany olej. */
  oil: number;
  /** HeadCrasher: damage of the Kołki added for every tile fallen, and px her kills push the others; 0 without. */
  plunge: number;
  shove: number;
}

/** Kupony: how many of each quality. */
export type Coupons = Record<Quality, number>;

/** A player of a Wyprawa. */
export interface Traveller extends Character, Stays {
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
  /** Of them with her Kołki, the Ruchome ones too. */
  spiked: number;
  downs: number;
  revives: number;
  onions: number;
  /** Down with a Cebula: she stands up by herself after this. */
  onionLeft: number;
  /** Disconnected: the time she has left to come back. */
  awayLeft: number;
  /** Fallen or Wyłączona as she left this Kraina for good: back only in the next one. */
  fallen: boolean;
  /** Beaten vampires of the team and Strażnicy when she came, the last time she did. */
  beatenBefore: number;
  metBefore: number;
  /** Feet at the bottom of the previous step, for stomps. */
  previousBottom: number;
  /** Where a fall out of the Kraina puts her back. */
  safeX: number;
  safeY: number;
  finds: Finds;
  curses: Curses;
  /** Attacks she has made, for the Złoty ząbek, and whether the breath and the smoke going on are of a golden one. */
  attacks: number;
  goldenBreath: boolean;
  goldenSmoke: boolean;
  /** The Miecz on its way down: how long yet, how many times as hard, and whom it has met already. */
  cut: { left: number; times: number; hit: number[] } | null;
  /** Kadzidło: how long it smokes yet, also when she holds another Broń. */
  smokeLeft: number;
  /** Kills since the last heart of the Termofor. */
  warmth: number;
  /** Kills since the last Bollywoodzki finał. */
  encore: number;
  /** Ognisty ślad: vampires this Zryw has set on fire already. */
  scorched: number[];
  /** Osłona z wianka: until it is whole again; 0 is ready. */
  shieldLeft: number;
  /** Czosnkowy pancerz: hits it has taken in this Kraina. */
  plateUsed: number;
  /** Where she began to fall, so how far she has fallen by now. */
  fallFrom: number;
  /** From Safed, for the cards of Sovereign. */
  coupons: Coupons;
  vanishLeft: number;
  vanishCooldown: number;
  /** Duch Dadi: until its next throw. */
  ghostLeft: number;
  /** Her own offers at the Nocny targ. */
  stock: Stock;
  /** In the Szarość of the Sala Tronowa: until it takes a heart. */
  greyLeft: number;
  /** The Brama she is ready to go through. */
  vote: number | null;
  /** Life she has taken from vampires, by what; changes nothing in the game. */
  dealt: Partial<Record<DealtBy, number>>;
  /** Vampires do not see her. */
  hidden: boolean;
  /** Frames of her last Pingi and emotki. */
  signals: number[];
}

/** What hurt a vampire, for the numbers of the balance: a Broń, her Kołki, Duch Dadi, or what goes on by itself after a blow. */
export type DealtBy = WeaponId | 'stomp' | 'ghost' | 'reek' | 'bleed' | 'burn';

export type RunHitSource = Exclude<WaveVampireType, 'boss'> | WardenId | 'folder' | 'fall' | 'stain';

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
  /** A Skrzynka opened by her, and what fell out. */
  /** `brushes`: out of a Depozyt; 0 for a Skrzynka. */
  | { type: 'opened'; player: number; chest: number; brushes: number }
  | { type: 'taken'; player: number; loot: LootId; curse: CurseId | null }
  | { type: 'refused'; player: number; reason: 'brushes' | 'full' | 'far' }
  | { type: 'bought'; player: number; deal: Exclude<Deal, 'gamble'>; price: number }
  /** `name`: something of no use at all. */
  | { type: 'gambled'; player: number; price: number; loot: LootId | null; name: string | null }
  /** Rani Izabela in her next phase, from 0. */
  | { type: 'reign'; phase: number }
  /** Osłona z wianka took a hit. */
  | { type: 'blocked' | 'vanished' | 'appeared'; player: number }
  /** Her Miecz stopped a touch or something thrown. */
  | { type: 'parried'; player: number }
  /** Czosnkowy pancerz took one. */
  | { type: 'plated'; player: number }
  /** Rozgrzany olej of a beaten vampire; a kill of a HeadCrasher that pushes the others away. */
  /** Bollywoodzki finał: those around are stunned. */
  | { type: 'fire' | 'shoved' | 'finale'; x: number; y: number; radius: number }
  | { type: 'burst'; x: number; y: number; radius: number }
  /** Łańcuszek lampek: from the first to the last, in order. */
  | { type: 'chain'; points: [number, number][] }
  | { type: 'crumbled'; ids: number[] }
  /** Somebody touched the Posąg: its Strażnicy come out. */
  | { type: 'woken'; player: number; wardens: WardenId[] }
  | { type: 'attack'; id: number; move: BossMove }
  | { type: 'line'; id: number; text: string }
  | { type: 'stamped' | 'slammed'; x: number; y: number }
  /** The Poborca Barw took some of her Pędzle, or she got them back. */
  | { type: 'robbed' | 'repaid'; player: number; brushes: number }
  | { type: 'beaten'; warden: WardenId; by: number | null }
  /** The Bramy of this Kraina are open. */
  | { type: 'gates'; kinds: GateKind[] }
  | { type: 'vote'; player: number; gate: GateKind | null }
  | { type: 'downed' | 'out' | 'up' | 'onion' | 'away' | 'back' | 'gone' | 'boost' | 'stomp' | 'dash'; player: number }
  | { type: 'revived'; player: number; by: number[] }
  | { type: 'jump'; player: number; air: boolean }
  | { type: 'used'; player: number; weapon: WeaponId }
  | ({ type: 'signal'; player: number; x: number; y: number } & Signal)
  /** She has come into a Wyprawa that goes on, with this many Znaleziska given to her. */
  | { type: 'joined'; player: number; finds: number }
  | { type: 'over'; won: boolean };

export type RunCommand =
  | { player: number; type: 'away'; keep?: number }
  | { player: number; type: 'back' | 'quit' }
  | ({ player: number; type: 'signal' } & Signal)
  | ({ player: number; type: 'trade' } & Trade);

/**
 * What she asks for at the Nocny targ; `at` is the card, the Broń, the Klątwa by CURSE_IDS, or what she gives Safed by
 * LOOT_IDS. `coupon` pays for a card with a Kupon, `swap` makes one.
 */
export interface Trade {
  deal: Deal;
  at: number;
}
export const DEALS = ['card', 'reroll', 'weapon', 'soup', 'onion', 'cure', 'gamble', 'coupon', 'swap'] as const;
export type Deal = (typeof DEALS)[number];

export interface Offer {
  loot: LootId;
  price: number;
}
export interface Stock {
  /** Null where she has bought it. */
  cards: (Offer | null)[];
  weapons: (Offer | null)[];
  rerolls: number;
  gambles: number;
}

/** Something thrown by a vampire. */
export type Threat = BossThreat<RunHitSource>;

/** On to the next Kraina, to the Nocny targ, or to Rani Izabela. */
export type GateKind = 'onward' | 'market' | 'throne';
export interface Gate {
  id: number;
  kind: GateKind;
  x: number;
  y: number;
}

export interface Statue {
  x: number;
  y: number;
  state: 'idle' | 'awake' | 'beaten';
}

/** Something a player threw. */
export interface Shot {
  id: number;
  owner: number;
  kind: Exclude<WeaponId, 'breath' | 'paste' | 'censer' | 'torch' | 'sword'>;
  damage: number;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  gravity: number;
  left: number;
  /** Of Duch Dadi, not of her hand. */
  ghost?: true;
  /** Wider than others: the Ruchome kołki, with Duże stopy. */
  width?: number;
  /** How many it may still go through. */
  pierce: number;
  /** Vampires hit on this way already. */
  hit: number[];
  /** A Wianek on its way back. */
  back: boolean;
}

/** On the ground or in the air for a while: Pasta, the cloud of a bomb, the stain of a Wybuchowy. */
export interface Puddle {
  id: number;
  kind: 'paste' | 'cloud' | 'stain';
  /** Null for a stain, which hurts players. */
  owner: number | null;
  damage: number;
  x: number;
  y: number;
  width: number;
  height: number;
  left: number;
  tickLeft: number;
}

export interface Chest {
  id: number;
  kind: ChestKind;
  x: number;
  y: number;
  /** For everyone alike; her own price follows from it, see chestPrice. */
  price: number;
  opened: boolean;
}

/** Lying on the ground for anyone to pick up. */
export interface Drop {
  id: number;
  loot: LootId;
  curse: CurseId | null;
  x: number;
  y: number;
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
  /** Krainy completed, and the time then. */
  completed: number;
  reached: number;
  threshold: number;
  players: Traveller[];
  foes: Foe[];
  threats: Threat[];
  shots: Shot[];
  puddles: Puddle[];
  chests: Chest[];
  drops: Drop[];
  /** None at the Nocny targ and in the Sala Tronowa. */
  statue: Statue | null;
  gates: Gate[];
  /** Counting down to going through, once half of them are ready; null while it does not. */
  gateLeft: number | null;
  /** Strażnicy Krain not met yet; when none is left, all of them again. */
  wardensLeft: WardenId[];
  /** Krainy completed since the Brama to the Nocny targ last opened. */
  sinceMarket: number;
  /** Strażnicy beaten in this Wyprawa, and whether the Poborca has taken anything from anybody. */
  met: WardenId[];
  robbed: boolean;
  /** Szarość in the Sala Tronowa: how far from each side it reaches, in px; null before she calls it. */
  grey: { left: number; right: number; turnLeft: number; side: 0 | 1 } | null;
  /** Words for the Hazard. */
  junk: readonly string[];
  won: boolean;
  director: Director;
  nextId: number;
  fields: (PathField | null)[];
  fieldsLeft: number;
  /** Whose way is worked out next. */
  fieldNext: number;
  /** Where the vampires were in the last steps, newest last. */
  history: { id: number; box: Box }[][];
  /** Beaten vampires of the whole team. */
  beaten: number;
  /** The most players at once so far. */
  crew: number;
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
    // Not on the very edge.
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

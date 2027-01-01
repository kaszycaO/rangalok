import type { FaleFeat } from './ranking.ts';
import { BOSS, BOSS_ATTACKS, BREAK_PAUSE, BREATH, CLASS_UNLOCKS, CLERK_VAMPIRE, DISCONNECT, ELITE, HEROINE, LATE, MATCH, MEALS, SHOP, STOMP, TILE, UPGRADE_EFFECTS, WAVES, WAVE_BOSS, WAVE_MOTHER, WAVE_REWARDS, WAVE_TRAITS, WAVE_VAMPIRES } from '../config/gameplay.ts';
import { BOSS_PATTERNS, BossBrain, isWarning, patternOf, type Beat, type BossMove } from '../core/bossBrain.ts';
import type { StationNpc } from '../district/types.ts';
import { breathCooldownOf, breathReach, DEFAULT_CLASS, jumpSpeedOf, runSpeedOf, statsOf, type ClassId, type EarnedClass } from './classes.ts';
import { digest, drawMeal, hasMeal, mealPart, MEAL_TEXTS, type MealId, type Meals } from './meals.ts';
import { deal, emptyShop, gamble, gamblePrice, redPrice, rerollPrice, type PlayerShop } from './shop.ts';
import { cardName, isCurse, levelOf, UPGRADE_IDS, UPGRADES, type Owned, type Quality, type UpgradeId } from './upgrades.ts';
import { BreathController } from '../core/breath.ts';
import { boxAt, isStomp, overlaps, type Box } from '../core/box.ts';
import { NavGraph, VAMPIRE_REACH } from '../district/navigation.ts';
import { DISTRICT_OBJECTS, type District, type DistrictObject, type EntryObject } from '../district/types.ts';
import { blockTile, districtGrid, greyBlocks, ZoneLayout } from '../district/zones.ts';
import { AirField } from './air.ts';
import { coinsFrom, LASTING, leapAt, moveThreats, pullOf, shockwavesFrom, stampOn, stolenOf, SWEPT, threatBox, yarnFrom, type Threat, type Thrown } from './bossAttacks.ts';
import { bodyBox, stepBody } from './body.ts';
import { diveDown, flyOver } from './dive.ts';
import type { TileGrid } from './grid.ts';
import { PathField, segmentOf } from './paths.ts';
import { bounceOffHeads, bouncePlayer, createPlayer, NO_INPUT, reaches, stepCharacter, type Character, type PlayerInput, type PlayerState } from './player.ts';
import type { Signal } from './signals.ts';
import { fromStart, isWhole, settle, waiting, type Stays } from './stays.ts';
import { createDice, roll, rollBetween, rollWeighted, shuffle, type Dice } from './random.ts';
import { createVampire, dodge, ELITES, hitVampire, isAwake, isFlier, lightSpot, makeElite, scareVampire, stepVampire, vampireBox, type Chase, type HitResult, type WaveVampire, type WaveVampireType } from './vampire.ts';
import { DRAWN_BOSSES, mergeWaves, waveAt, waveSize, type WaveBoss, type WaveDefinition, type WaveSize } from './waves.ts';

export type MatchPhase = 'countdown' | 'break' | 'wave' | 'over';
export type { PlayerState };

export interface MatchPlayer extends Character, Stays {
  nick: string;
  /** Her Klasa, for the whole match (§17). */
  classId: ClassId;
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
  /** Every Pędzel she got in the match, for the summary (§1.1). */
  earned: number;
  kills: number;
  downs: number;
  revives: number;
  /** Cebule: at most one (§3.4). */
  onions: number;
  /** Down with a Cebula: she stands up by herself after this. */
  onionLeft: number;
  /** Disconnected: the time she has left to come back, 0 while she is here (§11.4). */
  awayLeft: number;
  /** Pędzle she was given for coming late; not among those `earned`. */
  gift: number;
  /** What Osiągnięcia of Fale look for (§15.2). */
  feats: { blanks: number; onionUps: number; legendary: boolean; ghostRevive: boolean; cursed15: boolean };
  /** What earns a Klasa (§17.4), with `revives`. */
  earning: { hits: number; duds: number; garlicBought: number; meals: number };
  /**
   * For balance (§18): her breaths in a Fala, and those that did something to a vampire. `now` is the last one: not
   * counted (begun in a Przerwa), a miss so far, or a hit.
   */
  aim: { breaths: number; hits: number; now: 'off' | 'miss' | 'hit' };
  /** Her Wskrzeszenie, 0 to 1, while she is down. */
  revive: number;
  /** The fallen player she is reviving. */
  reviving: number | null;
  /** Hit while reviving: she must let go of Interakcja first. */
  reviveBlocked: boolean;
  /** How fast she revives: Szybkie ręce and the Medyk add 1 each. */
  reviveRate: number;
  /** Frames of her last Pingi and emotki. */
  signals: number[];
  /** Ulepszenia and Klątwy she has, by level (§7). */
  upgrades: Owned;
  shop: PlayerShop;
  /** Hazard draws in this match: each costs more. */
  gambles: number;
  /** Bezużyteczne from the Uliczny artysta, kept for the look. */
  junk: string[];
  /** Posiłki working now, by the Fale they have left (§19). */
  meals: Meals;
  /** Drawn from Pan Stanisław in this Przerwa. */
  mealsDrawn: number;
  /** Hulia took offence at a Posiłek: she sells her nothing while the Fala is this or lower. */
  offendedUntil: number;
  /** Bez czosnku: Dadi sells her none while the Fala is this or lower. */
  noGarlicUntil: number;
  /** She has paused this Przerwa already. */
  pausedBreak: boolean;
  /** Zniknięcie of Błękit: how long it lasts yet, and then how long until the next (§7.3). */
  vanishLeft: number;
  vanishCooldown: number;
  /** Vampires do not see her; an attack ends it, while she stays untouchable till vanishLeft runs out. */
  hidden: boolean;
  /** A Pomocnik bought, not put up yet (§7.6). */
  helper: HelperKind | null;
  /** Żółć II: she has jumped in the air and pushes vampires away where she lands. */
  airborne: boolean;
  /** Okrzyk Dadi: until the next shout. */
  shoutLeft: number;
  /** Where her breath reached last: the Chmura stays there (§7.4). */
  lastBreath: Box | null;
  /** Feet at the bottom of the previous step, for stomps. */
  previousBottom: number;
  /** An Oświetleniowiec's light took her Czosnek: not again for a while. */
  drainedLeft: number;
  /** Punkt startu. */
  startX: number;
  startY: number;
}

/** What hit a player: a kind of vampire, a boss by name, an Urzędnik's Teczka, or Terpentyna. */
export type HitSource = Exclude<WaveVampireType, 'boss'> | WaveBoss | 'folder' | 'turpentine';

export type MatchEvent =
  | { type: 'phase'; phase: MatchPhase; wave: number }
  | { type: 'spawned'; id: number; vampire: WaveVampireType; boss?: WaveBoss }
  | { type: 'defeated'; id: number; by: number | null; brushes: number; points: number }
  | { type: 'armour'; id: number }
  | { type: 'hurt'; player: number; lost: 'garlic' | 'heart'; by: HitSource }
  | { type: 'drained'; player: number }
  | { type: 'thrown'; id: number }
  | { type: 'downed'; player: number }
  | { type: 'out'; player: number }
  | { type: 'up'; player: number }
  /** Disconnected, back, or gone for good (§11.4). */
  | { type: 'away' | 'back' | 'gone'; player: number }
  /** She has come into a game that goes on. */
  | { type: 'joined'; player: number; brushes: number }
  | { type: 'onion'; player: number }
  | { type: 'revived'; player: number; by: number[] }
  | { type: 'boost'; player: number }
  | { type: 'vanished'; player: number }
  | { type: 'appeared'; player: number }
  | { type: 'threw'; player: number }
  | { type: 'placed'; player: number; kind: HelperKind }
  | { type: 'healed'; player: number }
  | { type: 'pushed'; player: number }
  | { type: 'crumbled'; ids: number[] }
  | { type: 'line'; id: number; text: string }
  | { type: 'soul'; x: number; y: number }
  | { type: 'attack'; id: number; move: BossMove }
  /** A stamp of the Poborca on its mark; the Komendant down from his leap. */
  | { type: 'stamped' | 'slammed'; x: number; y: number }
  /** The Poborca took her Pędzle, or he is beaten and they come back. */
  | { type: 'robbed' | 'repaid'; player: number; brushes: number }
  | { type: 'bought'; player: number; item: ShopItem; name: string; price: number }
  /** `id`: the Ulepszenie drawn, for its card in the window. */
  | { type: 'gambled'; player: number; price: number; result: 'blank' | 'junk' | 'upgrade'; name: string; id: UpgradeId | null }
  | { type: 'meal'; player: number; price: number; id: MealId; quality: Quality; waves: number; name: string }
  /** Kulki ziemniaczane: a hit that missed. */
  | { type: 'dodged'; player: number }
  | { type: 'refused'; player: number; reason: Refusal }
  | { type: 'paused'; player: number }
  | { type: 'resumed'; player: number }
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
export type HelperKind = 'wreath' | 'diya';

/** A Pomocnik on a Haczyk, until the end of the Fala `until` (§7.6). */
export interface Helper {
  id: number;
  owner: number;
  kind: HelperKind;
  x: number;
  y: number;
  until: number;
  /** Lampka diya: until the next heart. */
  healLeft: number;
}

/** A Ząbek in flight, or lying as a Mina (§7.4). */
export interface Clove {
  id: number;
  owner: number;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  bounced: boolean;
  /** Lying as a Mina: how long yet; null while it flies. */
  mineLeft: number | null;
}

/** A Chmura after a breath, or a stretch of the trail of Czerwień III: it hurts vampires for a while. */
export interface Hazard {
  owner: number;
  box: Box;
  left: number;
  /** Vampires it has hurt already: once each. */
  hit: number[];
}

/** What she buys at a Stanowisko: from Dadi, Hulia, or Sovereign (Czerwień I or a card of her three). */
export type ShopItem = 'garlic' | 'onion' | 'soup' | 'red' | UpgradeId;
export type Refusal = 'brushes' | 'full' | 'far' | 'closed' | 'curse' | 'eaten' | 'offended' | 'foodie';

/** `away`, `back` and `quit` come from the server, for a socket closed, opened again, or a player who left. */
type PlainCommand = 'ready' | 'reroll' | 'gamble' | 'meal' | 'pause' | 'resume' | 'back' | 'quit';

export type MatchCommand =
  | { [T in PlainCommand]: { player: number; type: T } }[PlainCommand]
  /** `keep`: how long her place waits, when not DISCONNECT.back. */
  | { player: number; type: 'away'; keep?: number }
  | ({ player: number; type: 'signal' } & Signal)
  | { player: number; type: 'buy'; item: 'garlic' | 'onion' | 'soup' | 'red' }
  | { player: number; type: 'buy'; item: 'card'; card: number };

/** Words for Hazard and Pędzle, from public/waves/junk.json; these when there is none. */
export const DEFAULT_JUNK = ['Oddech pachnie fiołkami', 'Kapelusz z czosnku', 'Pigment w kropki'];

interface Station {
  npc: StationNpc;
  x: number;
  y: number;
  zone: string | null;
}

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
  /** The most players at once so far: the Fale and the Ranking go by it. */
  crew: number;
  /** Vampires of the Fala still to come out. */
  queue: WaveVampireType[];
  spawnLeft: number;
  broken: Set<string>;
  /** For Osiągnięcia (§15.2): the Fala when someone was first Wyłączona, a Strefa first opened, and all were open. */
  firstOut: number | null;
  firstOpened: number | null;
  allOpened: number | null;
  open: Set<string>;
  grid: TileGrid;
  graph: NavGraph;
  entries: Entry[];
  stations: Station[];
  junk: readonly string[];
  /** A Przerwa stopped by a player (§10). */
  pause: { by: number; elapsed: number } | null;
  /** Time of this Przerwa, without its pauses. */
  breakElapsed: number;
  /** Punkty lądowania with their Strefa. */
  landings: { x: number; y: number; zone: string | null }[];
  turpentine: Box[];
  folders: Folder[];
  /** What bosses throw besides folders. */
  threats: Threat<HitSource>[];
  /** The last boss drawn, and those not met yet. */
  boss: WaveBoss | null;
  bossesLeft: WaveBoss[];
  /** Miejsca Mamy in their Strefa (§5.4). */
  motherSpots: { x: number; y: number; zone: string | null }[];
  /** Haczyki in their Strefa, for the Pomocnicy. */
  hooks: { x: number; y: number; zone: string | null }[];
  helpers: Helper[];
  cloves: Clove[];
  clouds: Hazard[];
  trails: Hazard[];
  players: MatchPlayer[];
  vampires: WaveVampire[];
  nextId: number;
  fields: (PathField | null)[];
  /** The way through the air to each player, only while a Nietoperek is about. */
  air: (AirField | null)[];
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
  /** Klasy by player; Podstawowa when left out. */
  classes?: readonly ClassId[];
  junk?: readonly string[];
}

const startsOf = (district: District): DistrictObject[] => district.objects.filter(({ type }) => type === 'start').sort((a, b) => a.x - b.x);
const startOf = (starts: readonly DistrictObject[], index: number): DistrictObject => starts[index % starts.length]!;

function createMatchPlayer(nick: string, classId: ClassId, { x, y }: { x: number; y: number }): MatchPlayer {
  const { hearts } = statsOf(classId);
  const player: MatchPlayer = {
    nick,
    classId,
    mover: createPlayer(x, y),
    state: 'standing',
    hearts,
    maxHearts: hearts,
    garlic: WAVES.garlic,
    maxGarlic: 1,
    breath: new BreathController(),
    invulnerableLeft: 0,
    lag: 0,
    thrownLeft: 0,
    downedLeft: 0,
    ready: false,
    brushes: 0,
    earned: 0,
    kills: 0,
    downs: 0,
    revives: 0,
    onions: 0,
    onionLeft: 0,
    awayLeft: 0,
    ...fromStart(),
    gift: 0,
    feats: { blanks: 0, onionUps: 0, legendary: false, ghostRevive: false, cursed15: false },
    earning: { hits: 0, duds: 0, garlicBought: 0, meals: 0 },
    aim: { breaths: 0, hits: 0, now: 'off' },
    revive: 0,
    reviving: null,
    reviveBlocked: false,
    reviveRate: 1,
    signals: [],
    upgrades: {},
    shop: emptyShop(),
    gambles: 0,
    junk: [],
    meals: {},
    mealsDrawn: 0,
    offendedUntil: -1,
    noGarlicUntil: 0,
    pausedBreak: false,
    hasCloves: false,
    weapon: 'breath',
    cloveLeft: 0,
    vanishLeft: 0,
    vanishCooldown: 0,
    hidden: false,
    helper: null,
    airborne: false,
    shoutLeft: 0,
    lastBreath: null,
    previousBottom: y,
    drainedLeft: 0,
    startX: x,
    startY: y,
  };
  refreshStats(player);
  return player;
}

export function createMatch({ district, waves, seed, nicks, classes = [], junk = DEFAULT_JUNK }: MatchOptions): Match {
  const layout = new ZoneLayout(district);
  const broken = new Set<string>();
  const grid = districtGrid(district, broken);
  const starts = startsOf(district);
  const players = nicks.map((nick, index) => createMatchPlayer(nick, classes[index] ?? DEFAULT_CLASS, startOf(starts, index)));
  const { width, height } = DISTRICT_OBJECTS.turpentine;
  return {
    district,
    layout,
    definitions: mergeWaves(waves, district.waves),
    dice: createDice(seed),
    frame: 0,
    phase: 'countdown',
    phaseLeft: WAVES.countdown,
    wave: 0,
    size: null,
    crew: players.length,
    queue: [],
    spawnLeft: 0,
    broken,
    firstOut: null,
    firstOpened: null,
    allOpened: null,
    open: layout.openZones(broken),
    grid,
    graph: new NavGraph(grid, VAMPIRE_REACH),
    entries: district.objects
      .filter((object): object is EntryObject => object.type === 'entry')
      .map((object) => ({ object, zone: layout.zoneOf(object) })),
    stations: district.objects.flatMap((object) => (object.type === 'station' ? [{ npc: object.npc, x: object.x, y: object.y, zone: layout.zoneOf(object) }] : [])),
    junk,
    pause: null,
    breakElapsed: 0,
    landings: district.objects.filter(({ type }) => type === 'landing').map((object) => ({ x: object.x, y: object.y, zone: layout.zoneOf(object) })),
    turpentine: district.objects.filter(({ type }) => type === 'turpentine').map(({ x, y }) => boxAt(x, y, width, height)),
    folders: [],
    threats: [],
    boss: null,
    bossesLeft: [],
    motherSpots: district.objects.filter(({ type }) => type === 'motherSpot').map((object) => ({ x: object.x, y: object.y, zone: layout.zoneOf(object) })),
    hooks: district.objects.filter(({ type }) => type === 'hook').map((object) => ({ x: object.x, y: object.y, zone: layout.zoneOf(object) })),
    helpers: [],
    cloves: [],
    clouds: [],
    trails: [],
    players,
    vampires: [],
    nextId: 1,
    fields: players.map(() => null),
    air: [],
    fieldsLeft: 0,
    history: [],
    points: 0,
    waveDowns: 0,
    time: 0,
    rankedTime: 0,
    events: [],
  };
}

/** On her feet and here: the disconnected count for nothing (§11.4). */
const isStanding = (player: MatchPlayer): boolean => player.state === 'standing' && player.awayLeft === 0;
const overlapsSpot = (spot: Box | null, box: Box): boolean => spot !== null && overlaps(spot, box);
const feetOf = ({ mover: { body } }: MatchPlayer): { x: number; y: number } => ({ x: body.x, y: body.y });

/** Vampires of the Fala still to come or still about. */
/** What is left of the Fala: Wampirki of a Mama or a boss do not count (§5.4). */
export const vampiresLeft = (match: Match): number => match.queue.length + match.vampires.filter(({ parent }) => parent === null).length;

/** The only one left of the Fala, once it has come out: the page shows where it is. */
export function lastVampire(match: Match): WaveVampire | null {
  if (match.phase !== 'wave' || vampiresLeft(match) !== 1) return null;
  return match.vampires.find(({ parent }) => parent === null) ?? null;
}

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
  // Wampirza Mama counts as one of the Fala.
  for (let at = 0; at < Math.min(wave.mothers, queue.length); at++) queue[at] = 'mother';
  shuffle(match.dice, queue);
  return wave.boss ? ['boss', ...queue] : queue;
}

/** The boss of this Fala: the one written, or one of those not met yet. The Wampirzyca knows more from Fala 20 on. */
function drawBoss(match: Match, written: WaveBoss | 'any'): WaveBoss {
  if (match.bossesLeft.length === 0) {
    match.bossesLeft = shuffle(match.dice, [...DRAWN_BOSSES]);
    // Not the same one twice in a row.
    if (match.bossesLeft.at(-1) === (match.boss === 'trytytka' ? 'trytytkaMasked' : match.boss)) match.bossesLeft.reverse();
  }
  const boss = written === 'any' ? match.bossesLeft.at(-1)! : written;
  match.bossesLeft = match.bossesLeft.filter((one) => one !== boss);
  return boss === 'trytytkaMasked' && match.wave >= WAVE_BOSS.hits.from ? 'trytytka' : boss;
}

function startWave(match: Match): void {
  match.wave++;
  const wave = waveAt(match.definitions, match.wave);
  match.size = waveSize(wave, match.crew);
  if (wave.boss !== null) match.boss = drawBoss(match, wave.boss);
  match.queue = roster(match, wave, match.size);
  match.spawnLeft = WAVES.emerge;
  match.waveDowns = 0;
  for (const player of match.players) player.ready = false;
  setPhase(match, 'wave', 0);
}

/**
 * Przerwa: the fallen stand up, the gone come back to their Punkt startu, everyone gets a heart. (§1) `healed`: after a
 * Fala bossa everyone has all her hearts back, the fallen too.
 */
function startBreak(match: Match, length: number, healed = false): void {
  match.players.forEach((player, index) => {
    player.ready = false;
    if (player.left !== null) return;
    if (player.state === 'downed') {
      standUp(player, healed ? player.maxHearts : 1);
      match.events.push({ type: 'up', player: index });
    } else if (player.state === 'out') {
      player.state = 'standing';
      player.hearts = player.maxHearts;
      player.garlic = 0;
      player.mover = createPlayer(player.startX, player.startY);
      player.previousBottom = player.startY;
      refreshStats(player);
      match.events.push({ type: 'up', player: index });
    } else {
      player.hearts = healed ? player.maxHearts : Math.min(player.maxHearts, player.hearts + 1);
    }
    player.pausedBreak = false;
    player.shop.rerolls = 0;
    player.mealsDrawn = 0;
    deal(match.dice, player.upgrades, player.shop, match.wave, player.classId);
  });
  // Ciepła zupa: a heart more to everyone near her (§7.5).
  for (const giver of match.players) {
    if (levelOf(giver.upgrades, 'warmSoup') === 0 || !isStanding(giver)) continue;
    for (const player of match.players) {
      const { body } = player.mover;
      if (isStanding(player) && Math.hypot(body.x - giver.mover.body.x, body.y - giver.mover.body.y) <= UPGRADE_EFFECTS.warmSoup.reach) {
        player.hearts = Math.min(player.maxHearts, player.hearts + 1);
      }
    }
  }
  match.breakElapsed = 0;
  match.pause = null;
  setPhase(match, 'break', length);
}

const distanceToPlayers = (match: Match, { x, y }: EntryObject): number =>
  Math.min(...match.players.filter(isStanding).map((player) => Math.hypot(player.mover.body.x - x, player.mover.body.y - y)));

/** A Punkt wejścia of an open Strefa for this type, away from the players; the farthest when all are near. (§5.4) */
function chooseEntry(match: Match, type: WaveVampireType): EntryObject | null {
  const open = match.entries.filter(({ zone }) => zone !== null && match.open.has(zone));
  const fitting = open.filter(({ object }) => (type === 'boss' || type === 'mother' ? !object.types : !object.types || object.types.includes(type)));
  const usable = (fitting.length > 0 ? fitting : open).map(({ object }) => object);
  if (usable.length === 0) return null;
  const farthest = (): EntryObject => usable.reduce((best, object) => (distanceToPlayers(match, object) > distanceToPlayers(match, best) ? object : best));
  // A boss without an Arena comes from the farthest (§6).
  if (type === 'boss') return farthest();
  const far = usable.filter((object) => distanceToPlayers(match, object) >= WAVES.entryGap * TILE);
  if (far.length > 0) return far[Math.floor(roll(match.dice) * far.length)]!;
  return farthest();
}

/** A Miejsce Mamy of an open Strefa, the farthest from the players. */
function chooseMotherSpot(match: Match): { x: number; y: number } | null {
  const open = match.motherSpots.filter(({ zone }) => zone !== null && match.open.has(zone));
  if (open.length === 0) return null;
  const away = (spot: { x: number; y: number }): number =>
    Math.min(...match.players.filter(isStanding).map((player) => Math.hypot(player.mover.body.x - spot.x, player.mover.body.y - spot.y)));
  return open.reduce((best, spot) => (away(spot) > away(best) ? spot : best));
}

/** How many of a Fala are elite: none before Fala 20, then more every 5 (§5.7). */
export function eliteShare(wave: number): number {
  if (wave < ELITE.from) return 0;
  return Math.min(ELITE.most, ELITE.share + ELITE.shareStep * Math.floor((wave - ELITE.from) / ELITE.every));
}

/** The order of a boss's attacks, as in the story (§6). */
function bossPattern(boss: WaveBoss): readonly Beat[] {
  return boss === 'trytytkaMasked' ? patternOf(['scream', 'brushes', 'shield', 'burst'], 1.5) : BOSS_PATTERNS[boss];
}

/** They have no burst of their own: after a hit they only draw back. */
const BARE_HANDED: ReadonlySet<WaveBoss> = new Set<WaveBoss>(['granny', 'commander', 'collector']);
const RETREAT: readonly Beat[] = [['hurt', 400], ['escape', 1300]];

function say(match: Match, vampire: WaveVampire, always: boolean): void {
  if (!vampire.boss || (!always && roll(match.dice) >= WAVE_BOSS.lineChance)) return;
  const lines = WAVE_BOSS.lines[vampire.boss];
  match.events.push({ type: 'line', id: vampire.id, text: lines[Math.floor(roll(match.dice) * lines.length)]! });
}

/** A Wampirek of a Mama or a helper of a boss: it does not count, and goes with her. */
function spawnChild(match: Match, parent: WaveVampire, x: number, type: 'vampling' | 'batling' = 'vampling'): void {
  const child = createVampire(match.nextId++, type, x, parent.body.y - (type === 'batling' ? 2 * TILE : 0), match.size?.speed ?? 1, roll(match.dice) * WAVES.retarget);
  child.parent = parent.id;
  match.vampires.push(child);
  match.events.push({ type: 'spawned', id: child.id, vampire: type });
}

function stepMother(match: Match, mother: WaveVampire): void {
  if (!isAwake(mother)) return;
  mother.spawnLeft -= MATCH.stepMs;
  if (mother.spawnLeft > 0) return;
  mother.spawnLeft = rollBetween(match.dice, WAVE_MOTHER.spawnEvery);
  if (match.vampires.filter(({ parent }) => parent === mother.id).length < WAVE_MOTHER.most) spawnChild(match, mother, mother.body.x);
}

function spawn(match: Match): void {
  const size = match.size!;
  if (match.queue.length === 0 || match.vampires.filter(({ parent }) => parent === null).length >= size.maxAlive) return;
  match.spawnLeft -= MATCH.stepMs;
  if (match.spawnLeft > 0) return;
  const type = match.queue[0]!;
  const arena = type === 'boss' ? match.district.objects.find((object) => object.type === 'bossArena') : undefined;
  const place = arena ?? (type === 'mother' ? chooseMotherSpot(match) : null) ?? chooseEntry(match, type);
  if (!place) return;
  match.queue.shift();
  const wave = waveAt(match.definitions, match.wave);
  match.spawnLeft = rollBetween(match.dice, wave.spawnEvery) * 1000;
  const boss = type === 'boss' ? (match.boss ??= drawBoss(match, 'any')) : null;
  const { early, full, from } = WAVE_BOSS.hits;
  const hits = boss ? Math.round((match.wave < from ? early : full) * size.bossHits) : undefined;
  const vampire = createVampire(match.nextId++, type, place.x, place.y, size.speed, roll(match.dice) * WAVES.retarget, hits);
  if (boss) {
    vampire.boss = boss;
    vampire.brain = new BossBrain(bossPattern(boss), 1, BARE_HANDED.has(boss) ? RETREAT : undefined);
    vampire.size = WAVE_BOSS.size[boss] ?? 1;
    vampire.speed *= WAVE_BOSS.pace[boss] ?? 1;
    vampire.stolen = match.players.map(() => 0);
    if (boss === 'commander') {
      vampire.armour = Math.round(vampire.hits * WAVE_BOSS.plate);
      vampire.hits -= vampire.armour;
    }
  }
  if (type === 'mother') vampire.spawnLeft = rollBetween(match.dice, WAVE_MOTHER.spawnEvery);
  if (type !== 'boss' && type !== 'mother' && roll(match.dice) < eliteShare(match.wave)) {
    makeElite(vampire, ELITES[Math.floor(roll(match.dice) * ELITES.length)]!);
  }
  match.vampires.push(vampire);
  match.events.push({ type: 'spawned', id: vampire.id, vampire: type, ...(boss ? { boss } : {}) });
  say(match, vampire, true);
}

/** Where the breath of a player reaches now; walls stop it. */
export function breathArea(match: Match, player: MatchPlayer): Box | null {
  if (!player.breath.active) return null;
  const { body, facing } = player.mover;
  const mouthX = body.x + facing * 6;
  const mouthY = body.y - BREATH.mouth;
  const row = Math.floor(mouthY / TILE);
  const longest = BREATH.reach * breathReach(player.classId, player.upgrades, player.meals);
  const height = BREATH.height * (1 + UPGRADE_EFFECTS.wide * levelOf(player.upgrades, 'wide'));
  let reach = longest;
  for (let distance = 0; distance < longest; distance++) {
    if (match.grid.isSolid(Math.floor((mouthX + facing * distance) / TILE), row)) {
      reach = Math.max(1, distance);
      break;
    }
  }
  return {
    left: facing > 0 ? mouthX : mouthX - reach,
    right: facing > 0 ? mouthX + reach : mouthX,
    top: mouthY - height / 2,
    bottom: mouthY + height / 2,
  };
}

function pay(player: MatchPlayer, brushes: number): void {
  player.brushes += brushes;
  player.earned += brushes;
}

/** Out of the match with what it threw; the sack of the Poborca is emptied. */
function remove(match: Match, vampire: WaveVampire): void {
  match.vampires.splice(match.vampires.indexOf(vampire), 1);
  match.folders = match.folders.filter(({ owner }) => owner !== vampire.id);
  match.threats = match.threats.filter(({ owner }) => owner !== vampire.id);
  vampire.stolen.forEach((brushes, index) => {
    const player = match.players[index]!;
    if (brushes === 0 || player.left !== null) return;
    player.brushes += brushes;
    match.events.push({ type: 'repaid', player: index, brushes });
  });
}

function defeat(match: Match, vampire: WaveVampire, by: number | null): void {
  remove(match, vampire);
  // Her Wampirki fall into Pigment with her (§5.4).
  const children = match.vampires.filter(({ parent }) => parent === vampire.id);
  if (children.length > 0) {
    match.vampires = match.vampires.filter(({ parent }) => parent !== vampire.id);
    match.events.push({ type: 'crumbled', ids: children.map(({ id }) => id) });
  }
  if (vampire.boss) match.events.push({ type: 'soul', x: vampire.body.x, y: vampire.body.y - vampire.body.height / 2 });
  // Wampirki of a Mama pay nothing: she would make them for ever. Elitarne pay twice.
  const worth = vampire.parent !== null ? 0 : vampire.elite ? 2 : 1;
  const [brushes, points] = WAVE_REWARDS[vampire.type].map((value) => value * worth) as [number, number];
  const cycle = Math.max(1, Math.floor(match.wave / 10));
  if (vampire.type === 'boss') {
    for (const player of match.players) if (isStanding(player)) pay(player, brushes);
    match.points += points * cycle;
    match.events.push({ type: 'defeated', id: vampire.id, by, brushes, points: points * cycle });
  } else {
    const killer = by === null ? null : match.players[by]!;
    // Łowczyni and Krucha pay more Pędzle, Wampirzy magnes more Punkty (§7.7, §7.8).
    const level = (id: UpgradeId): number => (killer ? levelOf(killer.upgrades, id) : 0);
    const paid = Math.round(brushes * (1 + UPGRADE_EFFECTS.huntress * level('huntress') + UPGRADE_EFFECTS.fragile * level('fragile')));
    const scored = points * (level('magnet') > 0 ? 2 : 1);
    if (killer) pay(killer, paid);
    match.points += scored;
    match.events.push({ type: 'defeated', id: vampire.id, by, brushes: paid, points: scored });
  }
  if (by !== null) match.players[by]!.kills++;
}

function strike(match: Match, vampire: WaveVampire, kind: 'breath' | 'stomp' | 'trail', by: number): HitResult {
  // A boss behind its shield, up as a bat, or just hit takes nothing.
  if (vampire.brain && (BOSS_AWAY.has(vampire.brain.move) || vampire.brain.move === 'shield' || vampire.brain.move === 'shawl' || vampire.brain.shaken)) return 'none';
  const masked = levelOf(match.players[by]!.upgrades, 'mask') > 0;
  // An Inteligentny jumps aside from what would hurt it.
  if (kind !== 'trail' && !(kind === 'breath' && WAVE_VAMPIRES[vampire.type].breathProof && !masked) && dodge(vampire, match.players[by]!.mover.body.x, match.grid)) return 'none';
  const result = hitVampire(vampire, kind, masked);
  if (result === 'hurt' && vampire.brain) {
    vampire.brain.hurt();
    say(match, vampire, false);
  }
  if (result === 'defeated') defeat(match, vampire, by);
  else if (result === 'armour') {
    match.events.push({ type: 'armour', id: vampire.id });
    scareVampire(vampire, match.players[by]!.mover.body.x);
  }
  return result;
}

/** A boss up in the air: nobody touches it, and it touches nobody. */
const BOSS_AWAY = new Set<BossMove>(['bat', 'fly']);
const isAway = (vampire: WaveVampire): boolean => vampire.brain !== null && BOSS_AWAY.has(vampire.brain.move);

/** The player nearest to a boss it may see. */
function bossAim(match: Match, boss: WaveVampire): { index: number; x: number; y: number } | null {
  let best: { index: number; x: number; y: number } | null = null;
  let bestDistance = Infinity;
  match.players.forEach((player, index) => {
    if (!isStanding(player) || player.hidden) return;
    const { x, y } = player.mover.body;
    const distance = Math.hypot(x - boss.body.x, y - boss.body.y);
    if (distance < bestDistance) {
      best = { index, x, y };
      bestDistance = distance;
    }
  });
  return best;
}

function threaten(match: Match, boss: WaveVampire, thrown: readonly Thrown[]): void {
  for (const one of thrown) match.threats.push({ id: match.nextId++, owner: boss.id, source: sourceOf(boss), ...one });
}

/** What goes on while a move of a boss lasts: the Prababcia rolls yarn, the sack of the Poborca pulls. */
function bossGoesOn(match: Match, boss: WaveVampire): void {
  const { body, brain } = boss;
  if (brain!.move === 'roll') {
    boss.beatLeft -= MATCH.stepMs;
    if (boss.beatLeft > 0) return;
    boss.beatLeft = BOSS_ATTACKS.yarn.every;
    threaten(match, boss, [yarnFrom(body, boss.facing, roll(match.dice))]);
  }
  if (brain!.move === 'sack') for (const player of match.players) if (isStanding(player)) player.drift = pullOf(body, player.mover.body);
}

/** What a boss's move does as it begins (§6): the warnings come first, so it can be read. */
function bossMove(match: Match, boss: WaveVampire, previous: BossMove): void {
  const move = boss.brain!.move;
  const aim = bossAim(match, boss);
  const { body } = boss;
  const seen = match.players.filter((player) => isStanding(player) && !player.hidden);
  boss.beatLeft = 0;
  if (aim && (isWarning(move) || move === 'dash')) boss.facing = aim.x < body.x ? -1 : 1;
  const within = (reach: number, keep: (player: MatchPlayer) => boolean = () => true): void => {
    match.players.forEach((player, index) => {
      const { x, y } = player.mover.body;
      if (isStanding(player) && keep(player) && Math.hypot(x - body.x, y - body.y) <= reach) hurt(match, player, index, boss, sourceOf(boss));
    });
  };
  const land = (): void => {
    if (diveDown(boss)) within(WAVE_BOSS.dive);
  };
  if (!isWarning(move) && move !== 'rest') match.events.push({ type: 'attack', id: boss.id, move });
  switch (move) {
    case 'scream':
      within(WAVE_BOSS.scream);
      break;
    case 'burst':
      within(WAVE_BOSS.burst);
      break;
    case 'hair':
      within(WAVE_BOSS.hair, (player) => Math.sign(player.mover.body.x - body.x) === boss.facing);
      break;
    case 'flash':
      // Vladimir's camera: only those who look at him.
      within(WAVE_BOSS.flash, (player) => Math.sign(body.x - player.mover.body.x) === player.mover.facing);
      break;
    case 'throw':
      for (const { mover } of seen) {
        // The Komendant throws a whole file at each.
        for (const spread of boss.boss === 'commander' ? [-52, 0, 52] : [0]) throwFolder(match, boss, { x: mover.body.x + spread, y: mover.body.y });
      }
      break;
    case 'call': {
      const room = WAVE_BOSS.mostCalled - match.vampires.filter(({ parent }) => parent === boss.id).length;
      for (let at = 0; at < Math.min(room, BOSS_ATTACKS.called); at++) {
        const x = body.x + (at - 1) * TILE * 2.5;
        const inside = !match.grid.isSolid(Math.floor(x / TILE), Math.floor(body.y / TILE) - 3);
        spawnChild(match, boss, inside ? x : body.x, 'batling');
      }
      break;
    }
    case 'leap':
      leapAt(boss, aim, BOSS_ATTACKS.leap);
      break;
    case 'slam':
      match.events.push({ type: 'slammed', x: Math.round(body.x), y: Math.round(body.y) });
      threaten(match, boss, shockwavesFrom(body));
      break;
    case 'stamp':
      threaten(match, boss, seen.map(({ mover }) => stampOn(mover.body)));
      break;
    case 'coins':
      threaten(match, boss, coinsFrom(body));
      break;
    case 'summon':
      for (let at = 0; at < WAVE_BOSS.summon; at++) spawnChild(match, boss, body.x + (at - 0.5) * TILE * 2);
      break;
    case 'dive':
      land();
      break;
    case 'escape':
      boss.fleeLeft = 1300;
      boss.fleeFrom = aim?.x ?? body.x - boss.facing;
      break;
    default:
      if (previous === 'fly') land();
  }
}

/** A boss goes through its pattern; it walks after the players only between attacks. */
function stepBoss(match: Match, boss: WaveVampire, chase: Chase): boolean {
  const brain = boss.brain!;
  if (boss.emergeLeft > 0) return stepVampire(boss, chase, MATCH.stepMs);
  const previous = brain.move;
  if (brain.update(MATCH.stepMs)) bossMove(match, boss, previous);
  bossGoesOn(match, boss);
  const { body } = boss;
  if (brain.move === 'rest' || brain.move === 'glide' || brain.move === 'escape') return stepVampire(boss, chase, MATCH.stepMs);
  if (BOSS_AWAY.has(brain.move)) {
    flyOver(boss, match.grid, bossAim(match, boss), brain.remaining, WAVE_BOSS.fly, MATCH.stepMs);
    return true;
  }
  boss.shakenLeft = Math.max(0, boss.shakenLeft - MATCH.stepMs);
  boss.stuckLeft = WAVES.stuck;
  boss.gather = null;
  Object.assign(boss, { leap: null, edge: null });
  body.allowGravity = true;
  if (brain.move !== 'leap') body.velocityX = brain.move === 'dash' ? boss.facing * boss.speed * WAVE_BOSS.dash : 0;
  stepBody(body, match.grid, MATCH.stepMs);
  // A wall ends Vladimir's Zryw.
  if (brain.move === 'dash' && (boss.facing < 0 ? body.blocked.left : body.blocked.right)) brain.next();
  if (brain.move === 'leap' && body.blocked.down && body.velocityY >= 0) {
    brain.next();
    bossMove(match, boss, 'leap');
  }
  return true;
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

const sourceOf = (vampire: WaveVampire): HitSource => vampire.boss ?? (vampire.type as Exclude<WaveVampireType, 'boss'>);

/** A vampire (`by`), or something else (`source`), touched her. */
function hurt(match: Match, player: MatchPlayer, index: number, by: WaveVampire | null, source: HitSource): void {
  if (player.invulnerableLeft > 0) return;
  player.invulnerableLeft = WAVES.invulnerable;
  // Kulki ziemniaczane z rybą (§19.2): it misses, and she has the same moment of safety, or the next step would hit.
  if (source !== 'turpentine' && hasMeal(player.meals, 'fishBalls') && roll(match.dice) < MEALS.effects.fishBalls) {
    if (by) by.restLeft = WAVES.biteRest;
    match.events.push({ type: 'dodged', player: index });
    return;
  }
  player.earning.hits++;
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
    match.events.push({ type: 'hurt', player: index, lost: 'garlic', by: source });
    return;
  }
  player.hearts--;
  match.events.push({ type: 'hurt', player: index, lost: 'heart', by: source });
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

/** Into the sack of the Poborca: some of her Pędzle in place of a heart. */
function rob(match: Match, boss: WaveVampire, player: MatchPlayer, index: number): void {
  if (player.invulnerableLeft > 0) return;
  player.invulnerableLeft = WAVES.invulnerable;
  const brushes = stolenOf(player.brushes);
  if (brushes === 0) return;
  player.brushes -= brushes;
  boss.stolen[index]! += brushes;
  match.events.push({ type: 'robbed', player: index, brushes });
}

/** The nearest fallen player she can reach, by feet. */
function fallenNear(match: Match, reviver: MatchPlayer): number | null {
  let best: number | null = null;
  let bestDistance = Infinity;
  match.players.forEach((player, index) => {
    if (player === reviver || player.state !== 'downed' || player.awayLeft > 0) return;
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

/** Klasy a player's match gives her account for good (§17.4), also those she has already. */
export function earnedClasses(player: MatchPlayer): EarnedClass[] {
  const { hits, duds, garlicBought, meals } = player.earning;
  const counts: Record<EarnedClass, number> = { medic: player.revives, tank: hits, gambler: duds, garlicFan: garlicBought, foodie: meals, fencer: 0 };
  return (Object.keys(counts) as EarnedClass[]).filter((id) => counts[id] >= CLASS_UNLOCKS[id]);
}

/** Osiągnięcia of Fale proven by a player's match that ended with `wave` beaten (§15.2). */
export function featsOf(match: Match, index: number, wave: number): FaleFeat[] {
  const { feats } = match.players[index]!;
  const whole = isWhole(match.players[index]!);
  const proven: [FaleFeat, boolean][] = [
    ['legendary', feats.legendary],
    ['ghostRevive', feats.ghostRevive],
    ['blanks', feats.blanks >= 3],
    ['onions', feats.onionUps >= 5],
    ['cursed', feats.cursed15],
    ['fullTeam', whole && match.players.filter(isWhole).length >= 4 && wave >= 10 && (match.firstOut === null || match.firstOut > 10)],
    ['allZones', whole && match.allOpened !== null && match.allOpened < 10],
    ['closedZones', whole && wave >= 15 && (match.firstOpened === null || match.firstOpened > 15)],
  ];
  return proven.flatMap(([feat, yes]) => (yes ? [feat] : []));
}

/** §11.4: a socket closed, opened again, or a player who left the match for good. */
function presence(match: Match, index: number, what: 'away' | 'back' | 'quit', keep: number = DISCONNECT.back): void {
  const player = match.players[index]!;
  if (match.phase === 'over') return;
  if (player.arriving) {
    // Nobody misses her yet: only whether she will come in.
    if (what === 'quit') leave(match, index);
    else player.awayLeft = what === 'away' ? player.awayLeft || keep : 0;
    return;
  }
  if (player.left !== null) return;
  if (what === 'quit') {
    leave(match, index);
  } else if (what === 'away' && player.awayLeft === 0) {
    player.awayLeft = keep;
    player.reviving = null;
    player.revive = 0;
    match.events.push({ type: 'away', player: index });
  } else if (what === 'back' && player.awayLeft > 0) {
    player.awayLeft = 0;
    player.invulnerableLeft = Math.max(player.invulnerableLeft, DISCONNECT.safe);
    match.events.push({ type: 'back', player: index });
  }
}

/** Gone for good: her Pędzle and Ulepszenia with her (§11.4). */
function leave(match: Match, index: number): void {
  const player = match.players[index]!;
  if (player.arriving) {
    player.arriving = false;
    player.awayLeft = 0;
    match.events.push({ type: 'gone', player: index });
    return;
  }
  player.left = match.wave;
  player.state = 'out';
  player.awayLeft = 0;
  player.brushes = 0;
  player.upgrades = {};
  player.meals = {};
  player.reviving = null;
  player.revive = 0;
  player.onionLeft = 0;
  player.ready = true;
  refreshStats(player);
  match.events.push({ type: 'gone', player: index });
}

/** One more player for a match that goes on: she watches until the Przerwa. Her place is the last of `players`. */
export function admit(match: Match, nick: string, classId: ClassId): void {
  const player = createMatchPlayer(nick, classId, startOf(startsOf(match.district), match.players.length));
  match.players.push(Object.assign(player, waiting(match.wave), { state: 'out' as const, garlic: 0 }));
  match.fields.push(null);
}

/** One who had left for good comes back to her place, also from the next Przerwa. */
export function readmit(match: Match, index: number): void {
  const player = match.players[index]!;
  if (player.left === null) return;
  player.arriving = true;
  player.awayLeft = 0;
}

/** Into the Przerwa, or the countdown before the first one, with a part of what the others have earned. */
function arrive(match: Match, index: number): void {
  const player = match.players[index]!;
  const mates = match.players.filter(({ left }) => left === null);
  const first = !player.entered;
  settle(player, match.wave);
  player.gift = mates.length === 0 ? 0 : Math.round((LATE.share * mates.reduce((sum, { earned, gift }) => sum + earned + gift, 0)) / mates.length);
  Object.assign(player, { state: 'standing', brushes: player.gift, garlic: WAVES.garlic, invulnerableLeft: DISCONNECT.safe, ready: false, previousBottom: player.startY });
  player.mover = createPlayer(player.startX, player.startY);
  refreshStats(player);
  player.hearts = player.maxHearts;
  if (match.phase === 'break') {
    deal(match.dice, player.upgrades, player.shop, match.wave, player.classId);
    // Only the first time, so that nobody holds the team up by going in and out.
    if (first) match.phaseLeft = Math.max(match.phaseLeft, LATE.breakLeast);
  }
  match.crew = Math.max(match.crew, mates.length + 1);
  match.events.push({ type: 'joined', player: index, brushes: player.gift });
}

/** The disconnected have a minute to come back, a minimised phone longer. */
function stepAway(match: Match): void {
  match.players.forEach((player, index) => {
    if (player.awayLeft === 0) return;
    player.awayLeft = Math.max(0, player.awayLeft - MATCH.stepMs);
    if (player.awayLeft === 0) leave(match, index);
  });
}

/** Everyone holding Interakcja over a fallen player raises her, faster together (§3.3). */
function stepRevives(match: Match): void {
  match.players.forEach((fallen, index) => {
    if (fallen.state !== 'downed') return;
    const helpers = match.players.flatMap((player, at) => (isStanding(player) && player.reviving === index ? [at] : []));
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
    // Czosnek na drogę (§7.5).
    fallen.garlic = helpers.some((at) => levelOf(match.players[at]!.upgrades, 'garlicGift') > 0) ? 1 : 0;
    // Niewidzialna ręka (§15.2): raised under Zniknięcie with three vampires about.
    const { body } = fallen.mover;
    const near = match.vampires.filter((vampire) => Math.hypot(vampire.body.x - body.x, vampire.body.y - body.y) <= 4 * TILE).length;
    for (const at of helpers) {
      const helper = match.players[at]!;
      if (helper.hidden && near >= 3) helper.feats.ghostRevive = true;
      pay(helper, WAVE_REWARDS.revive[0]);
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
    if (!match.open.has(zone)) {
      match.firstOpened ??= match.wave;
      match.events.push({ type: 'opened', zone, name: match.layout.zone(zone)?.name ?? zone });
    }
  }
  match.open = open;
  if (open.size >= match.layout.zones.length) match.allOpened ??= match.wave;
  match.graph = new NavGraph(match.grid, VAMPIRE_REACH);
  match.fieldsLeft = 0;
  // Their edges belong to the old graph.
  for (const vampire of match.vampires) {
    vampire.edge = null;
    vampire.leap = null;
    vampire.gather = null;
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
    // The disconnected stand still where they were; their time on the floor waits for them too.
    if (player.state === 'out' || player.awayLeft > 0) return;
    const input = frozen ? NO_INPUT : (inputs[index] ?? NO_INPUT);
    const pressed = (key: 'vanish' | 'interact'): boolean => Boolean(input[key]) && !player.mover.held[key];
    stepVanish(match, player, index, pressed('vanish'));
    if (pressed('interact')) placeHelper(match, player, index);
    player.invulnerableLeft = Math.max(0, player.invulnerableLeft - MATCH.stepMs);
    player.previousBottom = player.mover.body.y;
    if (player.state === 'downed' && player.onionLeft > 0) {
      player.onionLeft -= MATCH.stepMs;
      if (player.onionLeft <= 0) {
        standUp(player, WAVES.onionHearts);
        player.feats.onionUps++;
        match.events.push({ type: 'up', player: index });
      }
    } else if (player.state === 'downed') {
      player.downedLeft -= MATCH.stepMs;
      if (player.downedLeft <= 0) {
        player.state = 'out';
        player.revive = 0;
        match.firstOut ??= match.wave;
        match.events.push({ type: 'out', player: index });
        return;
      }
    }
    const moved = stepCharacter(player, input, match.grid, MATCH.stepMs, false, player.reviving !== null);
    if (player.state === 'downed') return;
    if (moved.breathed) {
      match.events.push({ type: 'breath', player: index });
      player.aim.now = match.phase === 'wave' ? 'miss' : 'off';
      if (match.phase === 'wave') player.aim.breaths++;
    }
    if (moved.jumped) match.events.push({ type: 'jump', player: index, air: moved.jumped === 'air' });
    if (moved.dashed) match.events.push({ type: 'dash', player: index });
    if (moved.threw) throwCloves(match, player, index);
    // An attack ends Zniknięcie (§7.3).
    if (moved.breathed || moved.dashed || moved.threw) appear(match, player, index);
    breakBlocks(match, player);
    afterMoving(match, player, index, moved.jumped === 'air');
  });
}

/** Numbers that follow from her Klasa, Ulepszenia and Posiłki: at the start, again after each one, and when she comes back in (§7). */
function refreshStats(player: MatchPlayer): void {
  const level = (id: UpgradeId): number => levelOf(player.upgrades, id);
  const { mover, breath, classId, upgrades, meals } = player;
  mover.canDash = level('red') > 0;
  mover.dash.time = level('red') >= 2 ? UPGRADE_EFFECTS.red.dashTime : HEROINE.dash.time;
  mover.dash.cooldown = level('red') >= 2 ? UPGRADE_EFFECTS.red.dashCooldown : HEROINE.dash.cooldown;
  mover.jump.airJumps = level('yellow') >= 3 ? 2 : level('yellow') >= 1 ? 1 : 0;
  mover.runSpeed = runSpeedOf(classId, upgrades, meals);
  mover.jump.speed = jumpSpeedOf(classId, upgrades, meals);
  breath.duration = BREATH.duration * (1 + UPGRADE_EFFECTS.long * level('long'));
  breath.cooldown = breathCooldownOf(classId, upgrades);
  player.hasCloves = level('cloves') > 0;
  const stats = statsOf(classId);
  player.reviveRate = stats.reviveRate + level('quickHands') + mealPart(meals, 'dumplings');
  player.maxGarlic = stats.garlic + level('stock');
}

/** Zniknięcie of Błękit (§7.3): untouchable for its time, unseen until she attacks. */
function stepVanish(match: Match, player: MatchPlayer, index: number, pressed: boolean): void {
  if (player.vanishLeft > 0) {
    player.vanishLeft -= MATCH.stepMs;
    if (player.vanishLeft <= 0) {
      player.vanishLeft = 0;
      player.vanishCooldown = UPGRADE_EFFECTS.blue.cooldown[levelOf(player.upgrades, 'blue') - 1] ?? 0;
      appear(match, player, index);
    }
    return;
  }
  player.vanishCooldown = Math.max(0, player.vanishCooldown - MATCH.stepMs);
  const level = levelOf(player.upgrades, 'blue');
  if (!pressed || level === 0 || !isStanding(player) || player.vanishCooldown > 0) return;
  player.vanishLeft = UPGRADE_EFFECTS.blue.time[level - 1]!;
  player.hidden = true;
  player.invulnerableLeft = Math.max(player.invulnerableLeft, player.vanishLeft);
  for (const vampire of match.vampires) {
    if (vampire.target !== index) continue;
    vampire.target = null;
    vampire.targetCost = Infinity;
    if (level >= 3) vampire.restLeft = Math.max(vampire.restLeft, UPGRADE_EFFECTS.blue.confused);
  }
  match.events.push({ type: 'vanished', player: index });
}

function appear(match: Match, player: MatchPlayer, index: number): void {
  if (!player.hidden) return;
  player.hidden = false;
  match.events.push({ type: 'appeared', player: index });
}

/** A Pomocnik she holds goes up on a free Haczyk she stands at, in a Przerwa or a Fala (§7.6). */
function placeHelper(match: Match, player: MatchPlayer, index: number): void {
  if (!player.helper || !isStanding(player) || (match.phase !== 'break' && match.phase !== 'wave')) return;
  const hook = freeHook(match, player.mover.body);
  if (!hook) return;
  match.helpers.push({ id: match.nextId++, owner: index, kind: player.helper, x: hook.x, y: hook.y, until: match.wave + 1, healLeft: UPGRADE_EFFECTS.helper.diyaEvery });
  match.events.push({ type: 'placed', player: index, kind: player.helper });
  player.helper = null;
}

/** A Haczyk of an open Strefa near these feet with no Pomocnik on it. */
export function freeHook(
  match: Pick<Match, 'hooks' | 'open'> & { helpers: readonly { x: number; y: number }[] },
  { x, y }: { x: number; y: number },
): { x: number; y: number } | null {
  return (
    match.hooks.find(
      (one) =>
        one.zone !== null &&
        match.open.has(one.zone) &&
        Math.abs(one.x - x) <= UPGRADE_EFFECTS.helper.hook &&
        Math.abs(one.y - y) <= TILE &&
        !match.helpers.some((helper) => helper.x === one.x && helper.y === one.y),
    ) ?? null
  );
}

const nearVampires = (match: Match, x: number, y: number, reach: number): WaveVampire[] =>
  match.vampires.filter((vampire) => Math.hypot(vampire.body.x - x, vampire.body.y - vampire.body.height / 2 - y) <= reach);

/** Żółć II, Czerwień III and Okrzyk Dadi: what her moving does around her. */
function afterMoving(match: Match, player: MatchPlayer, index: number, jumpedInAir: boolean): void {
  const { body, dash } = player.mover;
  if (jumpedInAir && levelOf(player.upgrades, 'yellow') >= 2) player.airborne = true;
  if (player.airborne && body.blocked.down) {
    player.airborne = false;
    for (const vampire of nearVampires(match, body.x, body.y - body.height / 2, UPGRADE_EFFECTS.yellow.landingPush)) scareVampire(vampire, body.x);
    match.events.push({ type: 'pushed', player: index });
  }
  if (dash.active && levelOf(player.upgrades, 'red') >= 3) {
    match.trails.push({ owner: index, box: bodyBox(body), left: UPGRADE_EFFECTS.red.trailTime, hit: [] });
  }
  if (player.reviving !== null && levelOf(player.upgrades, 'dadiShout') > 0) {
    player.shoutLeft -= MATCH.stepMs;
    if (player.shoutLeft <= 0) {
      player.shoutLeft = UPGRADE_EFFECTS.dadiShout.every;
      for (const vampire of nearVampires(match, body.x, body.y - body.height / 2, UPGRADE_EFFECTS.dadiShout.reach)) scareVampire(vampire, body.x);
    }
  } else {
    player.shoutLeft = 0;
  }
}

/** Ząbki czosnku: one, or three in a fan with Seria, over an arc (§7.4). */
function throwCloves(match: Match, player: MatchPlayer, index: number): void {
  const { body, facing } = player.mover;
  const { speedX, speedY, fan } = UPGRADE_EFFECTS.clove;
  const count = levelOf(player.upgrades, 'series') > 0 ? 3 : 1;
  for (let at = 0; at < count; at++) {
    const lift = count === 1 ? 1 : 1 + (at - 1) * fan * 2;
    match.cloves.push({
      id: match.nextId++,
      owner: index,
      x: body.x + facing * 6,
      y: body.y - BREATH.mouth,
      velocityX: facing * speedX,
      velocityY: -speedY * lift,
      bounced: false,
      mineLeft: null,
    });
  }
  match.events.push({ type: 'threw', player: index });
}

const cloveBox = ({ x, y }: Clove): Box => boxAt(x, y + UPGRADE_EFFECTS.clove.size / 2, UPGRADE_EFFECTS.clove.size, UPGRADE_EFFECTS.clove.size);

/** Rozprysk, and every Mina: the vampires near it are hit too. */
function burst(match: Match, clove: Clove): void {
  for (const vampire of nearVampires(match, clove.x, clove.y, UPGRADE_EFFECTS.clove.splash)) {
    if (match.vampires.includes(vampire)) strike(match, vampire, 'breath', clove.owner);
  }
}

function stepCloves(match: Match): void {
  const seconds = MATCH.stepMs / 1000;
  const solid = (x: number, y: number): boolean => match.grid.isSolid(Math.floor(x / TILE), Math.floor(y / TILE));
  for (const clove of [...match.cloves]) {
    const owner = match.players[clove.owner]!;
    const gone = (): void => void match.cloves.splice(match.cloves.indexOf(clove), 1);
    const box = cloveBox(clove);
    const hit = match.vampires.find((vampire) => isAwake(vampire) && overlaps(vampireBox(vampire), box));
    if (clove.mineLeft !== null) {
      clove.mineLeft -= MATCH.stepMs;
      if (hit) burst(match, clove);
      if (hit || clove.mineLeft <= 0) gone();
      continue;
    }
    if (hit) {
      strike(match, hit, 'breath', clove.owner);
      if (levelOf(owner.upgrades, 'splash') > 0) burst(match, clove);
      gone();
      continue;
    }
    clove.velocityY += UPGRADE_EFFECTS.clove.gravity * seconds;
    const x = clove.x + clove.velocityX * seconds;
    const y = clove.y + clove.velocityY * seconds;
    if (solid(x, y)) {
      if (levelOf(owner.upgrades, 'ricochet') > 0 && !clove.bounced) {
        // Rykoszet: once, off the side it hit.
        clove.bounced = true;
        const side = solid(x, clove.y);
        const floor = solid(clove.x, y);
        if (side || !floor) clove.velocityX = -clove.velocityX;
        if (floor || !side) clove.velocityY = -clove.velocityY * 0.6;
      } else if (levelOf(owner.upgrades, 'mine') > 0) {
        clove.mineLeft = UPGRADE_EFFECTS.clove.mineTime;
      } else {
        gone();
      }
      continue;
    }
    clove.x = x;
    clove.y = y;
    if (y > match.grid.height + TILE) gone();
  }
}

/** Chmury and the trail of Czerwień III: each hurts a vampire once (§7.3, §7.4). */
function stepHazards(match: Match): void {
  for (const [list, kind] of [
    [match.clouds, 'breath'],
    [match.trails, 'trail'],
  ] as const) {
    for (const hazard of list) {
      hazard.left -= MATCH.stepMs;
      for (const vampire of [...match.vampires]) {
        if (hazard.hit.includes(vampire.id) || !overlaps(vampireBox(vampire), hazard.box)) continue;
        hazard.hit.push(vampire.id);
        strike(match, vampire, kind, hazard.owner);
      }
    }
  }
  match.clouds = match.clouds.filter(({ left }) => left > 0);
  match.trails = match.trails.filter(({ left }) => left > 0);
}

/** Wianek keeps vampires out, but not Służby; Lampka diya gives a heart every 10 s (§7.6). */
function stepHelpers(match: Match): void {
  const { reach, diyaEvery } = UPGRADE_EFFECTS.helper;
  for (const helper of match.helpers) {
    const y = helper.y - TILE / 2;
    if (helper.kind === 'wreath') {
      for (const vampire of nearVampires(match, helper.x, y, reach)) {
        if (vampire.type !== 'specialVampire' && vampire.type !== 'boss') scareVampire(vampire, helper.x);
      }
      continue;
    }
    helper.healLeft -= MATCH.stepMs;
    if (helper.healLeft > 0) continue;
    helper.healLeft = diyaEvery;
    match.players.forEach((player, index) => {
      const { body } = player.mover;
      if (!isStanding(player) || player.hearts >= player.maxHearts || Math.hypot(body.x - helper.x, body.y - TILE / 2 - y) > reach) return;
      player.hearts++;
      match.events.push({ type: 'healed', player: index });
    });
  }
}

/** Odrzut: the breath pushes a vampire, unless a wall stands behind it (§7.4). */
function push(match: Match, vampire: WaveVampire, distance: number): void {
  if (vampire.type === 'boss' || distance === 0) return;
  const { body } = vampire;
  const x = body.x + distance;
  const edge = x + (Math.sign(distance) * body.width) / 2;
  const column = Math.floor(edge / TILE);
  for (let row = Math.floor((body.y - body.height) / TILE); row <= Math.floor((body.y - 1) / TILE); row++) {
    if (match.grid.isSolid(column, row)) return;
  }
  body.x = x;
}

function stepVampires(match: Match): void {
  for (const player of match.players) player.drift = 0;
  match.fieldsLeft -= MATCH.stepMs;
  if (match.fieldsLeft <= 0) {
    match.fieldsLeft = WAVES.retarget;
    match.fields = match.players.map((player) => {
      if (!isStanding(player)) return null;
      const segment = segmentOf(match.graph, player.mover.body);
      return segment ? new PathField(match.graph, segment, player.mover.body.x) : null;
    });
    match.air = match.vampires.some(({ type }) => isFlier(type))
      ? match.players.map((player) => {
          const { x, y, height } = player.mover.body;
          return isStanding(player) ? new AirField(match.grid, { x, y: y - height / 2 }) : null;
        })
      : [];
  }
  const chase: Chase = {
    graph: match.graph,
    grid: match.grid,
    targets: match.players.map((player) => (isStanding(player) && !player.hidden ? feetOf(player) : null)),
    pull: match.players.map((player) => (levelOf(player.upgrades, 'magnet') > 0 ? 1 / (1 + UPGRADE_EFFECTS.magnet) : 1)),
    fields: match.fields,
    air: match.air,
    landings: match.landings.filter(({ zone }) => zone !== null && match.open.has(zone)),
    guards: match.players.map((player) => {
      const { body } = player.mover;
      const ready = player.garlic > 0 && player.weapon === 'breath' && (player.breath.active || player.breath.cooldownFraction === 0);
      return isStanding(player) && !player.hidden
        ? { reach: ready ? BREATH.reach * breathReach(player.classId, player.upgrades, player.meals) + 6 : 0, falling: body.velocityY > 0 && !body.blocked.down }
        : null;
    }),
    dice: match.dice,
  };
  for (const vampire of [...match.vampires]) {
    if (!match.vampires.includes(vampire)) continue;
    if (vampire.type === 'mother') stepMother(match, vampire);
    const going = vampire.brain ? stepBoss(match, vampire, chase) : stepVampire(vampire, chase, MATCH.stepMs);
    if (vampire.throwAt) {
      throwFolder(match, vampire, vampire.throwAt);
      vampire.throwAt = null;
    }
    if (going) continue;
    // Stuck: back to the queue, to come out somewhere else; a Wampirek of a Mama just goes.
    remove(match, vampire);
    if (vampire.parent === null) match.queue.push(vampire.type);
  }
  stepFolders(match);
  match.threats = moveThreats(match.threats, match.grid, MATCH.stepMs, ({ x, y, height }) => match.events.push({ type: 'stamped', x: Math.round(x), y: Math.round(y + height / 2) }));
  match.history.push(match.vampires.map((vampire) => ({ id: vampire.id, box: vampireBox(vampire) })));
  if (match.history.length > MAX_LAG + 1) match.history.shift();
}

/** The most a breath is judged in the past: 150 ms. */
export const MAX_LAG = Math.round(150 / MATCH.stepMs);

/** Where a player `lag` steps behind saw this vampire. */
function seenBox(match: Match, vampire: WaveVampire, lag: number): Box {
  if (lag <= 0) return vampireBox(vampire);
  const past = match.history[match.history.length - 1 - Math.min(lag, MAX_LAG)];
  return past?.find(({ id }) => id === vampire.id)?.box ?? vampireBox(vampire);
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
    if (area) {
      match.folders = match.folders.filter((folder) => !overlaps(folderBox(folder), area));
      match.threats = match.threats.filter((threat) => !SWEPT.has(threat.kind) || !overlaps(threatBox(threat), area));
    }
    const cloud = levelOf(player.upgrades, 'cloud');
    if (!area && player.lastBreath && cloud > 0) {
      // Chmura: the breath stays where it reached, a little bigger at III.
      const grow = UPGRADE_EFFECTS.cloud.grow[cloud - 1]!;
      const { left, right, top, bottom } = player.lastBreath;
      const [x, y, width, height] = [(left + right) / 2, (top + bottom) / 2, (right - left) * grow, (bottom - top) * grow];
      const box = { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
      match.clouds.push({ owner: index, box, left: UPGRADE_EFFECTS.cloud.time[cloud - 1]!, hit: [] });
    }
    player.lastBreath = area;
    if (area) {
      const { facing } = player.mover;
      const near = { ...area, left: area.left - (facing < 0 ? TILE : 0), right: area.right + (facing > 0 ? TILE : 0) };
      const pushed = levelOf(player.upgrades, 'push');
      for (const vampire of [...match.vampires]) {
        const seen = seenBox(match, vampire, player.lag);
        if (overlaps(seen, area)) {
          if (strike(match, vampire, 'breath', index) !== 'none' && player.aim.now === 'miss') {
            player.aim.now = 'hit';
            player.aim.hits++;
          }
          if (pushed > 0 && match.vampires.includes(vampire)) push(match, vampire, (facing * UPGRADE_EFFECTS.push[pushed - 1]! * MATCH.stepMs) / 1000);
        }
        if (match.vampires.includes(vampire) && overlaps(seen, near)) scareVampire(vampire, player.mover.body.x);
      }
    }
    const heads = match.players.filter((other) => other !== player && isStanding(other)).map((other) => bodyBox(other.mover.body));
    if (bounceOffHeads(player.mover, player.previousBottom, heads) !== null) match.events.push({ type: 'boost', player: index });
    const { body } = player.mover;
    const box = bodyBox(body);
    const stomped = match.vampires.filter(
      (vampire) => isAwake(vampire) && !isAway(vampire) && !WAVE_VAMPIRES[vampire.type].stompProof && isStomp(player.previousBottom, box, vampireBox(vampire)) && !dodge(vampire, body.x, match.grid),
    );
    if (stomped.length > 0) {
      for (const vampire of stomped) strike(match, vampire, 'stomp', index);
      bouncePlayer(player.mover, player.mover.held.jump ? STOMP.highBounceSpeed : STOMP.bounceSpeed);
      appear(match, player, index);
      match.events.push({ type: 'stomp', player: index });
      return;
    }
    player.drainedLeft = Math.max(0, player.drainedLeft - MATCH.stepMs);
    if (player.garlic > 0 && player.drainedLeft === 0 && match.vampires.some((vampire) => overlapsSpot(lightSpot(vampire), box))) {
      player.garlic--;
      player.drainedLeft = WAVE_TRAITS.light.drainRest;
      match.events.push({ type: 'drained', player: index });
    }
    const biter = match.vampires.find((vampire) => isAwake(vampire) && !isAway(vampire) && vampire.dodgeLeft <= 0 && overlaps(vampireBox(vampire), box)) ?? null;
    const folder = match.folders.find((one) => overlaps(folderBox(one), box));
    if (folder && player.invulnerableLeft <= 0) match.folders.splice(match.folders.indexOf(folder), 1);
    if (biter?.brain?.move === 'sack') {
      rob(match, biter, player, index);
      return;
    }
    const threat = match.threats.find((one) => one.wait === 0 && overlaps(threatBox(one), box));
    if (threat && player.invulnerableLeft <= 0 && !LASTING.has(threat.kind)) match.threats.splice(match.threats.indexOf(threat), 1);
    if (!biter && !folder && threat) hurt(match, player, index, null, threat.source);
    else if (biter || folder || match.turpentine.some((puddle) => overlaps(puddle, box))) {
      // The Teczki of a boss count as the boss.
      const thrower = folder && match.vampires.find(({ id }) => id === folder.owner);
      hurt(match, player, index, biter, biter ? sourceOf(biter) : folder ? (thrower?.boss ?? 'folder') : 'turpentine');
    }
  });
}

/** Posiłki last by Fale, also for the fallen and the gone; a Kotlet takes its heart back, never the last one (§19.1). */
function digestMeals(player: MatchPlayer): void {
  const before = player.meals;
  player.meals = digest(before);
  if (hasMeal(before, 'cutlet') && !hasMeal(player.meals, 'cutlet')) {
    player.maxHearts = Math.max(1, player.maxHearts - MEALS.effects.cutlet);
    player.hearts = Math.min(player.hearts, player.maxHearts);
  }
  refreshStats(player);
}

/** Pan Stanisław (§19): a Posiłek for some Fale; the same again lasts longer and does no more. Hulia minds. */
function eat(match: Match, player: MatchPlayer, index: number): void {
  const alone = match.players.filter(({ left }) => left === null).length < 2;
  const { id, quality, waves } = drawMeal(match.dice, alone);
  if (id === 'cutlet' && !hasMeal(player.meals, 'cutlet')) {
    player.maxHearts += MEALS.effects.cutlet;
    player.hearts += MEALS.effects.cutlet;
  }
  player.meals = { ...player.meals, [id]: (player.meals[id] ?? 0) + waves };
  player.mealsDrawn++;
  player.earning.meals++;
  // This Przerwa and the next one.
  player.offendedUntil = match.wave + 1;
  refreshStats(player);
  match.events.push({ type: 'meal', player: index, price: MEALS.price, id, quality, waves, name: MEAL_TEXTS[id].name });
}

/** Why Hulia sells her nothing now: a Łasuch never, others after a Posiłek in this Przerwa or the one before. */
export function huliaRefuses(match: Match, player: MatchPlayer): 'foodie' | 'offended' | null {
  if (!statsOf(player.classId).hulia) return 'foodie';
  return match.wave <= player.offendedUntil ? 'offended' : null;
}

export const mealsLeft = (player: MatchPlayer): number => Math.max(0, statsOf(player.classId).meals - player.mealsDrawn);

function endWave(match: Match): void {
  const flawless = match.waveDowns === 0;
  const points = Math.round(100 * match.wave * (flawless ? 1.5 : 1));
  match.points += points;
  for (const player of match.players) if (player.state !== 'out' && player.awayLeft === 0) pay(player, 5 + match.wave);
  match.rankedTime = match.time;
  // Pomocnicy stand to the end of the Fala after the one they were put up for.
  match.helpers = match.helpers.filter(({ until }) => until > match.wave);
  // Przeklęta (§15.2): Fala 15 beaten with three Klątwy.
  if (match.wave === 15) {
    for (const player of match.players) if (player.state !== 'out' && UPGRADE_IDS.filter((id) => isCurse(id) && levelOf(player.upgrades, id) > 0).length >= 3) player.feats.cursed15 = true;
  }
  match.players.forEach(digestMeals);
  match.events.push({ type: 'cleared', wave: match.wave, points, flawless });
  startBreak(match, WAVES.break, waveAt(match.definitions, match.wave).boss !== null);
}

/** The Stanowisko of this NPC she stands at, in an open Strefa. */
function atStation(match: Match, player: MatchPlayer, npc: StationNpc): boolean {
  const { x, y } = player.mover.body;
  return match.stations.some(
    (station) => station.npc === npc && station.zone !== null && match.open.has(station.zone) && Math.abs(station.x - x) <= SHOP.reach && Math.abs(station.y - y) <= TILE,
  );
}

/** Bez czosnku: no Czosnek from Dadi in the Przerwa she took it and the next one. */
export const garlicCursed = (match: Match, player: MatchPlayer): boolean => player.noGarlicUntil > 0 && match.wave <= player.noGarlicUntil;

/** Pośpiech: her Przerwa is 15 s, the shop closes for her after that (§7.8). */
const HURRY_BREAK = 15_000;
const shopClosed = (match: Match, player: MatchPlayer): boolean => levelOf(player.upgrades, 'hurry') > 0 && match.breakElapsed >= HURRY_BREAK;

/** What an Ulepszenie changes at once; the rest is read where it acts. */
export function applyUpgrade(match: Match, player: MatchPlayer, id: UpgradeId): void {
  player.upgrades[id] = levelOf(player.upgrades, id) + 1;
  switch (id) {
    case 'strongHeart':
      player.maxHearts++;
      player.hearts++;
      break;
    case 'fragile':
      player.maxHearts = Math.max(1, player.maxHearts - 1);
      player.hearts = Math.min(player.hearts, player.maxHearts);
      break;
    case 'noGarlic':
      player.noGarlicUntil = match.wave + 1;
      player.shop.legendaryNext = true;
      break;
    case 'wreath':
    case 'diya':
      player.helper = id;
      break;
    default:
  }
  refreshStats(player);
}

/** One Pomocnik a player at a time, held or put up (§7.6). */
const hasHelper = (match: Match, index: number): boolean => match.players[index]!.helper !== null || match.helpers.some(({ owner }) => owner === index);

/**
 * Buying, Przelosowanie, Hazard and Posiłki at the Stanowiska of a Przerwa (§7.1, §7.2, §7.9, §19). Dadi keeps her stall open in a
 * Fala too: without Czosnek some vampires cannot be beaten at all.
 */
function shopCommand(match: Match, index: number, command: Extract<MatchCommand, { type: 'buy' | 'reroll' | 'gamble' | 'meal' }>): void {
  const player = match.players[index]!;
  const refuse = (reason: Refusal): void => void match.events.push({ type: 'refused', player: index, reason });
  const garlic = command.type === 'buy' && command.item === 'garlic';
  const open = garlic ? match.phase === 'break' || match.phase === 'wave' : match.phase === 'break' && !shopClosed(match, player);
  if (!open || !isStanding(player)) return refuse('closed');
  const pay = (price: number): boolean => {
    if (player.brushes < price) {
      refuse('brushes');
      return false;
    }
    player.brushes -= price;
    return true;
  };
  const bought = (item: ShopItem, name: string, price: number): void => void match.events.push({ type: 'bought', player: index, item, name, price });
  if (command.type === 'gamble') {
    if (!atStation(match, player, 'artist')) return refuse('far');
    const price = gamblePrice(player.gambles, player.classId);
    if (!pay(price)) return;
    player.gambles++;
    let result = gamble(match.dice, player.upgrades, match.junk);
    // A second Pomocnik would not fit: an empty canvas instead.
    if (result.kind === 'upgrade' && UPGRADES[result.id].group === 'helper' && hasHelper(match, index)) result = { kind: 'blank' };
    if (result.kind === 'upgrade') applyUpgrade(match, player, result.id);
    if (result.kind === 'blank') player.feats.blanks++;
    if (result.kind !== 'upgrade') player.earning.duds++;
    if (result.kind === 'upgrade' && UPGRADES[result.id].quality === 'legendary') player.feats.legendary = true;
    if (result.kind === 'junk' && !player.junk.includes(result.name)) player.junk.push(result.name);
    const name = result.kind === 'upgrade' ? cardName(result.id, levelOf(player.upgrades, result.id)) : result.kind === 'junk' ? result.name : 'Puste płótno';
    match.events.push({ type: 'gambled', player: index, price, result: result.kind, name, id: result.kind === 'upgrade' ? result.id : null });
    return;
  }
  if (command.type === 'meal') {
    if (!atStation(match, player, 'stanislaw')) return refuse('far');
    if (mealsLeft(player) === 0) return refuse('eaten');
    if (!pay(MEALS.price)) return;
    return eat(match, player, index);
  }
  if (command.type === 'reroll') {
    if (!atStation(match, player, 'sovereign')) return refuse('far');
    if (!pay(rerollPrice(player.shop))) return;
    player.shop.rerolls++;
    deal(match.dice, player.upgrades, player.shop, match.wave, player.classId);
    return;
  }
  const offence = command.item === 'onion' || command.item === 'soup' ? huliaRefuses(match, player) : null;
  switch (command.item) {
    case 'garlic':
      if (!atStation(match, player, 'dadi')) return refuse('far');
      if (garlicCursed(match, player)) return refuse('curse');
      if (player.garlic >= player.maxGarlic) return refuse('full');
      if (!pay(SHOP.garlic)) return;
      player.garlic++;
      player.earning.garlicBought++;
      return bought('garlic', 'Czosnek', SHOP.garlic);
    case 'onion':
      if (!atStation(match, player, 'hulia')) return refuse('far');
      if (offence) return refuse(offence);
      if (player.onions >= 1) return refuse('full');
      if (!pay(SHOP.onion)) return;
      player.onions++;
      return bought('onion', 'Cebula', SHOP.onion);
    case 'soup':
      if (!atStation(match, player, 'hulia')) return refuse('far');
      if (offence) return refuse(offence);
      if (player.hearts >= player.maxHearts) return refuse('full');
      if (!pay(SHOP.soup)) return;
      player.hearts++;
      return bought('soup', 'Zupa cebulowa', SHOP.soup);
    case 'red': {
      if (!atStation(match, player, 'sovereign')) return refuse('far');
      if (levelOf(player.upgrades, 'red') > 0) return refuse('full');
      const price = redPrice(player.upgrades);
      if (!pay(price)) return;
      applyUpgrade(match, player, 'red');
      return bought('red', cardName('red', 1), price);
    }
    case 'card': {
      if (!atStation(match, player, 'sovereign')) return refuse('far');
      const card = player.shop.cards[command.card];
      if (!card) return refuse('full');
      if (UPGRADES[card.id].group === 'helper' && hasHelper(match, index)) return refuse('full');
      if (!pay(card.price)) return;
      player.shop.cards[command.card] = null;
      applyUpgrade(match, player, card.id);
      return bought(card.id, cardName(card.id, card.level), card.price);
    }
  }
}

/** Pauza (§10): only in a Przerwa, once a Przerwa each; the one who paused resumes, anyone after 15 s. */
function pauseCommand(match: Match, index: number, type: 'pause' | 'resume'): void {
  const player = match.players[index]!;
  if (type === 'pause') {
    if (match.phase !== 'break' || match.pause || player.pausedBreak) return;
    player.pausedBreak = true;
    match.pause = { by: index, elapsed: 0 };
    match.events.push({ type: 'paused', player: index });
    return;
  }
  if (!match.pause || (match.pause.by !== index && match.pause.elapsed < BREAK_PAUSE.othersAfter)) return;
  match.pause = null;
  match.events.push({ type: 'resumed', player: index });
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
  for (const command of commands) {
    const player = match.players[command.player];
    if (!player) continue;
    if (command.type === 'away') presence(match, command.player, 'away', command.keep);
    else if (command.type === 'back' || command.type === 'quit') presence(match, command.player, command.type);
    else if (command.type === 'pause' || command.type === 'resume') pauseCommand(match, command.player, command.type);
    // A pause stops everything but itself.
    else if (match.pause) continue;
    else if (command.type === 'ready' && match.phase === 'break' && levelOf(player.upgrades, 'hurry') === 0) player.ready = true;
    else if (command.type === 'signal' && player.state !== 'out') signal(match, command.player, command);
    else if (command.type === 'buy' || command.type === 'reroll' || command.type === 'gamble' || command.type === 'meal') shopCommand(match, command.player, command);
  }
  if (match.pause) {
    match.pause.elapsed += MATCH.stepMs;
    if (match.pause.elapsed >= BREAK_PAUSE.longest) {
      match.events.push({ type: 'resumed', player: match.pause.by });
      match.pause = null;
    }
    // Nothing moves and the Przerwa's time stands still; it does not count for the Ranking either.
    return;
  }
  stepAway(match);
  if (match.phase === 'countdown' || match.phase === 'break') {
    match.players.forEach((player, index) => {
      if (player.arriving && player.awayLeft === 0) arrive(match, index);
    });
  }
  // Everyone disconnected at once: the Dzielnica waits for them (§11.4).
  if (match.players.every((player) => player.left !== null || player.awayLeft > 0) && match.players.some((player) => player.awayLeft > 0)) return;
  if (match.phase !== 'countdown') match.time += MATCH.stepMs;
  if (match.phase === 'break') match.breakElapsed += MATCH.stepMs;
  for (const player of match.players) {
    // Pośpiech: she cannot say Gotowe, her 15 s say it for her.
    if (match.phase === 'break' && levelOf(player.upgrades, 'hurry') > 0) player.ready = match.breakElapsed >= HURRY_BREAK;
  }

  match.phaseLeft -= MATCH.stepMs;
  if (match.phase === 'countdown' && match.phaseLeft <= 0) startBreak(match, WAVES.firstBreak);
  else if (match.phase === 'break' && (match.phaseLeft <= 0 || match.players.every((player) => player.ready || player.left !== null || player.awayLeft > 0))) startWave(match);

  stepPlayers(match, inputs);
  stepVampires(match);
  fight(match);
  stepCloves(match);
  stepHazards(match);
  stepHelpers(match);
  stepRevives(match);
  if (match.phase === 'wave') {
    spawn(match);
    if (vampiresLeft(match) === 0) endWave(match);
  }
  // A Cebula will stand her up: not over yet.
  const everyoneLeft = match.players.every((player) => player.left !== null);
  if ((match.phase !== 'countdown' || everyoneLeft) && !match.players.some((player) => isStanding(player) || (player.onionLeft > 0 && player.awayLeft === 0))) {
    // Ranked by the last Fala beaten.
    const wave = match.phase === 'wave' ? match.wave - 1 : match.wave;
    setPhase(match, 'over', 0);
    match.events.push({ type: 'over', wave, points: match.points, time: match.rankedTime });
  }
}

import { parseLook, type Look } from './looks.ts';
import { isHidden, landingOf, lightSpot, type Elite, type WaveVampireType } from './vampire.ts';
import type { BossMove } from '../core/bossBrain.ts';
import type { ThreatView } from './bossAttacks.ts';
import type { WaveBoss } from './waves.ts';
import type { Box } from '../core/box.ts';
import { garlicCursed, huliaRefuses, lastVampire, mealsLeft, vampiresLeft, type HelperKind, type Match, type MatchEvent, type MatchPhase, type MatchPlayer, type PlayerState } from './match.ts';
import type { StationNpc } from '../district/types.ts';
import type { CharacterData, PlayerInput } from './player.ts';
import { isClassId, type ClassId } from './classes.ts';
import { gamblePrice, redPrice, rerollPrice, type Card } from './shop.ts';
import { levelOf, type Owned } from './upgrades.ts';
import { MEALS, SHOP } from '../config/gameplay.ts';
import type { Meals } from './meals.ts';
import type { MatchSummary } from './ranking.ts';
import { isSignal, type Signal } from './signals.ts';
import type { RunSummary } from './expedition/result.ts';
import { DEALS, type Trade } from './expedition/state.ts';
import type { RunPacket } from './expedition/wire.ts';

/** Raised whenever a message changes; a client of another version is told to update (Fale §11.5). */
export const PROTOCOL_VERSION = 18;

/** Players in a Poczekalnia and a Mecz. */
export const LOBBY_SIZE = 6;

/** Where the match server listens, under the API, so the session cookie comes along. */
export const MATCH_PATH = '/api/match';

export type ClientMessage =
  | { type: 'hello'; version: number }
  /** Poczekalnia (§12): a new one, one by its code, Szybka gra. `district` is EXPEDITION_PLACE for a Wyprawa. */
  | { type: 'create'; district: string; public: boolean }
  | { type: 'join'; code: string }
  | { type: 'quick'; district: string }
  /** The public games now, answered with `games` (§12.3). */
  | { type: 'games' }
  | { type: 'lobbyReady'; ready: boolean }
  /** The host's. */
  | { type: 'settings'; district?: string; public?: boolean }
  | { type: 'kick'; player: number }
  | { type: 'start' }
  | { type: 'leave' }
  /** Her Postać (§2): sent after hello and whenever she picks another. */
  | { type: 'look'; look: Look }
  /** Her Klasa (§17.5): sent like the look, only one her account has earned. */
  | { type: 'class'; classId: ClassId }
  /** In a Mecz. */
  | ({ type: 'input'; frame: number } & PlayerInput)
  | { type: 'ready' }
  | ({ type: 'signal' } & Signal)
  /** In a Przerwa (§7, §10). */
  | { type: 'buy'; item: 'garlic' | 'onion' | 'soup' | 'red' }
  | { type: 'buy'; item: 'card'; card: number }
  | { type: 'reroll' }
  | { type: 'gamble' }
  /** A Posiłek from Pan Stanisław (§19). */
  | { type: 'meal' }
  /** At the Nocny targ of a Wyprawa. */
  | ({ type: 'trade' } & Trade)
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'pong'; time: number }
  /** The game has been put away on a phone, or is back on screen (§11.4): sent before the page is frozen. */
  | { type: 'minimised'; on: boolean };

export interface LobbyMember {
  nick: string;
  /** nick#1234 of Znajomi (§13), when the account has one. */
  tag: string | null;
  ready: boolean;
  look: Look;
  classId: ClassId;
  /** Round trip to the match server in ms; null until measured. */
  ms: number | null;
  /** Her phone has put the game away; her place waits (§11.4). */
  minimised: boolean;
}

/** A Poczekalnia as its members see it. */
export interface LobbyView {
  /** Six characters, shown as K7Q-3MX. */
  code: string;
  district: string;
  public: boolean;
  /** Indices into `members`. */
  host: number;
  you: number;
  members: LobbyMember[];
  playing: boolean;
  /** A public one starts by itself this many ms from now, once everyone is ready. */
  startsIn: number | null;
}

/** A public Poczekalnia, or a game of one that goes on, as anybody may see it in the list (§12.3). */
export interface PublicGame {
  code: string;
  district: string;
  nicks: string[];
  playing: boolean;
  /** Of a game: the Fala or the number of the Kraina they are in. */
  wave: number;
  /** An empty Poczekalnia closes this many ms from now; null with somebody in it. */
  closesIn: number | null;
}

export type LobbyError = 'no-lobby' | 'full' | 'started' | 'not-host' | 'not-ready' | 'no-district' | 'no-look' | 'no-class';

export interface PlayerView {
  nick: string;
  classId: ClassId;
  state: PlayerState;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  facing: -1 | 1;
  onGround: boolean;
  dashing: boolean;
  breathing: boolean;
  invulnerable: boolean;
  hearts: number;
  maxHearts: number;
  garlic: number;
  brushes: number;
  downedLeft: number;
  /** Disconnected: ms she has left to come back, 0 while here (§11.4). */
  away: number;
  /** The Fala she left the match in, for good. */
  left: number | null;
  /** Waits to come in with the next Przerwa; `left` is set until then. */
  arriving: boolean;
  ready: boolean;
  onions: number;
  /** Down with a Cebula: she will stand up by herself. */
  rising: boolean;
  /** Her Wskrzeszenie, 0 to 1. */
  revive: number;
  /** Holding Interakcja over a fallen player. */
  reviving: boolean;
  maxGarlic: number;
  upgrades: Owned;
  /** Posiłki working now, by the Fale they have left (§19). */
  meals: Meals;
  /** Zniknięcie: unseen by vampires; its time and the wait for the next (§7.3). */
  vanished: boolean;
  vanishLeft: number;
  vanishCooldown: number;
  weapon: 'breath' | 'cloves';
  /** A Pomocnik she holds, to put up on a Haczyk. */
  helper: HelperKind | null;
  /** Bezużyteczne: worn for the look. */
  junk: string[];
}

/** Her own shop of the Przerwa, only to her (§7.2, §11.5). */
export interface ShopView {
  cards: (Card | null)[];
  reroll: number;
  gamble: number;
  /** Czerwień I, until she has it. */
  red: number | null;
  garlic: number;
  onion: number;
  soup: number;
  /** Bez czosnku: Dadi sells her nothing now. */
  noGarlic: boolean;
  /** Pan Stanisław: his price, and how many Posiłki she may still draw in this Przerwa. */
  meal: number;
  mealsLeft: number;
  /** Why Hulia sells her nothing now: a Łasuch, or offended by a Posiłek; null when she does. */
  hulia: 'foodie' | 'offended' | null;
}

export interface VampireView {
  id: number;
  type: WaveVampireType;
  x: number;
  y: number;
  facing: -1 | 1;
  emerging: boolean;
  fleeing: boolean;
  armour: number;
  /** A Wampir flying as a bat. */
  bat: boolean;
  /** Niewidek, not shown by the breath. */
  hidden: boolean;
  /** The gesture before a throw, the bubbles before a leap. */
  warning: boolean;
  /** Middle of an Oświetleniowiec's light on the floor. */
  light: number | null;
  /** Of a Fala bossa: who, its move now, and its hits left (§6). */
  boss: WaveBoss | null;
  move: BossMove | null;
  hits: number;
  elite: Elite | null;
  /** Inteligentny after a jump aside: slow, and every blow gets it. */
  tired: boolean;
  /** Just hit, its armour fell: nothing hurts it for a moment. */
  shaken: boolean;
  /** Where it will come down: gathering itself for a jump, or flying as a bat. */
  landing: { x: number; y: number } | null;
}

/** What a client sees of a match: enough to draw it. */
export interface MatchView {
  frame: number;
  phase: MatchPhase;
  /** Of a countdown or a Przerwa, in ms. */
  phaseLeft: number;
  wave: number;
  vampiresLeft: number;
  /** The id of the last vampire of the Fala, to be shown where it is; null while there are more. */
  last: number | null;
  points: number;
  broken: string[];
  open: string[];
  players: PlayerView[];
  vampires: VampireView[];
  folders: { x: number; y: number }[];
  /** What bosses throw. */
  threats: ThreatView[];
  /** Stanowiska NPC in open Strefy: the NPC stand there in a Przerwa. */
  stations: { npc: StationNpc; x: number; y: number }[];
  /** Pauza of a Przerwa: who, and how long it has lasted. */
  pause: { by: number; elapsed: number } | null;
  cloves: { x: number; y: number; mine: boolean }[];
  clouds: Box[];
  trails: Box[];
  helpers: { kind: HelperKind; owner: number; x: number; y: number }[];
}

export type ServerMessage =
  | { type: 'hi' }
  | { type: 'lobby'; lobby: LobbyView }
  /** Out of the Poczekalnia: kicked by the host, or it was opened in another tab. */
  | { type: 'left'; reason: 'kicked' | 'elsewhere' | 'left' }
  /** `land`: of a Wyprawa, the Kraina they are in. */
  | { type: 'welcome'; you: number; district: string; land?: string; stepMs: number; nicks: string[]; looks: Look[] }
  /** Somebody has come into the game: the players as in `welcome`, old ones in their places. */
  | { type: 'team'; nicks: string[]; looks: Look[] }
  | { type: 'games'; games: PublicGame[] }
  /** `ack`: the last input frame of this player the server has used; `me`: her own character, to predict from. */
  | { type: 'snapshot'; ack: number; view: MatchView; events: MatchEvent[]; me: CharacterData | null; shop: ShopView | null }
  /** The same of a Wyprawa. */
  | RunPacket
  | { type: 'ping'; time: number }
  | { type: 'update' }
  /** After the match: the team's result, its places in the Ranking, everyone's numbers (§1.1). */
  | { type: 'result'; summary: MatchSummary }
  | { type: 'runResult'; summary: RunSummary }
  /** The Mecz was stopped by a fault of the server: no result, back to the Poczekalnia. */
  | { type: 'aborted' }
  /** `server-error`: a fault of the server while it handled her message. */
  | { type: 'error'; code: 'bad-message' | 'server-error' | LobbyError };

/** In the address of the game: the code of a Poczekalnia to go into. */
export const LOBBY_PARAM = 'poczekalnia';

/** K7Q3MX → K7Q-3MX. */
export const showCode = (code: string): string => `${code.slice(0, 3)}-${code.slice(3)}`;
/** What a player typed, as a code: no dash, no spaces, upper case. */
export const readCode = (text: string): string => text.replace(/[\s-]/g, '').toUpperCase();

const round = (value: number): number => Math.round(value * 100) / 100;

function lightOf(vampire: Parameters<typeof lightSpot>[0]): number | null {
  const spot = lightSpot(vampire);
  return spot ? round((spot.left + spot.right) / 2) : null;
}

export function viewOf(match: Match): MatchView {
  return {
    frame: match.frame,
    phase: match.phase,
    phaseLeft: Math.max(0, Math.round(match.phaseLeft)),
    wave: match.wave,
    vampiresLeft: vampiresLeft(match),
    last: lastVampire(match)?.id ?? null,
    points: match.points,
    broken: [...match.broken],
    open: [...match.open],
    players: match.players.map((player) => ({
      nick: player.nick,
      classId: player.classId,
      state: player.state,
      x: round(player.mover.body.x),
      y: round(player.mover.body.y),
      velocityX: round(player.mover.body.velocityX),
      velocityY: round(player.mover.body.velocityY),
      facing: player.mover.facing,
      onGround: player.mover.body.blocked.down,
      dashing: player.mover.dash.active,
      breathing: player.breath.active,
      invulnerable: player.invulnerableLeft > 0,
      hearts: player.hearts,
      maxHearts: player.maxHearts,
      garlic: player.garlic,
      brushes: player.brushes,
      downedLeft: Math.max(0, Math.round(player.downedLeft)),
      away: player.awayLeft,
      left: player.left,
      arriving: player.arriving,
      ready: player.ready,
      onions: player.onions,
      rising: player.onionLeft > 0,
      revive: round(player.revive),
      reviving: player.reviving !== null,
      maxGarlic: player.maxGarlic,
      upgrades: { ...player.upgrades },
      meals: { ...player.meals },
      vanished: player.hidden,
      vanishLeft: round(player.vanishLeft),
      vanishCooldown: round(player.vanishCooldown),
      weapon: player.weapon,
      helper: player.helper,
      junk: [...player.junk],
    })),
    vampires: match.vampires.map((vampire) => ({
      id: vampire.id,
      type: vampire.type,
      x: round(vampire.body.x),
      y: round(vampire.body.y),
      facing: vampire.facing,
      emerging: vampire.emergeLeft > 0,
      fleeing: vampire.fleeLeft > 0,
      armour: vampire.armour,
      bat: vampire.flight !== null,
      hidden: isHidden(vampire),
      warning: vampire.warningLeft > 0,
      light: lightOf(vampire),
      boss: vampire.boss,
      move: vampire.brain?.move ?? null,
      // The armour of a boss is a part of its hits.
      hits: vampire.hits + (vampire.boss ? vampire.armour : 0),
      elite: vampire.elite,
      tired: vampire.tiredLeft > 0,
      shaken: vampire.shakenLeft > 0,
      landing: landingOf(vampire),
    })),
    folders: match.folders.map(({ x, y }) => ({ x: round(x), y: round(y) })),
    threats: match.threats.map(({ id, kind, x, y, width, height, wait }) => ({ id, kind, x: round(x), y: round(y), width, height, waiting: wait > 0 })),
    stations: match.stations.filter(({ zone }) => zone !== null && match.open.has(zone)).map(({ npc, x, y }) => ({ npc, x, y })),
    pause: match.pause ? { ...match.pause } : null,
    cloves: match.cloves.map(({ x, y, mineLeft }) => ({ x: round(x), y: round(y), mine: mineLeft !== null })),
    clouds: match.clouds.map(({ box }) => ({ ...box })),
    trails: match.trails.map(({ box }) => ({ ...box })),
    helpers: match.helpers.map(({ kind, owner, x, y }) => ({ kind, owner, x, y })),
  };
}

export function shopOf(match: Match, player: MatchPlayer): ShopView {
  return {
    cards: player.shop.cards.map((card) => (card ? { ...card } : null)),
    reroll: rerollPrice(player.shop),
    gamble: gamblePrice(player.gambles, player.classId),
    red: levelOf(player.upgrades, 'red') > 0 ? null : redPrice(player.upgrades),
    garlic: SHOP.garlic,
    onion: SHOP.onion,
    soup: SHOP.soup,
    noGarlic: garlicCursed(match, player),
    meal: MEALS.price,
    mealsLeft: mealsLeft(player),
    hulia: huliaRefuses(match, player),
  };
}

/**
 * An input as it goes: its frame and one number for the buttons. 60 a second go up from a phone, whose line up is
 * the narrow one.
 */
const BUTTONS = ['jump', 'dash', 'breath', 'interact', 'vanish', 'swap', 'block'] as const satisfies readonly (keyof PlayerInput)[];
export type PackedInput = [frame: number, buttons: number];

export const packInput = (frame: number, input: PlayerInput): PackedInput => [frame, input.direction + 1 + BUTTONS.reduce((sum, button, at) => sum + (input[button] ? 4 << at : 0), 0)];

function unpackInput(given: readonly unknown[]): ClientMessage | null {
  const [frame, buttons] = given;
  if (given.length !== 2 || !Number.isSafeInteger(frame) || !Number.isInteger(buttons)) return null;
  const pressed = buttons as number;
  if (pressed < 0 || pressed >= 4 << BUTTONS.length || (pressed & 3) === 3) return null;
  const held = Object.fromEntries(BUTTONS.map((button, at) => [button, (pressed & (4 << at)) !== 0])) as Record<(typeof BUTTONS)[number], boolean>;
  return { type: 'input', frame: frame as number, direction: ((pressed & 3) - 1) as -1 | 0 | 1, ...held };
}

const isDirection = (value: unknown): value is -1 | 0 | 1 => value === -1 || value === 0 || value === 1;

/** A message from a client, or null when it is not one. */
export function parseClientMessage(text: string): ClientMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (Array.isArray(value)) return unpackInput(value);
  if (typeof value !== 'object' || value === null) return null;
  const message = value as Record<string, unknown>;
  const string = (key: string, longest = 40): string | null => {
    const value = message[key];
    return typeof value === 'string' && value.length <= longest ? value : null;
  };
  switch (message['type']) {
    case 'hello':
      return typeof message['version'] === 'number' ? { type: 'hello', version: message['version'] } : null;
    case 'create': {
      const district = string('district');
      return district !== null && typeof message['public'] === 'boolean' ? { type: 'create', district, public: message['public'] } : null;
    }
    case 'join': {
      const code = string('code', 12);
      return code === null ? null : { type: 'join', code };
    }
    case 'quick': {
      const district = string('district');
      return district === null ? null : { type: 'quick', district };
    }
    case 'lobbyReady':
      return typeof message['ready'] === 'boolean' ? { type: 'lobbyReady', ready: message['ready'] } : null;
    case 'settings': {
      const district = message['district'] === undefined ? undefined : string('district');
      const open = message['public'];
      if (district === null || (open !== undefined && typeof open !== 'boolean')) return null;
      return { type: 'settings', ...(district === undefined ? {} : { district }), ...(open === undefined ? {} : { public: open }) };
    }
    case 'kick':
      return Number.isInteger(message['player']) ? { type: 'kick', player: message['player'] as number } : null;
    case 'minimised':
      return typeof message['on'] === 'boolean' ? { type: 'minimised', on: message['on'] } : null;
    case 'start':
    case 'leave':
    case 'games':
      return { type: message['type'] };
    case 'look': {
      const look = parseLook(message['look']);
      return look ? { type: 'look', look } : null;
    }
    case 'class':
      return isClassId(message['classId']) ? { type: 'class', classId: message['classId'] } : null;
    case 'buy': {
      const item = message['item'];
      if (item === 'card') return Number.isInteger(message['card']) ? { type: 'buy', item, card: message['card'] as number } : null;
      return item === 'garlic' || item === 'onion' || item === 'soup' || item === 'red' ? { type: 'buy', item } : null;
    }
    case 'trade': {
      const { deal, at } = message;
      if (!DEALS.includes(deal as Trade['deal']) || !Number.isInteger(at) || (at as number) < 0) return null;
      return { type: 'trade', deal: deal as Trade['deal'], at: at as number };
    }
    case 'reroll':
    case 'gamble':
    case 'meal':
    case 'pause':
    case 'resume':
      return { type: message['type'] };
    case 'signal':
      return isSignal(message['kind'], message['id']) ? ({ type: 'signal', kind: message['kind'], id: message['id'] } as ClientMessage) : null;
    case 'pong':
      return typeof message['time'] === 'number' ? { type: 'pong', time: message['time'] } : null;
    case 'input': {
      const { frame, direction, jump, dash, breath, interact, vanish = false, swap = false, block = false } = message;
      const buttons = [jump, dash, breath, interact, vanish, swap, block];
      if (!Number.isSafeInteger(frame) || !isDirection(direction) || !buttons.every((button) => typeof button === 'boolean')) return null;
      return {
        type: 'input',
        frame: frame as number,
        direction,
        jump: jump as boolean,
        dash: dash as boolean,
        breath: breath as boolean,
        interact: interact as boolean,
        vanish: vanish as boolean,
        swap: swap as boolean,
        block: block as boolean,
      };
    }
    case 'ready':
      return { type: 'ready' };
    default:
      return null;
  }
}

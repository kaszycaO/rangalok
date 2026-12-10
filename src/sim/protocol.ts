import { isHidden, lightSpot, type WaveVampireType } from './vampire.ts';
import { vampiresLeft, type Match, type MatchEvent, type MatchPhase, type PlayerState } from './match.ts';
import type { PlayerInput } from './player.ts';

/** Raised whenever a message changes; a client of another version is told to update (Fale §11.5). */
export const PROTOCOL_VERSION = 1;

/** Where the match server listens, under the API, so the session cookie comes along. */
export const MATCH_PATH = '/api/match';

export type ClientMessage =
  | { type: 'hello'; version: number; district: string }
  | ({ type: 'input'; frame: number } & PlayerInput)
  | { type: 'ready' };

export interface PlayerView {
  nick: string;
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
  ready: boolean;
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
}

/** What a client sees of a match: enough to draw it. */
export interface MatchView {
  frame: number;
  phase: MatchPhase;
  /** Of a countdown or a Przerwa, in ms. */
  phaseLeft: number;
  wave: number;
  vampiresLeft: number;
  points: number;
  broken: string[];
  open: string[];
  players: PlayerView[];
  vampires: VampireView[];
  folders: { x: number; y: number }[];
}

export type ServerMessage =
  | { type: 'welcome'; you: number; district: string; stepMs: number }
  /** `ack`: the last input frame of this player the server has used. */
  | { type: 'snapshot'; ack: number; view: MatchView; events: MatchEvent[] }
  | { type: 'update' }
  | { type: 'error'; code: 'bad-message' | 'no-district' | 'in-match' };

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
    points: match.points,
    broken: [...match.broken],
    open: [...match.open],
    players: match.players.map((player) => ({
      nick: player.nick,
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
      ready: player.ready,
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
    })),
    folders: match.folders.map(({ x, y }) => ({ x: round(x), y: round(y) })),
  };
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
  if (typeof value !== 'object' || value === null) return null;
  const message = value as Record<string, unknown>;
  switch (message['type']) {
    case 'hello':
      return typeof message['version'] === 'number' && typeof message['district'] === 'string'
        ? { type: 'hello', version: message['version'], district: message['district'] }
        : null;
    case 'input': {
      const { frame, direction, jump, dash, breath } = message;
      if (!Number.isSafeInteger(frame) || !isDirection(direction) || typeof jump !== 'boolean' || typeof dash !== 'boolean' || typeof breath !== 'boolean') return null;
      return { type: 'input', frame: frame as number, direction, jump, dash, breath };
    }
    case 'ready':
      return { type: 'ready' };
    default:
      return null;
  }
}

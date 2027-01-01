/** What the admin panel sees of the servers: the match process writes its state, the API reads it back. */
import type { RunPhase } from './expedition/state.ts';
import type { MatchPhase } from './match.ts';
import type { PlayerState } from './player.ts';
import type { Presence } from './friends.ts';

/** The match process writes its state this often. */
export const STATUS_EVERY = 2000;
/** Nothing new for this long: the match process is stopped or stuck. */
export const STATUS_STALE = 10_000;

export interface ProcessStatus {
  /** When the process started. */
  startedAt: number;
  /** Resident memory, in bytes. */
  memory: number;
  node: string;
}

export interface LobbyStatus {
  code: string;
  public: boolean;
  district: string;
  members: { nick: string; ready: boolean }[];
  /** A public one starting by itself, in ms. */
  startsIn: number | null;
  /** An empty one closes then (epoch ms), if nobody comes; missing from a server older than 2027-01-02. */
  closesAt?: number | null;
}

export interface SeatStatus {
  nick: string;
  state: PlayerState;
  hearts: number;
  maxHearts: number;
  brushes: number;
  kills: number;
  downs: number;
  /** Her socket is open. */
  connected: boolean;
  /** The Fala she left in for good, null while she plays. */
  left: number | null;
  /** Round trip in ms, 0 before the first pong. */
  ping: number;
}

export interface MatchStatus {
  code: string;
  public: boolean;
  district: string;
  phase: MatchPhase | RunPhase;
  /** Of a Wyprawa: the Kraina they are in now, from 1; `points` are its beaten vampires. */
  wave: number;
  points: number;
  /** Only of a Wyprawa: the name of that Kraina. */
  land?: string;
  /** Played time, ms. */
  time: number;
  startedAt: number;
  players: SeatStatus[];
}

export interface MatchProcessStatus extends ProcessStatus {
  /** Open sockets. */
  connections: number;
  /** Poczekalnie not playing. */
  lobbies: LobbyStatus[];
  matches: MatchStatus[];
}

export interface OnlineAccount {
  id: number;
  nick: string;
  presence: Presence;
  /** When she last said where she is. */
  at: number;
  /** Her Zapis, for one in the story. */
  levelId: string | null;
  mode: string | null;
}

/** GET admin/server. */
export interface ServerView {
  now: number;
  api: ProcessStatus;
  /** Null when the match process has never written. */
  match: { at: number; status: MatchProcessStatus } | null;
  online: OnlineAccount[];
}

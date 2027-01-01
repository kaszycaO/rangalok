/** A Mecz of either mode, as the match process runs it: Fale (faleContest.ts) or a Wyprawa (expeditionContest.ts). */
import type { ClassId } from '../src/sim/classes.ts';
import type { Stopped } from '../src/sim/expedition/tally.ts';
import type { PlayerInput } from '../src/sim/player.ts';
import type { MatchStatus, SeatStatus } from '../src/sim/serverStatus.ts';
import type { Signal } from '../src/sim/signals.ts';
import type { ClientMessage, ServerMessage } from '../src/sim/protocol.ts';

export type SeatCommand =
  /** From the server itself, never from a client (Fale §11.4). */
  | { type: 'away'; keep?: number }
  | { type: 'back' | 'quit' }
  | ({ type: 'signal' } & Signal)
  | Extract<ClientMessage, { type: 'ready' | 'reroll' | 'gamble' | 'meal' | 'pause' | 'resume' | 'buy' | 'trade' }>;

/** Who sits where, for the result. */
export interface SeatAccount {
  id: number;
  nick: string;
}

export interface Contest {
  /** Steps so far. */
  readonly frame: number;
  readonly over: boolean;
  readonly nicks: readonly string[];
  /** Gone for good; not one who waits to come in. */
  hasLeft(seat: number): boolean;
  /** One more player comes into it, in the next seat. */
  admit(nick: string, classId: ClassId): void;
  /** One gone for good comes back to her seat. */
  readmit(seat: number): void;
  setLag(seat: number, steps: number): void;
  /** One step; the seats that have gone for good in it. A command of the other mode does nothing. */
  step(inputs: readonly PlayerInput[], commands: readonly (SeatCommand & { player: number })[]): number[];
  /** What a page needs to begin, besides who plays; also for one that comes back, which then knows nothing. */
  welcome(seat: number): Pick<Extract<ServerMessage, { type: 'welcome' }>, 'district' | 'land'>;
  /** Snapshots made one after another in the same step share what is the same for the team. */
  snapshot(seat: number, ack: number): string;
  /** Saves the result, once it is over, and says what to tell the team. */
  finish(accounts: readonly SeatAccount[], tagOf: (account: number) => string | null): ServerMessage | null;
  /** Ended before its end: only the anonymous numbers are saved, nothing for the Ranking or the accounts. */
  stop(why: Stopped): void;
  status(): Pick<MatchStatus, 'phase' | 'wave' | 'points' | 'time' | 'land'> & { players: Omit<SeatStatus, 'connected' | 'ping'>[] };
}

import type { Land } from '../src/land/types.ts';
import type { ClassId } from '../src/sim/classes.ts';
import { EXPEDITION_PLACE, resultOf } from '../src/sim/expedition/result.ts';
import { createRun, stepRun } from '../src/sim/expedition/run.ts';
import type { Run, RunCommand, RunEvent } from '../src/sim/expedition/state.ts';
import { RunSender, sharedOf } from '../src/sim/expedition/wire.ts';
import type { PlayerInput } from '../src/sim/player.ts';
import type { ServerMessage } from '../src/sim/protocol.ts';
import type { Contest, SeatAccount, SeatCommand } from './contest.ts';

export interface ExpeditionOptions {
  lands: readonly Land[];
  seed: number;
  nicks: readonly string[];
  classes: readonly ClassId[];
  junk?: readonly string[];
}

const COMMANDS = new Set<string>(['away', 'back', 'quit', 'signal', 'trade'] satisfies RunCommand['type'][]);

/** A Wyprawa. */
export class ExpeditionContest implements Contest {
  readonly run: Run;
  private readonly seats: { sender: RunSender; events: RunEvent[] }[];
  private shared: { frame: number; parts: ReturnType<typeof sharedOf> } | null = null;

  constructor(options: ExpeditionOptions) {
    this.run = createRun(options);
    this.seats = options.nicks.map((_, seat) => ({ sender: new RunSender(seat), events: [] }));
  }

  get frame(): number {
    return this.run.frame;
  }
  get over(): boolean {
    return this.run.phase === 'over';
  }
  get nicks(): readonly string[] {
    return this.run.players.map(({ nick }) => nick);
  }
  hasLeft(seat: number): boolean {
    return this.run.players[seat]!.left !== null;
  }
  setLag(seat: number, steps: number): void {
    this.run.players[seat]!.lag = steps;
  }

  step(inputs: readonly PlayerInput[], commands: readonly (SeatCommand & { player: number })[]): number[] {
    const { run } = this;
    stepRun(run, inputs, commands.filter(({ type }) => COMMANDS.has(type)) as RunCommand[]);
    for (const { events } of this.seats) events.push(...run.events);
    return run.events.flatMap((event) => (event.type === 'gone' ? [event.player] : []));
  }

  welcome(seat: number): { district: string; land: string } {
    this.seats[seat] = { sender: new RunSender(seat), events: [] };
    return { district: EXPEDITION_PLACE, land: this.run.land.id };
  }

  snapshot(seat: number, ack: number): string {
    const { run } = this;
    if (this.shared?.frame !== run.frame) this.shared = { frame: run.frame, parts: sharedOf(run) };
    const { sender, events } = this.seats[seat]!;
    this.seats[seat]!.events = [];
    return JSON.stringify(sender.packet(run, this.shared.parts, ack, events));
  }

  finish(accounts: readonly SeatAccount[], tagOf: (account: number) => string | null): ServerMessage | null {
    const summary = resultOf(this.run);
    return { type: 'runResult', summary: { ...summary, players: summary.players.map((player, seat) => ({ ...player, tag: tagOf(accounts[seat]!.id) })) } };
  }

  status(): ReturnType<Contest['status']> {
    const { phase, completed, land, beaten, time, players } = this.run;
    return {
      phase,
      wave: completed + 1,
      points: beaten,
      time,
      land: land.name,
      players: players.map(({ nick, state, hearts, maxHearts, brushes, kills, downs, left }) => ({ nick, state, hearts, maxHearts, brushes, kills, downs, left })),
    };
  }
}

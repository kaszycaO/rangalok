import type { Land } from '../src/land/types.ts';
import type { ClassId } from '../src/sim/classes.ts';
import type { LootId } from '../src/sim/expedition/finds.ts';
import { wonWith } from '../src/sim/expedition/records.ts';
import { EXPEDITION_PLACE, resultOf } from '../src/sim/expedition/result.ts';
import { admit, createRun, readmit, stepRun } from '../src/sim/expedition/run.ts';
import type { Run, RunCommand, RunEvent } from '../src/sim/expedition/state.ts';
import { RunTally, thingsOf, type Stopped } from '../src/sim/expedition/tally.ts';
import { RunSender, sharedOf } from '../src/sim/expedition/wire.ts';
import { isWhole, playedOf } from '../src/sim/stays.ts';
import type { PlayerInput } from '../src/sim/player.ts';
import type { ServerMessage } from '../src/sim/protocol.ts';
import type { Contest, SeatAccount, SeatCommand } from './contest.ts';
import type { ExpeditionStore } from './expedition.ts';
import type { TallyStore } from './tally.ts';

export interface ExpeditionOptions {
  lands: readonly Land[];
  seed: number;
  nicks: readonly string[];
  classes: readonly ClassId[];
  junk?: readonly string[];
  store: ExpeditionStore;
  tallies: TallyStore;
  /** The version of the numbers it is played with. */
  numbers: string;
  now: () => number;
  /** She has this for the first time in this Wyprawa. */
  collect?: (seat: number, loot: LootId) => void;
}

const COMMANDS = new Set<string>(['away', 'back', 'quit', 'signal', 'trade'] satisfies RunCommand['type'][]);

/** A Wyprawa. */
export class ExpeditionContest implements Contest {
  readonly run: Run;
  private readonly options: ExpeditionOptions;
  /** For balancing the game, without a word of who played. */
  private readonly tally: RunTally;
  private counted = false;
  /** What each has had in this Wyprawa, told once. */
  private readonly had: Set<LootId>[];
  private readonly seats: { sender: RunSender; events: RunEvent[] }[];
  private shared: { frame: number; parts: ReturnType<typeof sharedOf> } | null = null;

  constructor(options: ExpeditionOptions) {
    this.options = options;
    this.run = createRun(options);
    this.tally = new RunTally(this.run);
    this.seats = options.nicks.map((_, seat) => ({ sender: new RunSender(seat), events: [] }));
    this.had = this.run.players.map(() => new Set());
    this.run.players.forEach((_, seat) => this.collectAll(seat));
  }

  /** Everything she has now. */
  private collectAll(seat: number): void {
    for (const loot of Object.keys(thingsOf(this.run.players[seat]!)) as LootId[]) this.collect(seat, loot);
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
    const { left, arriving } = this.run.players[seat]!;
    return left !== null && !arriving;
  }
  admit(nick: string, classId: ClassId): void {
    admit(this.run, nick, classId);
    this.seats.push({ sender: new RunSender(this.seats.length), events: [] });
    this.had.push(new Set());
    this.shared = null;
  }
  readmit(seat: number): void {
    readmit(this.run, seat);
    this.shared = null;
  }
  setLag(seat: number, steps: number): void {
    this.run.players[seat]!.lag = steps;
  }

  step(inputs: readonly PlayerInput[], commands: readonly (SeatCommand & { player: number })[]): number[] {
    const { run } = this;
    stepRun(run, inputs, commands.filter(({ type }) => COMMANDS.has(type)) as RunCommand[]);
    for (const { events } of this.seats) events.push(...run.events);
    this.tally.add(run);
    for (const event of run.events) {
      if (event.type === 'taken') this.collect(event.player, event.loot);
      else if (event.type === 'joined') this.collectAll(event.player);
      else if (event.type === 'bought' && event.deal === 'onion') this.collect(event.player, 'onion');
    }
    return run.events.flatMap((event) => (event.type === 'gone' ? [event.player] : []));
  }

  private collect(seat: number, loot: LootId): void {
    if (this.had[seat]!.has(loot)) return;
    this.had[seat]!.add(loot);
    this.options.collect?.(seat, loot);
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

  /** The Ranking and statistics take the result only from here, then everyone sees the summary. */
  finish(accounts: readonly SeatAccount[], tagOf: (account: number) => string | null): ServerMessage | null {
    const { run } = this;
    const { store, now } = this.options;
    const summary = resultOf(run);
    try {
      const { completed, reached, won, time, beaten } = run;
      const members = summary.players.flatMap(({ kills, revives, downs, left, feats, classes, bread, waited }, seat) => {
        const player = run.players[seat]!;
        const late = isWhole(player) ? {} : { late: { lands: playedOf(player, completed).length, won: wonWith(run, player) } };
        return waited ? [] : [{ ...accounts[seat]!, kills, revives, downs, left, feats, classes, bread, ...late }];
      });
      const had = accounts.map(({ id }) => store.classesOf(id));
      summary.standings = store.save({ players: run.crew, completed, reached, won, time, beaten, members, at: now() });
      // Only what is new to her.
      summary.players.forEach((player, seat) => (player.classes = player.classes.filter((id) => !had[seat]!.includes(id))));
    } catch (error) {
      console.error('Wyprawa: the result was not saved', error);
      for (const player of summary.players) Object.assign(player, { bread: 0, classes: [] });
    }
    this.saveNumbers();
    return { type: 'runResult', summary: { ...summary, players: summary.players.map((player, seat) => ({ ...player, tag: tagOf(accounts[seat]!.id) })) } };
  }

  stop(why: Stopped): void {
    this.saveNumbers(why);
  }

  /** Once: a fault may come after the end too. */
  private saveNumbers(stopped?: Stopped): void {
    if (this.counted) return;
    this.counted = true;
    const { tallies, numbers, now } = this.options;
    try {
      // Someone who only looked in teaches nothing.
      if (this.run.time >= 20_000) tallies.save(numbers, this.tally.result(this.run, stopped), now());
    } catch (error) {
      console.error('Wyprawa: the numbers for balance were not saved', error);
    }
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

import type { District } from '../src/district/types.ts';
import { BalanceTally } from '../src/sim/balance.ts';
import type { Stopped } from '../src/sim/expedition/tally.ts';
import type { ClassId, EarnedClass } from '../src/sim/classes.ts';
import { admit, createMatch, earnedClasses, featsOf, readmit, stepMatch, type Match, type MatchCommand, type MatchEvent } from '../src/sim/match.ts';
import { characterData, type PlayerInput } from '../src/sim/player.ts';
import { shopOf, viewOf, type ServerMessage } from '../src/sim/protocol.ts';
import { bestUpgrade, type MatchSummary } from '../src/sim/ranking.ts';
import { breadForWaves } from '../src/sim/skins.ts';
import { isWhole, playedOf } from '../src/sim/stays.ts';
import type { WaveDefinition } from '../src/sim/waves.ts';
import type { BalanceStore } from './balance.ts';
import type { Contest, SeatAccount, SeatCommand } from './contest.ts';
import type { FaleStore, TeamResult } from './fale.ts';

export interface FaleOptions {
  district: District;
  waves: readonly WaveDefinition[];
  seed: number;
  nicks: readonly string[];
  classes: readonly ClassId[];
  junk?: readonly string[];
  fale: FaleStore;
  balance: BalanceStore;
  /** The version of the numbers it is played with. */
  numbers: string;
  now: () => number;
}

/** A Mecz of Fale. */
export class FaleContest implements Contest {
  readonly match: Match;
  private readonly options: FaleOptions;
  /** For balancing the game, without a word of who played (§18). */
  private readonly tally: BalanceTally;
  private counted = false;
  /** Events each seat has not been sent. */
  private readonly events: MatchEvent[][];
  private result: Extract<MatchEvent, { type: 'over' }> | null = null;
  /** The view and the events of a step, written once for the whole team. */
  private view: { frame: number; text: string } | null = null;

  constructor(options: FaleOptions) {
    this.options = options;
    const { district, waves, seed, nicks, classes, junk } = options;
    this.match = createMatch({ district, waves, seed, nicks: [...nicks], classes: [...classes], ...(junk ? { junk } : {}) });
    this.tally = new BalanceTally(nicks.length);
    this.events = nicks.map(() => []);
  }

  get frame(): number {
    return this.match.frame;
  }
  get over(): boolean {
    return this.match.phase === 'over';
  }
  get nicks(): readonly string[] {
    return this.match.players.map(({ nick }) => nick);
  }
  hasLeft(seat: number): boolean {
    const { left, arriving } = this.match.players[seat]!;
    return left !== null && !arriving;
  }
  admit(nick: string, classId: ClassId): void {
    admit(this.match, nick, classId);
    this.tally.join();
    this.events.push([]);
    this.view = null;
  }
  readmit(seat: number): void {
    readmit(this.match, seat);
    this.view = null;
  }
  setLag(seat: number, steps: number): void {
    this.match.players[seat]!.lag = steps;
  }

  step(inputs: readonly PlayerInput[], commands: readonly (SeatCommand & { player: number })[]): number[] {
    const { match } = this;
    stepMatch(match, inputs, commands.filter(({ type }) => type !== 'trade') as MatchCommand[]);
    for (const events of this.events) events.push(...match.events);
    this.tally.add(match.wave, match.events);
    this.result ??= match.events.find((event) => event.type === 'over') ?? null;
    return match.events.flatMap((event) => (event.type === 'gone' ? [event.player] : []));
  }

  welcome(seat: number): { district: string } {
    // Whatever happened meanwhile is in the view.
    this.events[seat] = [];
    return { district: this.options.district.id };
  }

  snapshot(seat: number, ack: number): string {
    const { match } = this;
    if (this.view?.frame !== match.frame) this.view = { frame: match.frame, text: JSON.stringify(viewOf(match)) };
    const events = this.events[seat]!;
    this.events[seat] = [];
    const player = match.players[seat]!;
    const me = player.state === 'out' ? null : characterData(player);
    // In a Fala for Dadi's price, who sells then too (§7.1).
    const shop = match.phase === 'break' || match.phase === 'wave' ? shopOf(match, player) : null;
    // As JSON.stringify would write { type: 'snapshot', ack, view, events, me, shop }.
    return `{"type":"snapshot","ack":${JSON.stringify(ack)},"view":${this.view.text},"events":${JSON.stringify(events)},"me":${JSON.stringify(me)},"shop":${JSON.stringify(shop)}}`;
  }

  /** The Ranking and statistics take the result only from here (§14.1), then everyone sees the summary. */
  finish(accounts: readonly SeatAccount[], tagOf: (account: number) => string | null): ServerMessage | null {
    const { match, result: over } = this;
    const { fale, now, district } = this.options;
    if (!over) return null;
    const earned = match.players.map(earnedClasses);
    const played = match.players.map((player) => playedOf(player, over.wave));
    const bread = match.players.map(({ left, entered }, index) => (entered ? breadForWaves(over.wave, left, played[index]) : 0));
    const result: TeamResult = {
      district: district.id,
      players: match.crew,
      wave: over.wave,
      time: over.time,
      points: over.points,
      at: now(),
      members: accounts.flatMap((account, index) => {
        const player = match.players[index]!;
        if (!player.entered) return [];
        const { kills, revives, downs, upgrades } = player;
        return [{ id: account.id, nick: account.nick, kills, revives, downs, upgrades, feats: featsOf(match, index, over.wave), classes: earned[index]!, bread: bread[index]!, ...(isWhole(player) ? {} : { waves: played[index]!.length }) }];
      }),
    };
    let standings: MatchSummary['standings'] = null;
    let fresh: EarnedClass[][] = accounts.map(() => []);
    try {
      const had = accounts.map(({ id }) => fale.classesOf(id));
      standings = fale.save(result);
      fresh = earned.map((classes, index) => classes.filter((id) => !had[index]!.includes(id)));
    } catch (error) {
      console.error('Fale: the result was not saved', error);
    }
    this.saveNumbers(over.wave);
    const summary: MatchSummary = {
      wave: over.wave,
      time: over.time,
      points: over.points,
      standings,
      crew: match.crew,
      players: match.players.map(({ nick, entered, kills, revives, downs, earned: brushes, upgrades, left }, index) => ({ nick, kills, revives, downs, earned: brushes, best: bestUpgrade(upgrades), left, tag: tagOf(accounts[index]!.id), feats: featsOf(match, index, over.wave), classes: fresh[index]!, bread: standings ? bread[index]! : 0, ...(entered ? {} : { waited: true as const }) })),
    };
    return { type: 'result', summary };
  }

  stop(why: Stopped): void {
    const { phase, wave } = this.match;
    // The Fala going on was not beaten.
    this.saveNumbers(this.result?.wave ?? (phase === 'wave' ? wave - 1 : wave), why);
  }

  /** Once: a fault may come after the end too. */
  private saveNumbers(wave: number, stopped?: Stopped): void {
    if (this.counted) return;
    this.counted = true;
    const { balance, numbers, now } = this.options;
    try {
      const made = this.tally.result(this.match, wave, stopped);
      if (made) balance.save(numbers, made, now());
    } catch (error) {
      console.error('Fale: the numbers for balance were not saved', error);
    }
  }

  status(): ReturnType<Contest['status']> {
    const { phase, wave, points, time, players } = this.match;
    return { phase, wave, points, time, players: players.map(({ nick, state, hearts, maxHearts, brushes, kills, downs, left }) => ({ nick, state, hearts, maxHearts, brushes, kills, downs, left })) };
  }
}

/**
 * Numbers for balancing the Wyprawa (docs/Wyprawa-multiplayer.md): the match server counts them on the way, the admin
 * panel reads them. As in Fale, no account, nick or code is in them.
 */
import { CLASS_IDS, type ClassId } from '../classes.ts';
import { LOOT_IDS, type Curses, type LootId } from './finds.ts';
import { heldBy } from './loot.ts';
import { isStanding, type DealtBy, type Run, type RunHitSource, type Traveller } from './state.ts';
import type { WardenId } from './wardens.ts';

export interface TallyPlayer {
  classId: ClassId;
  /** Krainy completed when she left for good, null when she stayed. */
  left: number | null;
  /** Krainy completed before she came; missing when she was there from the start. */
  joined?: number;
  kills: number;
  revives: number;
  downs: number;
  /** Times she was Wyłączona. */
  outs: number;
  earned: number;
  /** Skrzynki she opened. */
  opened: number;
  hits: Partial<Record<RunHitSource, number>>;
  /** Every Powalenie: where, after how many Krainy, and by whom. */
  fell: { land: string; completed: number; by: RunHitSource }[];
  /** What she picked up from the ground, how many of each. */
  taken: Partial<Record<LootId, number>>;
  curses: Curses;
  /** One for every fight she stood in at its start. This and the two below are missing in the Wyprawy saved before 2026-12-31. */
  sets?: TallySet[];
  /** What she held at the end. */
  held?: Things;
  /** Life she took from vampires, by what. */
  dealt?: Partial<Record<DealtBy, number>>;
}

/** Everything she holds: Znaleziska, every Broń and a Cebula, how many of each. */
export type Things = Partial<Record<LootId, number>>;

/** What one player held as a Strażnik came, and how she did until the end of that fight. */
export interface TallySet {
  /** Which of `fights`. */
  fight: number;
  things: Things;
  hits: number;
  downs: number;
  kills: number;
  /** Life she took from vampires, the Strażnik's too. */
  dealt: number;
}

/** A fight with a Strażnik Krainy, or with Rani Izabela: when it began, how ready the team was, how it went. */
export interface TallyFight {
  /** Who came: one Strażnik, two from the second Pętla, or Rani Izabela. */
  wardens: WardenId[];
  land: string;
  completed: number;
  /** The minute of the Wyprawa it began, rounded, and how many minutes after entering its Kraina (the Posąg woken). */
  minute: number;
  after: number;
  /** Players standing then, and the things (Znaleziska and every Broń) each held, on average. */
  standing: number;
  held: number;
  /** Seconds until the last of them was beaten; null when the Wyprawa ended first. */
  seconds: number | null;
  /** Powalenia during it. */
  downs: number;
  /** The part of their life left at the end, 0–1; 0 when beaten. Missing in the fights saved before 2026-12-31. */
  lifeLeft?: number;
}

/** Why a Mecz ended before its end: a fault of the game, or the server going down, as for a new version. */
export type Stopped = 'error' | 'restart';

export interface TallyRun {
  /** Only in one that did not come to its end. */
  stopped?: Stopped;
  won: boolean;
  completed: number;
  /** Where it ended. */
  land: string;
  minutes: number;
  beaten: number;
  /** The Krainy and the Nocne targi, in order, with the minute each was entered. */
  path: { land: string; minute: number }[];
  /** In no order: their seats would tell who the host was. */
  players: TallyPlayer[];
  /** In order. Missing in the Wyprawy saved before 2026-12-25. */
  fights?: TallyFight[];
}

/** A saved Wyprawa with the numbers of the game it was played with, and the Monday of its week. */
export interface TallyRecord extends TallyRun {
  version: string;
  week: string;
}

/** GET admin/wyprawy. */
export interface TallyData {
  versions: { id: string; since: number }[];
  runs: TallyRecord[];
}

/**
 * The Ranking keeps the exact time and vampires beaten next to the nicks: rounded, they seldom lead from here to there
 * (of the first 34 Wyprawy 7, not 32). Alone her kills are all the vampires beaten, so they are rounded as much.
 * Records saved before 2026-12-31 have tenths of a minute and exact counts.
 */
const ROUNDED = { minutes: 2, vampires: 25 } as const;
const rounded = (value: number, to: number): number => Math.round(value / to) * to;
const minuteOf = (run: Run): number => rounded(run.time / 60_000, ROUNDED.minutes);
const tenth = (value: number): number => Math.round(value * 10) / 10;

export function thingsOf({ finds, arms, onions }: Traveller): Things {
  const things: Things = { ...finds };
  for (const slot of arms.slots) if (slot !== null) things[slot] = 1;
  if (onions > 0) things.onion = onions;
  return things;
}

const dealtBy = ({ dealt }: Traveller): number => Object.values(dealt).reduce((sum, life) => sum + life, 0);

const wardensOf = (run: Run): Run['foes'] => run.foes.filter(({ warden }) => warden !== null);

export class RunTally {
  private readonly counts: Pick<TallyPlayer, 'outs' | 'opened' | 'hits' | 'fell' | 'taken'>[] = [];
  private readonly sets: TallySet[][] = [];
  /** When this Kraina was entered, in ms. */
  private entered = 0;
  private readonly path: TallyRun['path'];
  private readonly fights: TallyFight[] = [];
  /** The fight going on: when it began, in ms, how many of its Strażnicy are still up, and the set of each player in it. */
  private fight: { record: TallyFight; at: number; up: number; life: number; sets: { player: number; set: TallySet; kills: number; dealt: number }[] } | null = null;

  constructor(run: Run) {
    this.seat(run);
    this.path = [{ land: run.land.id, minute: 0 }];
  }

  /** A place for everyone, also for those who have come since. */
  private seat(run: Run): void {
    while (this.counts.length < run.players.length) {
      this.counts.push({ outs: 0, opened: 0, hits: {}, fell: [], taken: {} });
      this.sets.push([]);
    }
  }

  private begin(run: Run, wardens: WardenId[]): void {
    // Two begun one after the other would share the first one's numbers.
    this.end(run);
    const standing = run.players.filter(isStanding);
    const record: TallyFight = {
      wardens,
      land: run.land.id,
      completed: run.completed,
      minute: minuteOf(run),
      after: tenth((run.time - this.entered) / 60_000),
      standing: standing.length,
      held: standing.length === 0 ? 0 : tenth(standing.reduce((sum, player) => sum + heldBy(player), 0) / standing.length),
      seconds: null,
      downs: 0,
    };
    this.fights.push(record);
    const sets = run.players.flatMap((one, player) => {
      if (!isStanding(one)) return [];
      const set: TallySet = { fight: this.fights.length - 1, things: thingsOf(one), hits: 0, downs: 0, kills: 0, dealt: 0 };
      this.sets[player]!.push(set);
      return [{ player, set, kills: one.kills, dealt: dealtBy(one) }];
    });
    this.fight = { record, at: run.time, up: wardens.length, life: wardensOf(run).reduce((sum, { mostLife }) => sum + mostLife, 0), sets };
  }

  /** The fight is over, whoever won it. */
  private end(run: Run): void {
    this.count(run);
    this.fight = null;
  }

  private count(run: Run): void {
    for (const { player, set, kills, dealt } of this.fight?.sets ?? []) {
      const one = run.players[player]!;
      set.kills = one.kills - kills;
      set.dealt = Math.round(dealtBy(one) - dealt);
    }
  }

  /** The events of one step, in their order: a Powalenie comes right after the hit that made it. */
  add(run: Run): void {
    this.seat(run);
    const last = new Map<number, RunHitSource>();
    for (const event of run.events) {
      if (event.type === 'woken') this.begin(run, event.wardens);
      else if (event.type === 'reign' && event.phase === 0) this.begin(run, ['izabela']);
      else if (event.type === 'beaten' && this.fight && --this.fight.up <= 0) {
        this.fight.record.seconds = Math.round((run.time - this.fight.at) / 1000);
        this.fight.record.lifeLeft = 0;
        this.end(run);
      }
      if (event.type === 'downed' && this.fight) this.fight.record.downs++;
      if (event.type === 'downed' || event.type === 'hurt') {
        const own = this.fight?.sets.find(({ player }) => player === event.player)?.set;
        if (own) own[event.type === 'hurt' ? 'hits' : 'downs']++;
      }
      if (event.type === 'land') {
        this.path.push({ land: event.id, minute: minuteOf(run) });
        this.entered = run.time;
        this.end(run);
      } else if (event.type === 'hurt') {
        const { hits } = this.counts[event.player]!;
        hits[event.by] = (hits[event.by] ?? 0) + 1;
        last.set(event.player, event.by);
      } else if (event.type === 'downed') {
        const by = last.get(event.player);
        if (by) this.counts[event.player]!.fell.push({ land: run.land.id, completed: run.completed, by });
      } else if (event.type === 'out') this.counts[event.player]!.outs++;
      else if (event.type === 'opened' && event.brushes === 0) this.counts[event.player]!.opened++;
      else if (event.type === 'taken') {
        const { taken } = this.counts[event.player]!;
        taken[event.loot] = (taken[event.loot] ?? 0) + 1;
      }
    }
  }

  /** `stopped`: before its end, so nothing here says how the team would have done. */
  result(run: Run, stopped?: Stopped): TallyRun {
    this.seat(run);
    this.count(run);
    if (this.fight && this.fight.life > 0) {
      const left = wardensOf(run).reduce((sum, { life }) => sum + Math.max(0, life), 0);
      this.fight.record.lifeLeft = Math.round((100 * left) / this.fight.life) / 100;
    }
    return {
      ...(stopped ? { stopped } : {}),
      won: run.won,
      completed: run.completed,
      land: run.land.id,
      minutes: minuteOf(run),
      beaten: rounded(run.beaten, ROUNDED.vampires),
      path: this.path,
      fights: this.fights,
      players: run.players.flatMap((player, index) => {
        if (!player.entered) return [];
        const { classId, left, joined, kills, revives, downs, earned, curses, dealt } = player;
        return [{
          ...(joined > 0 ? { joined } : {}),
          classId, left, kills: rounded(kills, ROUNDED.vampires), revives, downs, earned, curses: { ...curses }, ...this.counts[index]!,
          sets: this.sets[index]!,
          held: thingsOf(player),
          dealt: Object.fromEntries(Object.entries(dealt).map(([by, life]) => [by, Math.round(life)])),
        }];
      }),
    };
  }
}

// ── The report of the admin panel ───────────────────────────────────────────

/**
 * How players with a thing, or with two together, did in fights with Strażnicy, next to those without it. Who goes far
 * holds more of everything, so only fights after as many Krainy, in a team as big, are put side by side: `compared` of
 * the `fights`; the rest had nobody without it to compare with. Rates are for one player in one fight.
 */
export interface SetReport {
  things: LootId[];
  fights: number;
  compared: number;
  /** Null when nothing could be compared. */
  with: SetRates | null;
  without: SetRates | null;
}

export interface SetRates {
  won: number;
  hits: number;
  downs: number;
  dealt: number;
}

export interface TallyReport {
  /** Those that came to their end; all below is of them only. */
  runs: number;
  stopped: Record<Stopped, number>;
  wins: number;
  /** On average, in minutes. */
  minutes: number;
  completed: number;
  beaten: number;
  lands: { land: string; entered: number; ended: number; downs: number }[];
  sources: { by: RunHitSource; hits: number; downs: number }[];
  loot: { loot: LootId; taken: number; perRun: number }[];
  /** Every thing held in a fight, and every pair held together in at least PAIRS_FROM fights, and each also without the other; the most often seen first. */
  things: SetReport[];
  pairs: SetReport[];
  /** Life taken from vampires, by what: the part of all, and for one player who used it. */
  dealt: { by: DealtBy; part: number; players: number; perPlayer: number }[];
  classes: { classId: ClassId; players: number; kills: number; downs: number; revives: number; completed: number }[];
  /** By who came, e.g. "vladimir" or "granny+commander": averages over their fights; `seconds` only over those won, `lifeLeft` over those lost that kept it. */
  fights: { wardens: string; fights: number; won: number; after: number; held: number; seconds: number; downs: number; ended: number; lifeLeft: number | null }[];
}

const sum = <T>(items: readonly T[], of: (item: T) => number): number => items.reduce((total, item) => total + of(item), 0);
const each = (total: number, count: number): number => (count === 0 ? 0 : total / count);

/** A pair seen fewer times says nothing yet, and there are over a thousand of them. */
export const PAIRS_FROM = 3;

interface Stand {
  /** Alike enough to compare: Krainy completed and players in the team. */
  group: string;
  things: ReadonlySet<LootId>;
  rates: SetRates;
}

function standsOf(runs: readonly TallyRun[]): Stand[] {
  return runs.flatMap((run) =>
    run.players.flatMap(({ sets = [] }) =>
      sets.flatMap(({ fight, things, hits, downs, dealt }) => {
        const own = run.fights?.[fight];
        if (!own) return [];
        return [{ group: `${own.completed}/${run.players.length}`, things: new Set(Object.keys(things) as LootId[]), rates: { won: own.seconds === null ? 0 : 1, hits, downs, dealt } }];
      }),
    ),
  );
}

const averageRates = (all: readonly SetRates[]): SetRates => ({
  won: each(sum(all, ({ won }) => won), all.length),
  hits: each(sum(all, ({ hits }) => hits), all.length),
  downs: each(sum(all, ({ downs }) => downs), all.length),
  dealt: each(sum(all, ({ dealt }) => dealt), all.length),
});

function compare(stands: readonly Stand[], things: LootId[]): SetReport {
  const having = stands.filter((stand) => things.every((id) => stand.things.has(id)));
  const pairs = having.flatMap(({ group, rates }) => {
    const others = stands.filter((stand) => stand.group === group && !things.every((id) => stand.things.has(id)));
    return others.length === 0 ? [] : [{ rates, others: averageRates(others.map((stand) => stand.rates)) }];
  });
  return {
    things,
    fights: having.length,
    compared: pairs.length,
    with: pairs.length === 0 ? null : averageRates(pairs.map(({ rates }) => rates)),
    without: pairs.length === 0 ? null : averageRates(pairs.map(({ others }) => others)),
  };
}

function setsOf(runs: readonly TallyRun[]): Pick<TallyReport, 'things' | 'pairs'> {
  const stands = standsOf(runs);
  const seen = LOOT_IDS.filter((id) => stands.some(({ things }) => things.has(id)));
  const often = (a: SetReport, b: SetReport): number => b.fights - a.fights;
  const count = (...ids: LootId[]): number => stands.filter(({ things }) => ids.every((id) => things.has(id))).length;
  /** One never seen without the other says no more than it does alone, as with the breath nearly everyone keeps. */
  const tells = (a: LootId, b: LootId): boolean => {
    const both = count(a, b);
    return both >= PAIRS_FROM && both < count(a) && both < count(b);
  };
  return {
    things: seen.map((id) => compare(stands, [id])).sort(often),
    pairs: seen.flatMap((a, at) => seen.slice(at + 1).filter((b) => tells(a, b)).map((b) => compare(stands, [a, b]))).sort(often),
  };
}

function dealtOf(players: readonly TallyPlayer[]): TallyReport['dealt'] {
  const all = sum(players, ({ dealt = {} }) => sum(Object.values(dealt), (life) => life));
  return [...new Set(players.flatMap(({ dealt = {} }) => Object.keys(dealt) as DealtBy[]))]
    .map((by) => {
      const own = players.flatMap(({ dealt = {} }) => dealt[by] ?? []);
      const life = sum(own, (one) => one);
      return { by, part: each(life, all), players: own.length, perPlayer: each(life, own.length) };
    })
    .sort((a, b) => b.part - a.part);
}

export function tallyReport(all: readonly TallyRun[]): TallyReport {
  const runs = all.filter(({ stopped }) => !stopped);
  const players = runs.flatMap((run) => run.players.map((player) => ({ ...player, completed: (player.left ?? run.completed) - (player.joined ?? 0) })));
  const fell = players.flatMap((player) => player.fell);
  const lands = [...new Set(runs.flatMap(({ path }) => path.map(({ land }) => land)))];
  const sources = [...new Set(players.flatMap(({ hits }) => Object.keys(hits) as RunHitSource[]))];
  return {
    runs: runs.length,
    stopped: { error: all.filter(({ stopped }) => stopped === 'error').length, restart: all.filter(({ stopped }) => stopped === 'restart').length },
    ...setsOf(runs),
    dealt: dealtOf(players),
    wins: runs.filter(({ won }) => won).length,
    minutes: each(sum(runs, ({ minutes }) => minutes), runs.length),
    completed: each(sum(runs, ({ completed }) => completed), runs.length),
    beaten: each(sum(runs, ({ beaten }) => beaten), runs.length),
    lands: lands
      .map((land) => ({
        land,
        entered: sum(runs, ({ path }) => path.filter((one) => one.land === land).length),
        ended: runs.filter((run) => !run.won && run.land === land).length,
        downs: fell.filter((one) => one.land === land).length,
      }))
      .sort((a, b) => b.entered - a.entered),
    sources: sources.map((by) => ({ by, hits: sum(players, ({ hits }) => hits[by] ?? 0), downs: fell.filter((one) => one.by === by).length })).sort((a, b) => b.downs - a.downs || b.hits - a.hits),
    loot: LOOT_IDS
      .map((id) => ({ loot: id, taken: sum(players, ({ taken }) => taken[id] ?? 0) }))
      .filter(({ taken }) => taken > 0)
      .map((one) => ({ ...one, perRun: each(one.taken, runs.length) }))
      .sort((a, b) => b.taken - a.taken),
    classes: CLASS_IDS.map((classId) => {
      const own = players.filter((player) => player.classId === classId);
      return {
        classId,
        players: own.length,
        kills: each(sum(own, ({ kills }) => kills), own.length),
        downs: each(sum(own, ({ downs }) => downs), own.length),
        revives: each(sum(own, ({ revives }) => revives), own.length),
        completed: each(sum(own, ({ completed }) => completed), own.length),
      };
    }).filter((one) => one.players > 0),
    fights: fightsOf(runs),
  };
}

function fightsOf(runs: readonly TallyRun[]): TallyReport['fights'] {
  const all = runs.flatMap((run) => (run.fights ?? []).map((fight, at, own) => ({ ...fight, ended: !run.won && fight.seconds === null && at === own.length - 1 })));
  const groups = [...new Set(all.map(({ wardens }) => wardens.join('+')))];
  return groups
    .map((wardens) => {
      const own = all.filter((fight) => fight.wardens.join('+') === wardens);
      const won = own.filter(({ seconds }) => seconds !== null);
      const lost = own.filter(({ seconds, lifeLeft }) => seconds === null && lifeLeft !== undefined);
      return {
        wardens,
        fights: own.length,
        won: won.length,
        after: each(sum(own, ({ after }) => after), own.length),
        held: each(sum(own, ({ held }) => held), own.length),
        seconds: each(sum(won, ({ seconds }) => seconds!), won.length),
        downs: each(sum(own, ({ downs }) => downs), own.length),
        ended: own.filter(({ ended }) => ended).length,
        lifeLeft: lost.length === 0 ? null : each(sum(lost, ({ lifeLeft }) => lifeLeft!), lost.length),
      };
    })
    .sort((a, b) => b.fights - a.fights);
}

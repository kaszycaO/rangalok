/**
 * Numbers for balancing the Wyprawa (docs/Wyprawa-multiplayer.md): the match server counts them on the way, the admin
 * panel reads them. As in Fale, no account, nick or code is in them.
 */
import { CLASS_IDS, type ClassId } from '../classes.ts';
import { FIND_IDS, WEAPON_FINDS, type Curses, type LootId } from './finds.ts';
import { isStanding, type Run, type RunHitSource, type Traveller } from './state.ts';
import type { WardenId } from './wardens.ts';

export interface TallyPlayer {
  classId: ClassId;
  /** Krainy completed when she left for good, null when she stayed. */
  left: number | null;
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
}

/** A fight with a Strażnik Krainy, or with Rani Izabela: when it began, how ready the team was, how it went. */
export interface TallyFight {
  /** Who came: one Strażnik, two from the second Pętla, or Rani Izabela. */
  wardens: WardenId[];
  land: string;
  completed: number;
  /** The minute of the Wyprawa it began, and how many minutes after entering its Kraina (the Posąg woken). */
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

export interface TallyRun {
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

const minuteOf = (run: Run): number => Math.round(run.time / 6000) / 10;
const tenth = (value: number): number => Math.round(value * 10) / 10;

/** Znaleziska, and every Broń besides the breath. */
export const heldBy = (player: Traveller): number =>
  Object.values(player.finds).reduce<number>((sum, count) => sum + (count ?? 0), 0) + player.arms.slots.filter((slot) => slot !== null && slot !== 'breath').length;

const wardensOf = (run: Run): Run['foes'] => run.foes.filter(({ warden }) => warden !== null);

export class RunTally {
  private readonly counts: Pick<TallyPlayer, 'outs' | 'opened' | 'hits' | 'fell' | 'taken'>[];
  private readonly path: TallyRun['path'];
  private readonly fights: TallyFight[] = [];
  /** The fight going on: when it began, in ms, and how many of its Strażnicy are still up. */
  private fight: { record: TallyFight; at: number; up: number; life: number } | null = null;

  constructor(run: Run) {
    this.counts = run.players.map(() => ({ outs: 0, opened: 0, hits: {}, fell: [], taken: {} }));
    this.path = [{ land: run.land.id, minute: 0 }];
  }

  private begin(run: Run, wardens: WardenId[]): void {
    const standing = run.players.filter(isStanding);
    const entered = this.path.at(-1)!.minute;
    const record: TallyFight = {
      wardens,
      land: run.land.id,
      completed: run.completed,
      minute: minuteOf(run),
      after: tenth(minuteOf(run) - entered),
      standing: standing.length,
      held: standing.length === 0 ? 0 : tenth(standing.reduce((sum, player) => sum + heldBy(player), 0) / standing.length),
      seconds: null,
      downs: 0,
    };
    this.fights.push(record);
    this.fight = { record, at: run.time, up: wardens.length, life: wardensOf(run).reduce((sum, { mostLife }) => sum + mostLife, 0) };
  }

  /** The events of one step, in their order: a Powalenie comes right after the hit that made it. */
  add(run: Run): void {
    const last = new Map<number, RunHitSource>();
    for (const event of run.events) {
      if (event.type === 'woken') this.begin(run, event.wardens);
      else if (event.type === 'reign' && event.phase === 0) this.begin(run, ['izabela']);
      else if (event.type === 'beaten' && this.fight && --this.fight.up <= 0) {
        this.fight.record.seconds = Math.round((run.time - this.fight.at) / 1000);
        this.fight.record.lifeLeft = 0;
        this.fight = null;
      }
      if (event.type === 'downed' && this.fight) this.fight.record.downs++;
      if (event.type === 'land') {
        this.path.push({ land: event.id, minute: minuteOf(run) });
        this.fight = null;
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

  result(run: Run): TallyRun {
    if (this.fight && this.fight.life > 0) {
      const left = wardensOf(run).reduce((sum, { life }) => sum + Math.max(0, life), 0);
      this.fight.record.lifeLeft = Math.round((100 * left) / this.fight.life) / 100;
    }
    return {
      won: run.won,
      completed: run.completed,
      land: run.land.id,
      minutes: minuteOf(run),
      beaten: run.beaten,
      path: this.path,
      fights: this.fights,
      players: run.players.map(({ classId, left, kills, revives, downs, earned, curses }, index) => ({ classId, left, kills, revives, downs, earned, curses: { ...curses }, ...this.counts[index]! })),
    };
  }
}

// ── The report of the admin panel ───────────────────────────────────────────

export interface TallyReport {
  runs: number;
  wins: number;
  /** On average, in minutes. */
  minutes: number;
  completed: number;
  beaten: number;
  lands: { land: string; entered: number; ended: number; downs: number }[];
  sources: { by: RunHitSource; hits: number; downs: number }[];
  loot: { loot: LootId; taken: number; perRun: number }[];
  classes: { classId: ClassId; players: number; kills: number; downs: number; revives: number; completed: number }[];
  /** By who came, e.g. "vladimir" or "granny+commander": averages over their fights; `seconds` only over those won, `lifeLeft` over those lost that kept it. */
  fights: { wardens: string; fights: number; won: number; after: number; held: number; seconds: number; downs: number; ended: number; lifeLeft: number | null }[];
}

const sum = <T>(items: readonly T[], of: (item: T) => number): number => items.reduce((total, item) => total + of(item), 0);
const each = (total: number, count: number): number => (count === 0 ? 0 : total / count);

export function tallyReport(runs: readonly TallyRun[]): TallyReport {
  const players = runs.flatMap((run) => run.players.map((player) => ({ ...player, completed: player.left ?? run.completed })));
  const fell = players.flatMap((player) => player.fell);
  const lands = [...new Set(runs.flatMap(({ path }) => path.map(({ land }) => land)))];
  const sources = [...new Set(players.flatMap(({ hits }) => Object.keys(hits) as RunHitSource[]))];
  const loot = [...FIND_IDS, ...(Object.keys(WEAPON_FINDS) as LootId[])];
  return {
    runs: runs.length,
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
    loot: loot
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

/** What is kept of Wyprawy (docs/Wyprawa-multiplayer.md, Ranking): the Ranking, her statistics, what a Wyprawa proves. Shared by the servers and the page. */
import { EXPEDITION } from '../../config/expedition.ts';
import type { RunTable } from './result.ts';
import { isWhole, playedOf } from '../stays.ts';
import type { Run } from './state.ts';

/** Changed with the balance of the Wyprawa: a new season of its Ranking. */
export const RUN_SEASON = 1;
/** Ekspresem: Rani Izabela beaten before this, in ms. */
export const EXPRESS = 25 * 60_000;
export const COLLECTION = 20;
export const CURSED = 3;

/** What one Wyprawa proves for a player: the eight Osiągnięcia, and `taxman` for the character of the Poborca Barw. */
export const RUN_FEATS = ['firstLand', 'audience', 'solo', 'secondLap', 'taxReturn', 'cursed', 'express', 'collection', 'taxman'] as const;
export type RunFeat = (typeof RUN_FEATS)[number];

const total = (counts: Partial<Record<string, number>>): number => Object.values(counts).reduce<number>((sum, count) => sum + (count ?? 0), 0);

/** Won with her: there at the end, and through at least one Kraina if she came late. */
export const wonWith = (run: Pick<Run, 'won' | 'completed'>, player: Run['players'][number]): boolean =>
  run.won && player.left === null && (isWhole(player) || playedOf(player, run.completed).length > 0);

/** Who left for good, or came late, takes only what she had walked through. */
export function runFeats(run: Pick<Run, 'players' | 'completed' | 'won' | 'time' | 'met' | 'robbed'>, index: number): RunFeat[] {
  const player = run.players[index]!;
  const { left, finds, curses } = player;
  const whole = isWhole(player);
  const completed = playedOf(player, run.completed).length;
  const won = wonWith(run, player);
  const taxman = left === null && run.met.slice(player.metBefore).includes('collector');
  const proven: Record<RunFeat, boolean> = {
    firstLand: completed >= 1,
    audience: won,
    solo: won && whole && run.players.length === 1,
    secondLap: completed >= 2 * EXPEDITION.stages,
    taxReturn: taxman && !run.robbed,
    cursed: won && total(curses) >= CURSED,
    express: won && whole && run.time < EXPRESS,
    collection: total(finds) >= COLLECTION,
    taxman,
  };
  return RUN_FEATS.filter((feat) => proven[feat]);
}

export interface RunEntry {
  place: number;
  nicks: string[];
  completed: number;
  /** In ms: to the victory in one table, to the last Kraina completed in the other. */
  time: number;
  won: boolean;
  beaten: number;
  /** Epoch ms. */
  at: number;
}

export interface RunRankingView {
  players: number;
  table: RunTable;
  top: RunEntry[];
  /** Her best entry, with its place, when she has one. */
  mine: RunEntry | null;
}

export interface RunStats {
  runs: number;
  wins: number;
  kills: number;
  revives: number;
  downs: number;
  /** The most Krainy completed. */
  farthest: number;
  /** Her fastest victory in the first Pętla, in ms. */
  fastest: number | null;
  feats: RunFeat[];
}

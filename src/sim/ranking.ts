/** The Ranking of Fale and the summary of a Mecz (docs/Fale-multiplayer.md §1.1, §14): shared by the servers and the page. */
import { QUALITIES, cardName, isCurse, levelOf, UPGRADE_IDS, UPGRADES, type Owned, type UpgradeId } from './upgrades.ts';

/** Fala: the highest Fala beaten, the shorter time first; Punkty: the most. */
export type RankingTable = 'wave' | 'points';
export const RANKING_TABLES: readonly RankingTable[] = ['wave', 'points'];
export const RANKING_SIZE = 100;
/** Changed with the balance of Fale: a new season of the Ranking (§14.1). */
export const BALANCE_VERSION = 1;

export interface RankingEntry {
  place: number;
  nicks: string[];
  wave: number;
  /** To the end of the last Fala beaten, in ms. */
  time: number;
  points: number;
  /** Epoch ms. */
  at: number;
}

export interface RankingView {
  district: string;
  players: number;
  table: RankingTable;
  top: RankingEntry[];
  /** Her best entry, with its place, when she has one. */
  mine: RankingEntry | null;
}

/** Where a result stands in one table: its place in the top 100, or how many teams it beats. */
export interface Standing {
  place: number | null;
  /** Percent of the other teams it beats. */
  betterThan: number;
}

export interface PlayerSummary {
  nick: string;
  kills: number;
  revives: number;
  downs: number;
  /** Pędzle got in the match. */
  earned: number;
  /** Her best Ulepszenie, e.g. "Czerwień II"; null without one. */
  best: string | null;
  /** The Fala she left the match in (§11.4). */
  left: number | null;
  /** `Nick#1234`, to add her as a friend (§13). */
  tag: string | null;
}

export interface MatchSummary {
  wave: number;
  time: number;
  points: number;
  /** Null when the result was not saved (e.g. the database failed). */
  standings: Record<RankingTable, Standing> | null;
  players: PlayerSummary[];
}

export interface FaleStats {
  matches: number;
  kills: number;
  revives: number;
  downs: number;
  /** The highest Fala beaten, by the number of players. */
  best: Partial<Record<'1' | '2' | '3' | '4', number>>;
  /** The Ulepszenie she has bought most, by name. */
  favourite: string | null;
}

/** The best Ulepszenie she has: the rarest, then the highest level; Klątwy and Pomocnicy do not count. */
export function bestUpgrade(owned: Owned): string | null {
  const rank = (id: UpgradeId): number => QUALITIES.indexOf(UPGRADES[id].quality) * 10 + levelOf(owned, id);
  const kept = UPGRADE_IDS.filter((id) => levelOf(owned, id) > 0 && !isCurse(id) && UPGRADES[id].group !== 'helper');
  if (kept.length === 0) return null;
  const best = kept.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  return cardName(best, levelOf(owned, best));
}

/** "12:34" or "1:02:03". */
export function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const [hours, minutes, rest] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const two = (value: number): string => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}

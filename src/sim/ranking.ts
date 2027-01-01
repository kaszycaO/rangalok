/** The Ranking of Fale and the summary of a Mecz (docs/Fale-multiplayer.md §1.1, §14): shared by the servers and the page. */
import type { EarnedClass } from './classes.ts';
import { QUALITIES, cardName, isCurse, levelOf, UPGRADE_IDS, UPGRADES, type Owned, type UpgradeId } from './upgrades.ts';

/** Fala: the highest Fala beaten, the shorter time first; Punkty: the most. */
export type RankingTable = 'wave' | 'points';
export const RANKING_TABLES: readonly RankingTable[] = ['wave', 'points'];
export const RANKING_SIZE = 100;
/** Changed with the balance of Fale: a new season of the Ranking (§14.1). */
export const BALANCE_VERSION = 1;

/** How many played: each has its own Ranking. */
export const TEAM_SIZES = ['1', '2', '3', '4', '5', '6'] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];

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
  /** Osiągnięcia of Fale she has made in this match, those of the team too (§15.2). */
  feats: FaleFeat[];
  /** Klasy this match has given her account for the first time (§17.4). */
  classes: EarnedClass[];
  /** Kromki chleba for this match (§20); 0 when it was not saved. */
  bread: number;
  /** She only waited to come in, and it ended: nothing of it is hers. */
  waited?: true;
}

/** What one match proves for the Osiągnięcia of Fale (§15.2); the Fala reached and revives are counted apart. */
export type FaleFeat = 'legendary' | 'ghostRevive' | 'blanks' | 'onions' | 'cursed' | 'fullTeam' | 'allZones' | 'closedZones';

export interface MatchSummary {
  wave: number;
  time: number;
  points: number;
  /** Null when the result was not saved (e.g. the database failed). */
  standings: Record<RankingTable, Standing> | null;
  /** The most players at once. */
  crew: number;
  players: PlayerSummary[];
}

export interface FaleStats {
  matches: number;
  kills: number;
  revives: number;
  downs: number;
  /** The highest Fala beaten, by the number of players. */
  best: Partial<Record<TeamSize, number>>;
  /** The Ulepszenie she has bought most, by name. */
  favourite: string | null;
  /** Osiągnięcia of Fale proven in any match (§15.2). */
  feats: FaleFeat[];
  /** Klasy earned in any match (§17.4). */
  classes: EarnedClass[];
  /** Matches in which Fala SIEGE_WAVE was beaten: each gives one Obraz of Oblężenie (§15.1). */
  sieges: number;
}

/** Beaten, it gives an Obraz of Oblężenie, one a match while the pool lasts (§15.1). */
export const SIEGE_WAVE = 15;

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

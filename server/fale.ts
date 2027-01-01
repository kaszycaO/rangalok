/** The Ranking and statistics of Fale in the database (docs/Fale-multiplayer.md §14). Only the match server writes them. */
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import {
  BALANCE_VERSION,
  RANKING_SIZE,
  type FaleStats,
  type FaleFeat,
  SIEGE_WAVE,
  type RankingEntry,
  type RankingTable,
  type RankingView,
  type Standing,
} from '../src/sim/ranking.ts';
import { EARNED_CLASSES, parseEarned, type EarnedClass } from '../src/sim/classes.ts';
import { isUpgradeId, UPGRADES, type Owned } from '../src/sim/upgrades.ts';
import { transaction } from './db.ts';
import { createSkinStore } from './skins.ts';

export const FALE_SCHEMA = `
CREATE TABLE IF NOT EXISTS fale_results (
  id INTEGER PRIMARY KEY,
  district TEXT NOT NULL,
  players INTEGER NOT NULL,
  wave INTEGER NOT NULL,
  time INTEGER NOT NULL,
  points INTEGER NOT NULL,
  nicks TEXT NOT NULL,
  team_key TEXT NOT NULL,
  balance INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS fale_results_table ON fale_results (district, players, balance);
CREATE TABLE IF NOT EXISTS fale_stats (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  matches INTEGER NOT NULL DEFAULT 0,
  kills INTEGER NOT NULL DEFAULT 0,
  revives INTEGER NOT NULL DEFAULT 0,
  downs INTEGER NOT NULL DEFAULT 0,
  best TEXT NOT NULL DEFAULT '{}',
  upgrades TEXT NOT NULL DEFAULT '{}'
) STRICT;
`;

export interface TeamMember {
  id: number;
  nick: string;
  kills: number;
  revives: number;
  downs: number;
  upgrades: Owned;
  /** Osiągnięcia of Fale this match proved for her (§15.2). */
  feats: FaleFeat[];
  /** Klasy this match gives her (§17.4). */
  classes: EarnedClass[];
  /** Kromki chleba this match gives her (§20). */
  bread: number;
  /** Fale beaten with her, when she was not there for all of them: her own record goes by it. */
  waves?: number;
}

export interface TeamResult {
  district: string;
  /** The most players at once in the match (§14.1). */
  players: number;
  wave: number;
  time: number;
  points: number;
  members: TeamMember[];
  at: number;
}

/** The same team: the same accounts, in any order. */
export const teamKey = (ids: readonly number[]): string => `,${[...new Set(ids)].sort((a, b) => a - b).join(',')},`;

const ORDER: Record<RankingTable, string> = {
  wave: 'wave DESC, time ASC, created_at ASC',
  points: 'points DESC, created_at ASC',
};

/** SQL: is row `x` better than row `y` in this table? */
const better = (table: RankingTable, x: string, y: string): string =>
  table === 'wave' ? `(${x}.wave > ${y}.wave OR (${x}.wave = ${y}.wave AND ${x}.time < ${y}.time))` : `${x}.points > ${y}.points`;
/** SQL: do rows `x` and `y` tie in this table? */
const tied = (table: RankingTable, x: string, y: string): string =>
  table === 'wave' ? `${x}.wave = ${y}.wave AND ${x}.time = ${y}.time` : `${x}.points = ${y}.points`;

interface Row {
  nicks: string;
  wave: number;
  time: number;
  points: number;
  created_at: number;
  team_key: string;
}

/** The best result of each team in a table: the Ranking keeps one entry per team. */
const bestOf = (table: RankingTable): string => `
  SELECT * FROM (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY team_key ORDER BY ${ORDER[table]}) AS n
    FROM fale_results WHERE district = ? AND players = ? AND balance = ?
  ) WHERE n = 1`;

const entryOf = (row: Row, place: number): RankingEntry => ({
  place,
  nicks: JSON.parse(row.nicks) as string[],
  wave: row.wave,
  time: row.time,
  points: row.points,
  at: row.created_at,
});

export function createFaleStore(db: DatabaseSync) {
  db.exec(FALE_SCHEMA);
  const skins = createSkinStore(db);
  // Columns added after the table first shipped.
  const have = new Set((db.prepare('PRAGMA table_info(fale_stats)').all() as { name: string }[]).map(({ name }) => name));
  if (!have.has('feats')) db.exec("ALTER TABLE fale_stats ADD COLUMN feats TEXT NOT NULL DEFAULT '[]'");
  if (!have.has('sieges')) db.exec('ALTER TABLE fale_stats ADD COLUMN sieges INTEGER NOT NULL DEFAULT 0');
  if (!have.has('classes')) db.exec("ALTER TABLE fale_stats ADD COLUMN classes TEXT NOT NULL DEFAULT '[]'");
  const all = <T>(sql: string, ...values: SQLInputValue[]): T[] => db.prepare(sql).all(...values) as T[];
  const one = <T>(sql: string, ...values: SQLInputValue[]): T | undefined => db.prepare(sql).get(...values) as T | undefined;

  /** Where a result would stand among the other teams' best. */
  const standing = (table: RankingTable, result: Pick<TeamResult, 'district' | 'players' | 'wave' | 'time' | 'points'>, key: string): Standing => {
    const values = [result.district, result.players, BALANCE_VERSION, key, result.wave, result.time, result.points] as const;
    const counts = one<{ better: number; worse: number; others: number }>(
      `WITH other AS (${bestOf(table)} AND team_key != ?), this AS (SELECT ? AS wave, ? AS time, ? AS points)
       SELECT
         (SELECT COUNT(*) FROM other, this WHERE ${better(table, 'other', 'this')}) AS better,
         (SELECT COUNT(*) FROM other, this WHERE ${better(table, 'this', 'other')}) AS worse,
         (SELECT COUNT(*) FROM other) AS others`,
      ...values,
    )!;
    const place = counts.better + 1;
    return { place: place <= RANKING_SIZE ? place : null, betterThan: counts.others === 0 ? 100 : Math.round((100 * counts.worse) / counts.others) };
  };

  /** Klasy the account has earned (§17.4), as kept. */
  const earnedOf = (account: number): EarnedClass[] => parseEarned(one<{ classes: string }>('SELECT classes FROM fale_stats WHERE account_id = ?', account)?.classes ?? '[]');
  /** Klasy the account may play: an admin has them all, to try them; nothing is written for her. */
  const classesOf = (account: number): EarnedClass[] =>
    one<{ admin: number }>('SELECT admin FROM accounts WHERE id = ?', account)?.admin ? [...EARNED_CLASSES] : earnedOf(account);

  return {
    classesOf,

    /** Klasy earned in a Wyprawa: kept with those of Fale, one list for the account. */
    grant(account: number, classes: readonly EarnedClass[]): void {
      if (classes.length === 0) return;
      db.prepare('INSERT INTO fale_stats (account_id, classes) VALUES (?, ?) ON CONFLICT (account_id) DO UPDATE SET classes = excluded.classes').run(account, JSON.stringify([...new Set([...earnedOf(account), ...classes])]));
    },

    /** Saves a finished match and its players' statistics, all or nothing; returns where it stands. */
    save(given: TeamResult): Record<RankingTable, Standing> {
      // The match counts its time in steps of 1000/60 ms: whole ms for the INTEGER columns.
      const result = { ...given, time: Math.round(given.time), points: Math.round(given.points) };
      const key = teamKey(result.members.map(({ id }) => id));
      return transaction(db, () => {
        const standings = { wave: standing('wave', result, key), points: standing('points', result, key) };
        db.prepare(
          'INSERT INTO fale_results (district, players, wave, time, points, nicks, team_key, balance, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(result.district, result.players, result.wave, result.time, result.points, JSON.stringify(result.members.map(({ nick }) => nick)), key, BALANCE_VERSION, result.at);
        for (const member of result.members) {
          const old = one<{ best: string; upgrades: string; feats: string }>('SELECT best, upgrades, feats FROM fale_stats WHERE account_id = ?', member.id);
          const feats = [...new Set([...(JSON.parse(old?.feats ?? '[]') as FaleFeat[]), ...member.feats])];
          const classes = [...new Set([...earnedOf(member.id), ...member.classes])];
          const waves = member.waves ?? result.wave;
          const siege = waves >= SIEGE_WAVE ? 1 : 0;
          const best = JSON.parse(old?.best ?? '{}') as Record<string, number>;
          const players = String(result.players);
          best[players] = Math.max(best[players] ?? 0, waves);
          const upgrades = JSON.parse(old?.upgrades ?? '{}') as Record<string, number>;
          for (const [id, level] of Object.entries(member.upgrades)) upgrades[id] = (upgrades[id] ?? 0) + (level ?? 0);
          db.prepare(
            `INSERT INTO fale_stats (account_id, matches, kills, revives, downs, best, upgrades, feats, classes, sieges) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (account_id) DO UPDATE SET matches = matches + 1, kills = kills + excluded.kills, revives = revives + excluded.revives,
               downs = downs + excluded.downs, best = excluded.best, upgrades = excluded.upgrades, feats = excluded.feats, classes = excluded.classes, sieges = sieges + excluded.sieges`,
          ).run(member.id, member.kills, member.revives, member.downs, JSON.stringify(best), JSON.stringify(upgrades), JSON.stringify(feats), JSON.stringify(classes), siege);
          skins.add(member.id, member.bread);
        }
        return standings;
      });
    },

    /** Top 100 of a table, and her own best entry with its place (§14.1). */
    ranking(district: string, players: number, table: RankingTable, me: number | null): RankingView {
      const values = [district, players, BALANCE_VERSION] as const;
      const rows = all<Row>(`${bestOf(table)} ORDER BY ${ORDER[table]} LIMIT ${RANKING_SIZE}`, ...values);
      const top = rows.map((row, index) => entryOf(row, index + 1));
      let mine: RankingEntry | null = null;
      if (me !== null) {
        const own = one<Row>(`${bestOf(table)} AND team_key LIKE ? ORDER BY ${ORDER[table]} LIMIT 1`, ...values, `%,${me},%`);
        if (own) {
          const ahead = one<{ count: number }>(
            `WITH other AS (${bestOf(table)}), own AS (SELECT ? AS wave, ? AS time, ? AS points, ? AS created_at)
             SELECT COUNT(*) AS count FROM other, own
             WHERE ${better(table, 'other', 'own')} OR (${tied(table, 'other', 'own')} AND other.created_at < own.created_at)`,
            ...values, own.wave, own.time, own.points, own.created_at,
          )!;
          mine = entryOf(own, ahead.count + 1);
        }
      }
      return { district, players, table, top, mine };
    },

    stats(account: number): FaleStats {
      const row = one<{ matches: number; kills: number; revives: number; downs: number; best: string; upgrades: string; feats: string; sieges: number }>(
        'SELECT matches, kills, revives, downs, best, upgrades, feats, sieges FROM fale_stats WHERE account_id = ?',
        account,
      );
      if (!row) return { matches: 0, kills: 0, revives: 0, downs: 0, best: {}, favourite: null, feats: [], classes: classesOf(account), sieges: 0 };
      const upgrades = Object.entries(JSON.parse(row.upgrades) as Record<string, number>).filter(([id]) => isUpgradeId(id));
      const favourite = upgrades.sort((a, b) => b[1] - a[1])[0];
      return {
        matches: row.matches,
        kills: row.kills,
        revives: row.revives,
        downs: row.downs,
        best: JSON.parse(row.best) as FaleStats['best'],
        favourite: favourite && isUpgradeId(favourite[0]) ? UPGRADES[favourite[0]].name : null,
        feats: JSON.parse(row.feats) as FaleFeat[],
        classes: classesOf(account),
        sieges: row.sieges,
      };
    },
  };
}

export type FaleStore = ReturnType<typeof createFaleStore>;

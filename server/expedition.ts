/** The Ranking and statistics of the Wyprawa in the database (docs/Wyprawa-multiplayer.md). Only the match server writes them. */
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { EXPEDITION } from '../src/config/expedition.ts';
import type { EarnedClass } from '../src/sim/classes.ts';
import { RUN_SEASON, type RunEntry, type RunFeat, type RunRankingView, type RunStats } from '../src/sim/expedition/records.ts';
import type { RunTable } from '../src/sim/expedition/result.ts';
import { RANKING_SIZE, type Standing } from '../src/sim/ranking.ts';
import { transaction } from './db.ts';
import { createFaleStore, teamKey } from './fale.ts';
import { createSkinStore } from './skins.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS run_results (
  id INTEGER PRIMARY KEY,
  players INTEGER NOT NULL,
  completed INTEGER NOT NULL,
  reached INTEGER NOT NULL,
  won INTEGER NOT NULL,
  time INTEGER NOT NULL,
  beaten INTEGER NOT NULL,
  nicks TEXT NOT NULL,
  team_key TEXT NOT NULL,
  season INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS run_results_table ON run_results (players, season);
CREATE TABLE IF NOT EXISTS run_stats (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  runs INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  kills INTEGER NOT NULL DEFAULT 0,
  revives INTEGER NOT NULL DEFAULT 0,
  downs INTEGER NOT NULL DEFAULT 0,
  farthest INTEGER NOT NULL DEFAULT 0,
  fastest INTEGER,
  feats TEXT NOT NULL DEFAULT '[]'
) STRICT;
`;

export interface RunMember {
  id: number;
  nick: string;
  kills: number;
  revives: number;
  downs: number;
  /** Krainy completed when she left for good, null when she stayed. */
  left: number | null;
  feats: RunFeat[];
  /** Klasy it gives her. */
  classes: EarnedClass[];
  /** Kromki chleba it gives her. */
  bread: number;
  /** When she was not there for all of it: the Krainy completed with her, and whether the victory is hers too. */
  late?: { lands: number; won: boolean };
}

export interface RunTeamResult {
  /** The most players at once; as many as the members when left out. */
  players?: number;
  completed: number;
  /** The time when the last Kraina was completed, in ms. */
  reached: number;
  won: boolean;
  time: number;
  beaten: number;
  members: RunMember[];
  at: number;
}

interface Row {
  nicks: string;
  completed: number;
  reached: number;
  won: number;
  time: number;
  beaten: number;
  created_at: number;
}

/** SQL of each table: which results belong to it, their order, and when `x` is better than `y` or ties with it. */
const TABLES: Record<RunTable, { belongs: string; order: string; better: string; tied: string }> = {
  fastest: {
    belongs: `won = 1 AND completed = ${EXPEDITION.stages}`,
    order: 'time ASC, created_at ASC',
    better: 'x.time < y.time',
    tied: 'x.time = y.time',
  },
  farthest: {
    belongs: 'completed > 0',
    order: 'completed DESC, reached ASC, created_at ASC',
    better: '(x.completed > y.completed OR (x.completed = y.completed AND x.reached < y.reached))',
    tied: 'x.completed = y.completed AND x.reached = y.reached',
  },
};

/** The best result of each team in a table: the Ranking keeps one entry per team. */
const bestOf = (table: RunTable): string => `
  SELECT * FROM (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY team_key ORDER BY ${TABLES[table].order}) AS n
    FROM run_results WHERE players = ? AND season = ? AND ${TABLES[table].belongs}
  ) WHERE n = 1`;

export function createExpeditionStore(db: DatabaseSync) {
  db.exec(SCHEMA);
  const skins = createSkinStore(db);
  const fale = createFaleStore(db);
  const one = <T>(sql: string, ...values: SQLInputValue[]): T | undefined => db.prepare(sql).get(...values) as T | undefined;

  const entryOf = (table: RunTable, row: Row, place: number): RunEntry => ({
    place,
    nicks: JSON.parse(row.nicks) as string[],
    completed: row.completed,
    time: table === 'fastest' ? row.time : row.reached,
    won: row.won === 1,
    beaten: row.beaten,
    at: row.created_at,
  });

  /** Where a result would stand among the other teams' best; null in a table it does not belong to. */
  const standing = (table: RunTable, result: RunTeamResult, key: string): Standing | null => {
    if (table === 'fastest' ? !result.won || result.completed !== EXPEDITION.stages : result.completed === 0) return null;
    const counts = one<{ better: number; worse: number; others: number }>(
      `WITH other AS (${bestOf(table)} AND team_key != ?), this AS (SELECT ? AS completed, ? AS reached, ? AS time)
       SELECT
         (SELECT COUNT(*) FROM other AS x, this AS y WHERE ${TABLES[table].better}) AS better,
         (SELECT COUNT(*) FROM this AS x, other AS y WHERE ${TABLES[table].better}) AS worse,
         (SELECT COUNT(*) FROM other) AS others`,
      result.players ?? result.members.length, RUN_SEASON, key, result.completed, result.reached, result.time,
    )!;
    const place = counts.better + 1;
    return { place: place <= RANKING_SIZE ? place : null, betterThan: counts.others === 0 ? 100 : Math.round((100 * counts.worse) / counts.others) };
  };

  const featsOf = (account: number): RunFeat[] => JSON.parse(one<{ feats: string }>('SELECT feats FROM run_stats WHERE account_id = ?', account)?.feats ?? '[]') as RunFeat[];

  return {
    featsOf,
    classesOf: fale.classesOf,

    /** Saves a finished Wyprawa and its players' statistics, all or nothing; returns where it stands. */
    save(given: RunTeamResult): Record<RunTable, Standing | null> {
      // Counted in steps of 1000/60 ms: whole ms for the INTEGER columns.
      const result = { ...given, time: Math.round(given.time), reached: Math.round(given.reached) };
      const { completed, reached, won, time, beaten, members, at } = result;
      const key = teamKey(members.map(({ id }) => id));
      return transaction(db, () => {
        const standings = { fastest: standing('fastest', result, key), farthest: standing('farthest', result, key) };
        db.prepare(
          'INSERT INTO run_results (players, completed, reached, won, time, beaten, nicks, team_key, season, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(result.players ?? members.length, completed, reached, won ? 1 : 0, time, beaten, JSON.stringify(members.map(({ nick }) => nick)), key, RUN_SEASON, at);
        for (const { id, kills, revives, downs, left, feats, classes, bread, late } of members) {
          const victory = late ? late.won : won && left === null;
          db.prepare(
            `INSERT INTO run_stats (account_id, runs, wins, kills, revives, downs, farthest, fastest, feats) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (account_id) DO UPDATE SET runs = runs + 1, wins = wins + excluded.wins, kills = kills + excluded.kills, revives = revives + excluded.revives,
               downs = downs + excluded.downs, farthest = max(farthest, excluded.farthest),
               fastest = min(coalesce(fastest, excluded.fastest), coalesce(excluded.fastest, fastest)), feats = excluded.feats`,
          ).run(id, victory ? 1 : 0, kills, revives, downs, late?.lands ?? left ?? completed, !late && victory && completed === EXPEDITION.stages ? time : null, JSON.stringify([...new Set([...featsOf(id), ...feats])]));
          fale.grant(id, classes);
          skins.add(id, bread);
        }
        return standings;
      });
    },

    /** Top 100 of a table, and her own best entry with its place. */
    ranking(players: number, table: RunTable, me: number | null): RunRankingView {
      const { order, better, tied } = TABLES[table];
      const rows = db.prepare(`${bestOf(table)} ORDER BY ${order} LIMIT ${RANKING_SIZE}`).all(players, RUN_SEASON) as unknown as Row[];
      const own = me === null ? undefined : one<Row>(`${bestOf(table)} AND team_key LIKE ? ORDER BY ${order} LIMIT 1`, players, RUN_SEASON, `%,${me},%`);
      let mine: RunEntry | null = null;
      if (own) {
        const ahead = one<{ count: number }>(
          `WITH other AS (${bestOf(table)}), own AS (SELECT ? AS completed, ? AS reached, ? AS time, ? AS created_at)
           SELECT COUNT(*) AS count FROM other AS x, own AS y WHERE ${better} OR (${tied} AND x.created_at < y.created_at)`,
          players, RUN_SEASON, own.completed, own.reached, own.time, own.created_at,
        )!;
        mine = entryOf(table, own, ahead.count + 1);
      }
      return { players, table, top: rows.map((row, index) => entryOf(table, row, index + 1)), mine };
    },

    stats(account: number): RunStats {
      const row = one<Omit<RunStats, 'feats'>>('SELECT runs, wins, kills, revives, downs, farthest, fastest FROM run_stats WHERE account_id = ?', account);
      return { ...(row ?? { runs: 0, wins: 0, kills: 0, revives: 0, downs: 0, farthest: 0, fastest: null }), feats: featsOf(account) };
    },
  };
}

export type ExpeditionStore = ReturnType<typeof createExpeditionStore>;

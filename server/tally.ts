/**
 * Anonymous numbers of every Wyprawa, for its balance (docs/Wyprawa-multiplayer.md), kept as those of Fale are
 * (balance.ts): no id, nick or code, the week in place of the time, and a random key.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import * as numbers from '../src/config/expedition.ts';
import type { TallyData, TallyRecord, TallyRun } from '../src/sim/expedition/tally.ts';
import { FALE_NUMBERS, shuffled, weekOf } from './balance.ts';
import * as gameplay from '../src/config/gameplay.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS run_balance (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  week TEXT NOT NULL,
  data TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS run_balance_versions (
  id TEXT PRIMARY KEY,
  since INTEGER NOT NULL
) STRICT;
`;

/** All the numbers of the Wyprawa, and those it shares with Fale. */
export const runNumbersVersion = (): string =>
  createHash('sha256').update(JSON.stringify([numbers, FALE_NUMBERS.map((name) => [name, name === 'WAVE_BOSS' ? null : gameplay[name]])])).digest('hex').slice(0, 8);

export function createTallyStore(db: DatabaseSync) {
  db.exec(SCHEMA);
  return {
    /** The match server runs with these numbers from now on. */
    begin(version: string, at: number): void {
      db.prepare('INSERT INTO run_balance_versions (id, since) VALUES (?, ?) ON CONFLICT (id) DO NOTHING').run(version, at);
    },

    save(version: string, run: TallyRun, at: number): void {
      db.prepare('INSERT INTO run_balance (id, version, week, data) VALUES (?, ?, ?, ?)').run(randomUUID(), version, weekOf(at), JSON.stringify({ ...run, players: shuffled(run.players) }));
    },

    read(): TallyData {
      const rows = db.prepare('SELECT version, week, data FROM run_balance ORDER BY week DESC, id').all() as { version: string; week: string; data: string }[];
      return {
        versions: db.prepare('SELECT id, since FROM run_balance_versions ORDER BY since DESC').all() as TallyData['versions'],
        runs: rows.map(({ version, week, data }): TallyRecord => ({ version, week, ...(JSON.parse(data) as TallyRun) })),
      };
    },
  };
}

export type TallyStore = ReturnType<typeof createTallyStore>;

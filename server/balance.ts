/**
 * Anonymous numbers of every Mecz, for balancing Fale (docs/Fale-multiplayer.md §18). The match server writes them, the
 * API gives them to the admin. Nothing here leads to an account: no id, nick or code; the week in place of the time,
 * and a random key, so the order of the rows does not match the Ranking's.
 */
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import * as gameplay from '../src/config/gameplay.ts';
import type { BalanceData, BalanceMatch, BalanceRecord } from '../src/sim/balance.ts';
import { UPGRADES } from '../src/sim/upgrades.ts';
import type { WaveDefinition } from '../src/sim/waves.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS fale_balance (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  week TEXT NOT NULL,
  data TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS fale_balance_versions (
  id TEXT PRIMARY KEY,
  since INTEGER NOT NULL
) STRICT;
`;

/** Follows from the numbers of the game themselves, so a change of any of them cannot be forgotten. */
export const numbersVersion = (waves: readonly WaveDefinition[]): string =>
  createHash('sha256').update(JSON.stringify([gameplay, UPGRADES, waves])).digest('hex').slice(0, 8);

/** The Monday of a day, as 2026-12-14. */
export function weekOf(at: number): string {
  const day = new Date(at);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

function shuffled<T>(items: readonly T[]): T[] {
  const left = [...items];
  return items.map(() => left.splice(randomInt(left.length), 1)[0]!);
}

export function createBalanceStore(db: DatabaseSync) {
  db.exec(SCHEMA);
  return {
    /** The match server runs with these numbers from now on. */
    begin(version: string, at: number): void {
      db.prepare('INSERT INTO fale_balance_versions (id, since) VALUES (?, ?) ON CONFLICT (id) DO NOTHING').run(version, at);
    },

    save(version: string, match: BalanceMatch, at: number): void {
      db.prepare('INSERT INTO fale_balance (id, version, week, data) VALUES (?, ?, ?, ?)').run(randomUUID(), version, weekOf(at), JSON.stringify({ ...match, players: shuffled(match.players) }));
    },

    read(): BalanceData {
      const rows = db.prepare('SELECT version, week, data FROM fale_balance ORDER BY week DESC, id').all() as { version: string; week: string; data: string }[];
      return {
        versions: db.prepare('SELECT id, since FROM fale_balance_versions ORDER BY since DESC').all() as BalanceData['versions'],
        matches: rows.map(({ version, week, data }): BalanceRecord => ({ version, week, ...(JSON.parse(data) as BalanceMatch) })),
      };
    },
  };
}

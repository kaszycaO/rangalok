/**
 * Anonymous numbers of every Mecz, for balancing Fale (docs/Fale-multiplayer.md §18). The match server writes them, the
 * API gives them to the admin. Nothing here leads to an account: no id, nick or code; the week in place of the time,
 * and a random key, so the order of the rows does not match the Ranking's.
 */
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import * as gameplay from '../src/config/gameplay.ts';
import { EXPEDITION_ONLY } from '../src/sim/classes.ts';
import type { BalanceData, BalanceMatch, BalanceRecord } from '../src/sim/balance.ts';
import { UPGRADES, type UpgradeDefinition } from '../src/sim/upgrades.ts';
import type { WaveDefinition } from '../src/sim/waves.ts';
import { transaction } from './db.ts';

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

/**
 * What of `config/gameplay.ts` a Mecz is played with: all that src/sim/match.ts and its imports take from there, which
 * tests/balance.test.ts checks. The story's numbers stay out, as they change nothing in Fale.
 */
export const FALE_NUMBERS = [
  'TILE', 'HEROINE', 'BREATH', 'STOMP', 'VAMPIRE', 'BOSS', 'LIGHT_VAMPIRE', 'HEDGE_VAMPIRE', 'CLERK_VAMPIRE', 'GUARD_VAMPIRE',
  'DOUBLE_JUMP', 'MATCH', 'WAVE_VAMPIRE_JUMP', 'PLAYER_LIMITS', 'WAVES', 'WAVE_SCALING', 'WAVE_VAMPIRES', 'WAVE_TRAITS',
  'WAVE_REWARDS', 'SHOP', 'MEALS', 'BREAK_PAUSE', 'DISCONNECT', 'LATE', 'UPGRADE_EFFECTS', 'CLASS_STATS', 'CLASS_UNLOCKS', 'WAVE_MOTHER',
  'ELITE', 'BOSS_ATTACKS', 'WAVE_BOSS',
] as const satisfies readonly (keyof typeof gameplay)[];

/** Follows from the numbers of the game themselves, so a change of any of them cannot be forgotten; its words do not count. */
export function numbersVersion(waves: readonly WaveDefinition[], from: Pick<typeof gameplay, (typeof FALE_NUMBERS)[number]> = gameplay): string {
  // A Klasa only of the Wyprawa changes nothing in Fale.
  const ofFale = (stats: object): object => Object.fromEntries(Object.entries(stats).filter(([id]) => !(EXPEDITION_ONLY as readonly string[]).includes(id)));
  const numbers = FALE_NUMBERS.map((name) => [name, name === 'WAVE_BOSS' ? { ...from.WAVE_BOSS, lines: null } : name === 'CLASS_STATS' || name === 'CLASS_UNLOCKS' ? ofFale(from[name]) : from[name]]);
  const upgrades = Object.entries(UPGRADES as Record<string, UpgradeDefinition>).map(([id, { quality, group, levels, requires, repeatable }]) => [id, quality, group, levels.length, requires ?? null, repeatable ?? false]);
  return createHash('sha256').update(JSON.stringify([numbers, upgrades, waves])).digest('hex').slice(0, 8);
}

/**
 * Versions counted the old way, from the story's numbers and the words too, and what the same numbers of Fale are now:
 * the first release (2026-12-14), and the test server's, where only the look of a night level differed.
 */
const RENAMED = { ff135486: '6d72fb10', dac12739: '6d72fb10' } as const;

/** The Monday of a day, as 2026-12-14. */
export function weekOf(at: number): string {
  const day = new Date(at);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function shuffled<T>(items: readonly T[]): T[] {
  const left = [...items];
  return items.map(() => left.splice(randomInt(left.length), 1)[0]!);
}

export function createBalanceStore(db: DatabaseSync) {
  db.exec(SCHEMA);
  transaction(db, () => {
    for (const [old, id] of Object.entries(RENAMED)) {
      db.prepare('UPDATE fale_balance SET version = ? WHERE version = ?').run(id, old);
      db.prepare('INSERT INTO fale_balance_versions (id, since) SELECT ?, since FROM fale_balance_versions WHERE id = ? ON CONFLICT (id) DO UPDATE SET since = min(since, excluded.since)').run(id, old);
      db.prepare('DELETE FROM fale_balance_versions WHERE id = ?').run(old);
    }
  });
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

export type BalanceStore = ReturnType<typeof createBalanceStore>;

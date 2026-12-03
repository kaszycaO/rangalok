import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

const KEPT = 14;

/** One consistent copy a day; the oldest ones go. */
export function backUp(db: DatabaseSync, directory: string, now = new Date()): void {
  mkdirSync(directory, { recursive: true });
  const target = join(directory, `garlic-${now.toISOString().slice(0, 10)}.db`);
  if (!existsSync(target)) db.prepare('VACUUM INTO ?').run(target);
  const copies = readdirSync(directory).filter((name) => /^garlic-\d{4}-\d\d-\d\d\.db$/.test(name)).sort();
  for (const name of copies.slice(0, -KEPT)) rmSync(join(directory, name));
}

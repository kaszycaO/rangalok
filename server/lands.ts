/** For the servers and the tools: every Kraina from the game's files, by id. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Land } from '../src/land/types.ts';
import { validateLand } from '../src/land/validate.ts';

export function readLands(publicDir: string): { lands: Map<string, Land>; errors: string[] } {
  const directory = `${publicDir}lands/`;
  const lands = new Map<string, Land>();
  const errors: string[] = [];
  if (!existsSync(directory)) return { lands, errors: ['brak katalogu lands/'] };
  for (const file of readdirSync(directory).sort()) {
    if (!file.endsWith('.json')) continue;
    try {
      const { land, errors: found } = validateLand(JSON.parse(readFileSync(directory + file, 'utf8')));
      errors.push(...found.map((message) => `${file}: ${message}`));
      if (land && land.id !== file.slice(0, -'.json'.length)) errors.push(`${file}: id Krainy to "${land.id}".`);
      else if (land) lands.set(land.id, land);
    } catch (error) {
      errors.push(`${file}: ${(error as Error).message}`);
    }
  }
  return { lands, errors };
}

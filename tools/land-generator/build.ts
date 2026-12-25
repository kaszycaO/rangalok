/**
 * Writes the Krainy drawn in this folder to public/lands/. A Kraina already there is left alone, as it may have been
 * changed by hand since; `--force <id>` draws it anew.
 *
 *   node tools/land-generator/build.ts [--force id…] [--check] [--ascii id]
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { validateLand } from '../../src/land/validate.ts';
import { PUBLIC_DIR } from '../lib.ts';
import { LANDS } from './all.ts';

const args = process.argv.slice(2);
const forced = args.includes('--force') ? args.slice(args.indexOf('--force') + 1) : [];
const shown = args.includes('--ascii') ? args[args.indexOf('--ascii') + 1] : null;
mkdirSync(`${PUBLIC_DIR}lands/`, { recursive: true });
for (const [id, draw] of Object.entries(LANDS)) {
  if (shown && shown !== id) continue;
  const land = draw().land();
  const { errors } = validateLand(land);
  for (const error of errors) console.error(`${id}: ${error}`);
  if (errors.length > 0) process.exitCode = 1;
  if (shown) {
    const rows = land.terrain.map((row) => [...row]);
    for (const { type, x, y } of land.objects) if (type !== 'decor') rows[y / 16 - 1]![Math.floor(x / 16)] = type[0]!;
    console.log(rows.map((row, index) => `${String(index).padStart(2)} ${row.join('')}`).join('\n'));
    continue;
  }
  const path = `${PUBLIC_DIR}lands/${id}.json`;
  if (args.includes('--check') || errors.length > 0 || (existsSync(path) && !forced.includes(id))) continue;
  writeFileSync(path, `${JSON.stringify(land, null, 1)}\n`);
  console.log(`zapisano ${id}`);
}

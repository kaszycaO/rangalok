/**
 * Writes the Dzielnice drawn in this folder to public/districts/. One already there is left alone, as it may have been
 * changed in the editor since; `--force <id>` draws it anew.
 *
 *   node tools/district-generator/build.ts [--force id…] [--check]
 */
import { existsSync, writeFileSync } from 'node:fs';
import { validateDistrict } from '../../src/district/validate.ts';
import { PUBLIC_DIR } from '../lib.ts';
import { dworzec } from './dworzec.ts';
import { haweli } from './haweli.ts';
import { studnia } from './studnia.ts';

const args = process.argv.slice(2);
const forced = args.includes('--force') ? args.slice(args.indexOf('--force') + 1) : [];
for (const draw of [haweli, studnia, dworzec]) {
  const district = draw().district();
  const { errors } = validateDistrict(district);
  for (const error of errors) console.error(`${district.id}: ${error}`);
  if (errors.length > 0) process.exitCode = 1;
  const path = `${PUBLIC_DIR}districts/${district.id}.json`;
  if (args.includes('--check') || errors.length > 0 || (existsSync(path) && !forced.includes(district.id))) continue;
  writeFileSync(path, `${JSON.stringify(district, null, 1)}\n`);
  console.log(`zapisano ${district.id}: ${district.objects.length} obiektów`);
}

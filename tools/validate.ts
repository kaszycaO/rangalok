import { readLands } from '../server/lands.ts';
import { LAND_IDS } from '../src/land/catalog.ts';
import { classesLeftBehind } from '../src/district/navigation.ts';
import { CLASS_NAMES } from '../src/sim/classes.ts';
import { PUBLIC_DIR, validateAssets, validateDistricts, validateLevels, validateWaveFile } from './lib.ts';

const levels = validateLevels();
const lands = readLands(PUBLIC_DIR);
const listed = new Set<string>(LAND_IDS);
const errors = [
  ...validateAssets().map((message) => `assety: ${message}`),
  ...levels.errors,
  ...validateDistricts().map((message) => `Dzielnica ${message}`),
  ...lands.errors.map((message) => `Kraina ${message}`),
  ...[...lands.lands.keys()].filter((id) => !listed.has(id)).map((id) => `Kraina ${id}: dopisz ją do LAND_IDS w src/land/catalog.ts, bo strona pobiera Krainy z tej listy.`),
  ...LAND_IDS.filter((id) => !lands.lands.has(id)).map((id) => `Kraina ${id}: jest w LAND_IDS, a nie ma jej pliku.`),
  ...validateWaveFile().map((message) => `Fale: ${message}`),
  ...classesLeftBehind().map((id) => `Klasa ${CLASS_NAMES[id]}: skacze niżej albo bliżej niż wampir, więc bez Ulepszeń nie dojdzie wszędzie w Dzielnicy. Zmniejsz jej karę do prędkości albo skoku w CLASS_STATS.`),
];
for (const warning of levels.warnings) console.warn(`uwaga: ${warning}`);
for (const error of errors) console.error(`błąd: ${error}`);
if (errors.length > 0) process.exit(1);
console.log('Plansze, Dzielnice, Krainy, Fale i assety są poprawne.');

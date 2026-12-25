import { readLands } from '../server/lands.ts';
import { classesLeftBehind } from '../src/district/navigation.ts';
import { CLASS_NAMES } from '../src/sim/classes.ts';
import { PUBLIC_DIR, validateAssets, validateDistricts, validateLevels, validateWaveFile } from './lib.ts';

const levels = validateLevels();
const errors = [
  ...validateAssets().map((message) => `assety: ${message}`),
  ...levels.errors,
  ...validateDistricts().map((message) => `Dzielnica ${message}`),
  ...readLands(PUBLIC_DIR).errors.map((message) => `Kraina ${message}`),
  ...validateWaveFile().map((message) => `Fale: ${message}`),
  ...classesLeftBehind().map((id) => `Klasa ${CLASS_NAMES[id]}: skacze niżej albo bliżej niż wampir, więc bez Ulepszeń nie dojdzie wszędzie w Dzielnicy. Zmniejsz jej karę do prędkości albo skoku w CLASS_STATS.`),
];
for (const warning of levels.warnings) console.warn(`uwaga: ${warning}`);
for (const error of errors) console.error(`błąd: ${error}`);
if (errors.length > 0) process.exit(1);
console.log('Plansze, Dzielnice, Krainy, Fale i assety są poprawne.');

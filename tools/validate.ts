import { validateAssets, validateDistricts, validateLevels, validateWaveFile } from './lib.ts';

const levels = validateLevels();
const errors = [...validateAssets().map((message) => `assety: ${message}`), ...levels.errors, ...validateDistricts().map((message) => `Dzielnica ${message}`), ...validateWaveFile().map((message) => `Fale: ${message}`)];
for (const warning of levels.warnings) console.warn(`uwaga: ${warning}`);
for (const error of errors) console.error(`błąd: ${error}`);
if (errors.length > 0) process.exit(1);
console.log('Plansze, Dzielnice, Fale i assety są poprawne.');

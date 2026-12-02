import { validateAssets, validateLevels } from './lib.ts';

const levels = validateLevels();
const errors = [...validateAssets().map((message) => `assety: ${message}`), ...levels.errors];
for (const warning of levels.warnings) console.warn(`uwaga: ${warning}`);
for (const error of errors) console.error(`błąd: ${error}`);
if (errors.length > 0) process.exit(1);
console.log('Plansze i assety są poprawne.');

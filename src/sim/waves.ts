import { WAVES, WAVE_SCALING } from '../config/gameplay.ts';
import { ENTRY_ENEMIES, type EntryEnemy } from '../district/types.ts';

/** Fale §6. `trytytka` is the Zamaskowana Wampirzyca with more attacks, from Fala 20. */
export const WAVE_BOSSES = ['trytytkaMasked', 'trytytka', 'izabela', 'vladimir', 'granny', 'commander', 'collector'] as const;
export type WaveBoss = (typeof WAVE_BOSSES)[number];
/** Those a Fala bossa draws from: all before any comes again. */
export const DRAWN_BOSSES = ['trytytkaMasked', 'izabela', 'vladimir', 'granny', 'commander', 'collector'] as const satisfies readonly WaveBoss[];

export const isBossWave = (wave: number): boolean => wave % 10 === 0;

/** One Fala as `public/waves/waves.json` describes it, for one player. Times in seconds. */
export interface WaveDefinition {
  wave: number;
  count: number;
  maxAlive: number;
  spawnEvery: [number, number];
  types: Partial<Record<EntryEnemy, number>>;
  guaranteed?: Partial<Record<EntryEnemy, number>>;
  /** Wampirze Mamy; their Wampirki do not count. */
  mothers: number;
  /** Every 10th Fala; then `count` is the escort. `any`: drawn, see DRAWN_BOSSES. */
  boss: WaveBoss | 'any' | null;
}

export interface WaveFile {
  formatVersion: 1;
  waves: WaveDefinition[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const isEnemy = (value: string): value is EntryEnemy => (ENTRY_ENEMIES as readonly string[]).includes(value);

function checkWeights(value: unknown, path: string, errors: string[]): number {
  if (!isRecord(value)) {
    errors.push(`${path}: oczekiwano obiektu typ → liczba`);
    return 0;
  }
  let total = 0;
  for (const [type, weight] of Object.entries(value)) {
    if (!isEnemy(type)) errors.push(`${path}.${type}: nieznany typ wampira`);
    if (!isCount(weight)) errors.push(`${path}.${type}: oczekiwano liczby całkowitej ≥ 0`);
    else total += weight;
  }
  return total;
}

/** Errors in the order they appear; an empty list means the file is good. */
export function validateWaves(input: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(input) || input['formatVersion'] !== 1 || !Array.isArray(input['waves'])) return ['Oczekiwano { "formatVersion": 1, "waves": [...] }'];
  input['waves'].forEach((wave: unknown, index) => {
    const path = `waves[${index}]`;
    if (isRecord(wave) && wave['wave'] !== index + 1) errors.push(`${path}.wave: Fale idą po kolei od 1, tu powinna być ${index + 1}`);
    checkWave(wave, path, index + 1, errors);
  });
  return errors;
}

/** Fale of a Dzielnica (§5.5): any numbers, each once, checked like those of waves.json. */
export function validateWaveOverrides(input: unknown, path: string): string[] {
  if (!Array.isArray(input)) return [`${path}: oczekiwano listy Fal`];
  const errors: string[] = [];
  const seen = new Set<unknown>();
  input.forEach((wave: unknown, index) => {
    const at = `${path}[${index}]`;
    const number = isRecord(wave) ? wave['wave'] : undefined;
    if (!Number.isInteger(number) || (number as number) < 1) {
      errors.push(`${at}.wave: oczekiwano numeru Fali ≥ 1`);
      return;
    }
    if (seen.has(number)) errors.push(`${at}.wave: Fala ${number as number} jest tu drugi raz`);
    seen.add(number);
    checkWave(wave, at, number as number, errors);
  });
  return errors;
}

/** waves.json with the Fale of a Dzielnica in place of those with the same number. */
export function mergeWaves(base: readonly WaveDefinition[], overrides: readonly WaveDefinition[] = []): WaveDefinition[] {
  const merged = new Map(base.map((wave) => [wave.wave, wave]));
  for (const wave of overrides) merged.set(wave.wave, wave);
  return [...merged.values()].sort((a, b) => a.wave - b.wave);
}

function checkWave(wave: unknown, path: string, number: number, errors: string[]): void {
  if (!isRecord(wave)) {
    errors.push(`${path}: oczekiwano obiektu`);
    return;
  }
  if (!isCount(wave['count']) || wave['count'] === 0) errors.push(`${path}.count: oczekiwano liczby całkowitej > 0`);
  if (!isCount(wave['maxAlive']) || wave['maxAlive'] === 0) errors.push(`${path}.maxAlive: oczekiwano liczby całkowitej > 0`);
  const every = wave['spawnEvery'];
  if (!Array.isArray(every) || every.length !== 2 || !every.every((time) => typeof time === 'number' && time > 0) || every[0] > every[1]) {
    errors.push(`${path}.spawnEvery: oczekiwano [od, do] w sekundach`);
  }
  if (checkWeights(wave['types'], `${path}.types`, errors) === 0) errors.push(`${path}.types: suma wag musi być większa od 0`);
  if (wave['guaranteed'] !== undefined) {
    const guaranteed = checkWeights(wave['guaranteed'], `${path}.guaranteed`, errors);
    if (isCount(wave['count']) && guaranteed > wave['count']) errors.push(`${path}.guaranteed: więcej niż count`);
  }
  if (!isCount(wave['mothers'])) errors.push(`${path}.mothers: oczekiwano liczby całkowitej ≥ 0`);
  const boss = wave['boss'];
  const bossWave = isBossWave(number);
  if (bossWave && boss !== 'any' && !(WAVE_BOSSES as readonly unknown[]).includes(boss)) errors.push(`${path}.boss: Fala bossa potrzebuje jednego z: any, ${WAVE_BOSSES.join(', ')}`);
  if (!bossWave && boss !== null) errors.push(`${path}.boss: boss tylko w co 10. Fali, tu null`);
}

export function parseWaves(input: unknown): WaveDefinition[] {
  const errors = validateWaves(input);
  if (errors.length > 0) throw new Error(errors.join('\n'));
  return (input as WaveFile).waves;
}

/** Harder types gain this much weight every Fala after the last written one, taken from the Wampirki. (§5.7) */
const SHIFT = 2;
const HARDER: EntryEnemy[] = ['guardVampire', 'specialVampire', 'vampire'];

/** Fala `n`: as written, or grown from the last written ones (§5.7). */
export function waveAt(definitions: readonly WaveDefinition[], n: number): WaveDefinition {
  const written = definitions.find((wave) => wave.wave === n);
  if (written) return written;
  const boss = isBossWave(n);
  const earlier = definitions.filter((wave) => wave.wave < n);
  const base = [...earlier].reverse().find((wave) => (wave.boss !== null) === boss) ?? earlier.at(-1) ?? definitions[0]!;
  const past = n - base.wave;
  const types = { ...base.types };
  const moved = Math.min(types.vampling ?? 0, SHIFT * past);
  if (moved > 0) {
    types.vampling = (types.vampling ?? 0) - moved;
    HARDER.forEach((type, index) => {
      types[type] = (types[type] ?? 0) + Math.floor(moved / HARDER.length) + (index < moved % HARDER.length ? 1 : 0);
    });
  }
  return {
    ...base,
    wave: n,
    count: Math.ceil(base.count * WAVES.growth ** past),
    types,
    boss: boss ? 'any' : null,
  };
}

/** A Fala for this many players: more vampires, more of them at once, a tougher boss. (§5.6, §5.7) */
export interface WaveSize {
  count: number;
  maxAlive: number;
  bossHits: number;
  /** How many times faster the vampires are. */
  speed: number;
}

export function waveSize(wave: WaveDefinition, players: number): WaveSize {
  const scaling = WAVE_SCALING[Math.max(1, Math.min(6, players))]!;
  const cycle = Math.max(0, Math.floor((wave.wave - 20) / 10));
  return {
    count: Math.ceil(wave.count * scaling.count),
    maxAlive: wave.maxAlive + scaling.extraAlive,
    bossHits: scaling.bossHits * (1 + 0.1 * cycle),
    speed: 1 + Math.min(WAVES.maxSpeedUp, WAVES.speedUp * Math.max(0, wave.wave - 20)),
  };
}

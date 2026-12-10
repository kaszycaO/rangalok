import { WAVES, WAVE_SCALING } from '../config/gameplay.ts';
import { ENTRY_ENEMIES, type EntryEnemy } from '../district/types.ts';

/** Fale §6: the bosses in turn, from Fala 10 on. */
export const WAVE_BOSSES = ['trytytkaMasked', 'trytytka', 'izabela', 'vladimir'] as const;
export type WaveBoss = (typeof WAVE_BOSSES)[number];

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
  /** Every 10th Fala; then `count` is the escort. */
  boss: WaveBoss | null;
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
    if (!isRecord(wave)) {
      errors.push(`${path}: oczekiwano obiektu`);
      return;
    }
    if (wave['wave'] !== index + 1) errors.push(`${path}.wave: Fale idą po kolei od 1, tu powinna być ${index + 1}`);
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
    const bossWave = (index + 1) % 10 === 0;
    if (bossWave && !(WAVE_BOSSES as readonly unknown[]).includes(boss)) errors.push(`${path}.boss: Fala bossa potrzebuje jednego z: ${WAVE_BOSSES.join(', ')}`);
    if (!bossWave && boss !== null) errors.push(`${path}.boss: boss tylko w co 10. Fali, tu null`);
  });
  return errors;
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
  const written = definitions[n - 1];
  if (written) return written;
  const boss = n % 10 === 0;
  const base = [...definitions].reverse().find((wave) => (wave.boss !== null) === boss) ?? definitions[definitions.length - 1]!;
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
    boss: boss ? WAVE_BOSSES[(n / 10 - 1) % WAVE_BOSSES.length]! : null,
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
  const scaling = WAVE_SCALING[Math.max(1, Math.min(4, players))]!;
  const cycle = Math.max(0, Math.floor((wave.wave - 20) / 10));
  return {
    count: Math.ceil(wave.count * scaling.count),
    maxAlive: wave.maxAlive + scaling.extraAlive,
    bossHits: scaling.bossHits * (1 + 0.1 * cycle),
    speed: 1 + Math.min(WAVES.maxSpeedUp, WAVES.speedUp * Math.max(0, wave.wave - 20)),
  };
}

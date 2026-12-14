import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REQUIRED_ANIMATIONS } from '../src/config/animations.ts';
import type { AssetManifest } from '../src/core/assets.ts';
import { SOUND_KEYS } from '../src/config/sounds.ts';
import { TERRAIN_FRAMES } from '../src/level/terrain.ts';
import { TILE } from '../src/config/gameplay.ts';
import { coloredSprite, decorKey, decorSprite, npcSprite, OBJECTS, portraitSprite } from '../src/level/objects.ts';
import { chapterLevelIds, upcomingProblems, type ChapterList, type Level } from '../src/level/types.ts';
import { HEROINE_ID, isChoice, isStage, type Story } from '../src/story/types.ts';
import { validateLevelStory, validateStory } from '../src/story/validate.ts';
import { validateLevel } from '../src/level/validate.ts';
import { validateDistrict } from '../src/district/validate.ts';
import { validateWaves } from '../src/sim/waves.ts';
import { mergeStories, STORY_FILES } from '../src/story/merge.ts';

export const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));

export const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

/** Every chapter's file, merged; `errors` names ids used in more than one. */
export function readStoryChecked(publicDir = PUBLIC_DIR): { story: Story; errors: string[] } {
  const parts = STORY_FILES.filter((file) => existsSync(`${publicDir}story/${file}.json`)).map((file) => readJson(`${publicDir}story/${file}.json`) as Story);
  return mergeStories(parts);
}

export const readStory = (publicDir = PUBLIC_DIR): Story => readStoryChecked(publicDir).story;

/** Checks every level file and the chapter list. */
export function validateLevels(publicDir = PUBLIC_DIR): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const directory = `${publicDir}levels/`;
  const ids = new Set<string>();
  const levels: Level[] = [];
  for (const file of readdirSync(directory)) {
    if (!file.endsWith('.json') || file === 'chapters.json') continue;
    const id = file.slice(0, -'.json'.length);
    ids.add(id);
    let input: unknown;
    try {
      input = readJson(directory + file);
    } catch (error) {
      errors.push(`${file}: ${(error as Error).message}`);
      continue;
    }
    const result = validateLevel(input);
    errors.push(...result.errors.map((message) => `${file}: ${message}`));
    warnings.push(...result.warnings.map((message) => `${file}: ${message}`));
    if (result.level) levels.push(result.level);
    if (result.level && result.level.id !== id) errors.push(`${file}: id planszy to "${result.level.id}".`);
  }
  const { story, errors: overlaps } = readStoryChecked(publicDir);
  errors.push(...overlaps.map((message) => `fabuła: ${message}`));
  const checked = validateStory(story);
  errors.push(...checked.errors.map((message) => `fabuła: ${message}`));
  warnings.push(...checked.warnings.map((message) => `fabuła: ${message}`));
  for (const level of levels) errors.push(...validateLevelStory(level, story).map((message) => `${level.id}: ${message}`));
  const { chapters, other = [] } = readJson(`${directory}chapters.json`) as ChapterList;
  for (const chapter of chapters) {
    for (const id of chapterLevelIds(chapter)) {
      if (!ids.has(id)) errors.push(`chapters.json: rozdział ${chapter.id} wskazuje brakującą planszę "${id}".`);
    }
    errors.push(...upcomingProblems(chapter).map((message) => `chapters.json: ${message}`));
  }
  for (const id of other) if (!ids.has(id)) errors.push(`chapters.json: brak planszy "${id}".`);
  return { errors, warnings };
}

/** Checks every Dzielnica of Fale, in public/districts/. */
export function validateDistricts(publicDir = PUBLIC_DIR): string[] {
  const directory = `${publicDir}districts/`;
  if (!existsSync(directory)) return [];
  const errors: string[] = [];
  for (const file of readdirSync(directory)) {
    if (!file.endsWith('.json')) continue;
    let input: unknown;
    try {
      input = readJson(directory + file);
    } catch (error) {
      errors.push(`${file}: ${(error as Error).message}`);
      continue;
    }
    const result = validateDistrict(input);
    errors.push(...result.errors.map((message) => `${file}: ${message}`));
    if (result.district && result.district.id !== file.slice(0, -'.json'.length)) errors.push(`${file}: id Dzielnicy to "${result.district.id}".`);
  }
  return errors;
}

/** Checks public/waves/waves.json, the Fale every Dzielnica plays. */
export function validateWaveFile(publicDir = PUBLIC_DIR): string[] {
  const path = `${publicDir}waves/waves.json`;
  if (!existsSync(path)) return ['brak pliku waves/waves.json'];
  try {
    return validateWaves(readJson(path));
  } catch (error) {
    return [(error as Error).message];
  }
}

/** Checks that every asset exists, fits its frames and covers every object. */
export function validateAssets(publicDir = PUBLIC_DIR): string[] {
  const errors: string[] = [];
  const directory = `${publicDir}assets/`;
  const { textures = {}, blocks = {}, spritesheets, backgrounds, sounds, music } = readJson(`${directory}manifest.json`) as AssetManifest;
  const checkFile = (key: string, file: string | undefined): void => {
    if (!file || !existsSync(directory + file)) errors.push(`${key}: brak pliku ${file ?? '(brak wpisu)'}.`);
  };
  for (const key of SOUND_KEYS) checkFile(`Dźwięk ${key}`, sounds?.[key]?.file);
  for (const key of Object.keys(sounds ?? {})) {
    if (!(SOUND_KEYS as readonly string[]).includes(key)) errors.push(`Dźwięk ${key}: gra go nie używa.`);
  }
  for (const key of new Set(['main', ...Object.keys(music ?? {})])) checkFile(`Muzyka ${key}`, music?.[key]?.file);
  for (const key of new Set(['main', 'hiddenRoom', ...Object.keys(backgrounds ?? {})])) {
    const spec = backgrounds?.[key];
    if (!spec) errors.push(`Tło ${key}: brak wpisu.`);
    for (const { file, parallax, anchor } of spec?.layers ?? []) {
      checkFile(`Tło ${key}`, file);
      if (!(parallax >= 0 && parallax <= 1)) errors.push(`Tło ${key}: parallax musi być z zakresu 0–1.`);
      if (anchor !== 'top' && anchor !== 'bottom') errors.push(`Tło ${key}: anchor to "top" albo "bottom".`);
    }
  }

  for (const [key, sheet] of Object.entries(spritesheets)) {
    const path = directory + sheet.file;
    if (!existsSync(path)) {
      errors.push(`${key}: brak pliku ${sheet.file}.`);
      continue;
    }
    const png = readFileSync(path);
    if (png.length < 24 || png.toString('latin1', 1, 4) !== 'PNG') {
      errors.push(`${key}: ${sheet.file} nie jest plikiem PNG.`);
      continue;
    }
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    const { frameWidth, frameHeight, animations = {} } = sheet;
    if (!(frameWidth > 0 && frameHeight > 0) || width % frameWidth !== 0 || height % frameHeight !== 0) {
      errors.push(`${key}: obraz ${width}×${height} nie dzieli się na klatki ${frameWidth}×${frameHeight}.`);
      continue;
    }
    if (sheet.mask) {
      const mask = existsSync(directory + sheet.mask) ? readFileSync(directory + sheet.mask) : null;
      if (!mask || mask.length < 24) errors.push(`${key}: brak maski ${sheet.mask}.`);
      else if (mask.readUInt32BE(16) !== width || mask.readUInt32BE(20) !== height) errors.push(`${key}: maska musi mieć ${width}×${height}.`);
    }
    const count = (width / frameWidth) * (height / frameHeight);
    if ((key === 'terrain' || key.startsWith('terrain-') || key.startsWith('texture-')) && count < TERRAIN_FRAMES) errors.push(`terrain: potrzeba ${TERRAIN_FRAMES} klatek.`);
    for (const [name, { frames, frameRate }] of Object.entries(animations)) {
      if (frames.length === 0 || frames.some((frame) => !Number.isInteger(frame) || frame < 0 || frame >= count)) {
        errors.push(`${key}.${name}: klatki muszą być z zakresu 0–${count - 1}.`);
      }
      if (!(frameRate > 0)) errors.push(`${key}.${name}: frameRate musi być dodatni.`);
    }
  }
  // Costumes of a theme, e.g. vampire-rangmahal, need the same animations.
  const themes = Object.keys(backgrounds ?? {});
  const costumes = Object.entries(REQUIRED_ANIMATIONS).flatMap(([key, names]) =>
    themes.map((theme) => `${key}-${theme}`).filter((own) => spritesheets[own]).map((own) => [own, names] as const),
  );
  for (const [key, names] of [...Object.entries(REQUIRED_ANIMATIONS), ...costumes]) {
    for (const name of names) {
      if (!spritesheets[key]?.animations?.[name]) errors.push(`${key}: brak animacji "${name}".`);
    }
  }
  for (const [type, { sprite }] of Object.entries(OBJECTS)) {
    if (sprite !== null && type !== 'npc' && type !== 'decor' && !spritesheets[sprite]) errors.push(`Obiekt ${type} wymaga assetu "${sprite}".`);
  }
  for (const [id, { sheet }] of Object.entries(textures)) {
    if (!spritesheets[sheet]) errors.push(`Tekstura ${id} wymaga assetu "${sheet}".`);
  }
  for (const [id, { sheet, width, height }] of Object.entries(blocks)) {
    const spec = spritesheets[sheet];
    if (!spec) errors.push(`Klocek ${id} wymaga assetu "${sheet}".`);
    else if (spec.frameWidth !== width * TILE || spec.frameHeight !== height * TILE) errors.push(`Klocek ${id}: klatka musi mieć ${width * TILE}×${height * TILE}.`);
  }
  const usedNpcs = new Set<string>();
  const usedDecors = new Set<string>();
  for (const file of readdirSync(`${publicDir}levels/`)) {
    const { theme, textures: used = [], own, main, hiddenRooms = [] } = readJson(`${publicDir}levels/${file}`) as Partial<Level>;
    for (const area of main ? [main, ...hiddenRooms] : []) {
      for (const object of area.objects) {
        if (object.type === 'npc') usedNpcs.add(object.characterId);
        if (object.type === 'decor') usedDecors.add(object.decorId);
        if (object.type === 'block' && !blocks[object.blockId]) errors.push(`${file}: nie ma klocka "${object.blockId}".`);
      }
    }
    if (own !== undefined) errors.push(`${file}: własne tekstury i klocki trafiają do gry przez npm run level:import.`);
    for (const id of used) if (!textures[id]) errors.push(`${file}: nie ma tekstury "${id}".`);
    if (theme !== undefined && !backgrounds[theme]) errors.push(`${file}: motyw "${theme}" wymaga tła.`);
  }
  for (const id of usedNpcs) if (!spritesheets[npcSprite(id)]) errors.push(`Postać ${id} wymaga assetu "${npcSprite(id)}".`);
  // A decor may also show any other sheet of the game, see decorKey.
  for (const id of usedDecors) if (!spritesheets[decorKey(id, (key) => Boolean(spritesheets[key]))]) errors.push(`Ozdoba ${id} wymaga assetu "${decorSprite(id)}".`);
  const speakers = new Set([HEROINE_ID]);
  for (const { outfit, steps } of Object.values(readStory(publicDir).scenes)) {
    if (outfit !== undefined) speakers.add(`${HEROINE_ID}-${outfit}`);
    for (const step of steps.flatMap((one) => (isChoice(one) ? [...one.options.flatMap(({ reply }) => reply)] : isStage(one) ? [] : [one]))) {
      if ('speaker' in step) speakers.add(step.speaker);
    }
  }
  for (const [id, { regains }] of Object.entries(readStory(publicDir).characters)) {
    if (regains === undefined) continue;
    for (const sprite of [coloredSprite(npcSprite(id)), coloredSprite(portraitSprite(id))]) {
      if (!spritesheets[sprite]) errors.push(`Postać ${id} wymaga assetu "${sprite}".`);
    }
  }
  for (const id of speakers) {
    if (!spritesheets[portraitSprite(id)]) errors.push(`Postać ${id} wymaga assetu "${portraitSprite(id)}".`);
  }
  return errors;
}

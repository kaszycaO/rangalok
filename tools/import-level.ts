import { existsSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { prologuesOf, type ChapterList } from '../src/level/types.ts';
import { validateLevel } from '../src/level/validate.ts';
import { validateLevelStory } from '../src/story/validate.ts';
import { PUBLIC_DIR, readJson, readStory } from './lib.ts';
import { importOwnAssets, ownAssetProblems } from './own-assets.ts';
import type { AssetManifest } from '../src/core/assets.ts';

const USAGE = 'Użycie: npm run level:import -- plik.json [--replace] [--chapter id-rozdziału]';

function fail(...messages: string[]): never {
  for (const message of messages) console.error(`błąd: ${message}`);
  process.exit(1);
}

function readArguments() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { replace: { type: 'boolean', default: false }, chapter: { type: 'string' } },
    });
    if (positionals.length !== 1) fail(USAGE);
    return { file: positionals[0]!, ...values };
  } catch {
    fail(USAGE);
  }
}

const { file, replace, chapter: chapterId } = readArguments();
// GARLIC_PUBLIC_DIR lets tests import into a temporary directory.
const levelsDir = `${process.env['GARLIC_PUBLIC_DIR'] ?? PUBLIC_DIR}levels/`;

let input: unknown;
try {
  input = readJson(file);
} catch (error) {
  fail(`Nie mogę odczytać ${file}: ${(error as Error).message}`);
}

const { level, errors, warnings } = validateLevel(input);
for (const warning of warnings) console.warn(`uwaga: ${warning}`);
if (!level) fail(...errors);
const storyErrors = validateLevelStory(level, readStory());
if (storyErrors.length > 0) fail(...storyErrors);
if (level.id === 'chapters') fail('Id "chapters" jest zarezerwowane.');

const target = `${levelsDir}${level.id}.json`;
const exists = existsSync(target);
if (exists && !replace) fail(`Plansza "${level.id}" już istnieje. Dodaj --replace, żeby ją podmienić.`);

const list = readJson(`${levelsDir}chapters.json`) as ChapterList;
const owner = list.chapters.find(({ levels }) => levels.includes(level.id));
// Prologues, epilogues and levels outside chapters stay where they are.
const known = list.chapters.some((one) => prologuesOf(one).includes(level.id) || one.epilogue === level.id) || (list.other ?? []).includes(level.id);
const chapter = chapterId === undefined ? (owner ?? list.chapters[0]) : list.chapters.find(({ id }) => id === chapterId);
if (!chapter) fail(`Nie ma rozdziału "${chapterId ?? ''}".`);
if (owner && owner !== chapter) fail(`Plansza "${level.id}" należy już do rozdziału "${owner.id}".`);

const assetsDir = `${process.env['GARLIC_PUBLIC_DIR'] ?? PUBLIC_DIR}assets/`;
const ownProblems = level.own ? ownAssetProblems(level, readJson(`${assetsDir}manifest.json`) as AssetManifest) : [];
if (ownProblems.length > 0) fail(...ownProblems);
// Own Tekstury and Klocki become files of the game; the level keeps only their ids.
const { level: plain, written } = importOwnAssets(level, assetsDir);
for (const file of written) console.log(`Zapisano ${file}.`);

const write = (path: string, value: unknown): void => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
write(target, plain);
if (!owner && !known) {
  chapter.levels.push(level.id);
  write(`${levelsDir}chapters.json`, list);
}
console.log(`${exists ? 'Podmieniono' : 'Dodano'} planszę "${level.id}"${known ? '' : ` w rozdziale "${chapter.id}"`}.`);

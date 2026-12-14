import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { AssetManifest } from '../src/core/assets.ts';
import { blockSheetName, OWN_GROUP, textureSheetName } from '../src/level/own.ts';
import type { Level } from '../src/level/types.ts';

const TILE = 16;
const PNG = 'data:image/png;base64,';

/**
 * Sets `"key": value` in a top-level section of the manifest, keeping its layout of one entry per line: the line is
 * replaced when the key is there, else added at the end of the section. A missing section is added at the end.
 */
export function setManifestEntry(text: string, section: string, key: string, value: Record<string, unknown>): string {
  const fields = Object.entries(value as Record<string, unknown>).map(([name, one]) => `${JSON.stringify(name)}: ${JSON.stringify(one)}`);
  const line = `    ${JSON.stringify(key)}: { ${fields.join(', ')} }`;
  let lines = text.replace(/\n$/, '').split('\n');
  let start = lines.indexOf(`  ${JSON.stringify(section)}: {`);
  if (start < 0) {
    // Before the closing brace of the file, after the last section.
    const last = lines.length - 1;
    lines[last - 1] = `${lines[last - 1]},`;
    lines.splice(last, 0, `  ${JSON.stringify(section)}: {`, '  }');
    start = last;
  }
  const end = lines.findIndex((one, index) => index > start && /^ {2}\}/.test(one));
  const existing = lines.findIndex((one, index) => index > start && index < end && one.startsWith(`    ${JSON.stringify(key)}:`));
  if (existing >= 0) {
    lines[existing] = line + (lines[existing]!.trimEnd().endsWith(',') ? ',' : '');
  } else {
    if (end - 1 > start) lines[end - 1] = `${lines[end - 1]},`;
    lines = [...lines.slice(0, end), line, ...lines.slice(end)];
  }
  const result = `${lines.join('\n')}\n`;
  // The layout is assumed, not parsed: anything unexpected must not leave a broken file.
  JSON.parse(result);
  return result;
}

/** Problems that keep the level's own assets out of the game, e.g. an id taken by a built-in texture. */
export function ownAssetProblems(level: Level, manifest: AssetManifest): string[] {
  const errors: string[] = [];
  for (const id of Object.keys(level.own?.textures ?? {})) {
    const known = manifest.textures[id];
    if (known && known.own !== true) errors.push(`Tekstura "${id}" jest wbudowana w grę; nadaj własnej inne id.`);
  }
  for (const id of Object.keys(level.own?.blocks ?? {})) {
    const sheet = manifest.spritesheets[blockSheetName(id)];
    if (sheet && !manifest.blocks?.[id]) errors.push(`Grafika "${blockSheetName(id)}" już jest w grze; nadaj Klockowi inne id.`);
  }
  return errors;
}

/**
 * Writes the level's own Tekstury and Klocki as files of the game, with their entries in the manifest, and returns
 * the level without them. Each one replaces its earlier import: the server keeps the copy that is edited.
 */
export function importOwnAssets(level: Level, assetsDir: string): { level: Level; written: string[] } {
  const { own, ...rest } = level;
  if (!own) return { level, written: [] };
  const manifestPath = `${assetsDir}manifest.json`;
  let text = readFileSync(manifestPath, 'utf8');
  const written: string[] = [];
  if (!existsSync(`${assetsDir}sprites`)) mkdirSync(`${assetsDir}sprites`, { recursive: true });
  const save = (sheet: string, image: string): string => {
    const file = `sprites/${sheet}.png`;
    writeFileSync(`${assetsDir}${file}`, Buffer.from(image.slice(PNG.length), 'base64'));
    written.push(file);
    return file;
  };
  for (const [id, { label, group, inset, image }] of Object.entries(own.textures ?? {})) {
    const sheet = textureSheetName(id);
    text = setManifestEntry(text, 'spritesheets', sheet, { file: save(sheet, image), frameWidth: TILE, frameHeight: TILE });
    text = setManifestEntry(text, 'textures', id, { sheet, label, group: group ?? OWN_GROUP, ...(inset ? { inset: true } : {}), own: true });
  }
  for (const [id, { label, width, height, image }] of Object.entries(own.blocks ?? {})) {
    const sheet = blockSheetName(id);
    text = setManifestEntry(text, 'spritesheets', sheet, { file: save(sheet, image), frameWidth: width * TILE, frameHeight: height * TILE });
    text = setManifestEntry(text, 'blocks', id, { sheet, label, width, height });
  }
  writeFileSync(manifestPath, text);
  return { level: rest, written };
}

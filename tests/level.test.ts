import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clearX, holes, overHole, overlapsTerrain, standsOnTerrain } from '../src/level/terrain';
import type { Area, Level, LevelObject } from '../src/level/types';
import { checkpointHints, validateLevel } from '../src/level/validate';
import { validateAssets, validateDistricts, validateLevels, validateWaveFile } from '../tools/lib';
import { setManifestEntry } from '../tools/own-assets';
import { pngDataUrl } from './helpers/png';

const terrain = (columns = 40): string[] =>
  Array.from({ length: 14 }, (_, row) => (row >= 12 ? '#' : '.').repeat(columns));
const FLOOR = 12 * 16;

function makeLevel(): Level {
  const checkpoint = (id: string, x: number): LevelObject => ({ id, type: 'checkpoint', x, y: FLOOR });
  return {
    formatVersion: 1,
    id: 'test-1',
    name: 'Test',
    main: {
      id: 'main',
      name: 'Main',
      terrain: terrain(),
      objects: [
        { id: 'start', type: 'start', x: 24, y: FLOOR },
        { id: 'finish', type: 'finish', x: 616, y: FLOOR },
        checkpoint('c1', 192),
        checkpoint('c2', 384),
        checkpoint('c3', 568),
        { id: 'p1', type: 'portal', x: 96, y: FLOOR, targetPortalId: 'p2' },
        { id: 'v1', type: 'vampire', x: 300, y: FLOOR, landingPoints: [{ x: 340, y: FLOOR }] },
        { id: 'b1', type: 'brush', x: 101, y: 77 },
      ],
    },
    hiddenRooms: [
      { id: 'room', name: 'Room', terrain: terrain(20), objects: [{ id: 'p2', type: 'portal', x: 96, y: FLOOR, targetPortalId: 'p1' }] },
    ],
  };
}

/** Applies a change to a valid level and returns the joined errors. */
function errorsAfter(change: (level: any) => void): string {
  const level = structuredClone(makeLevel());
  change(level);
  const result = validateLevel(level);
  expect(result.level === null).toBe(result.errors.length > 0);
  return result.errors.join('\n');
}
const find = (area: Area, id: string): any => area.objects.find((object) => object.id === id);

describe('validateLevel', () => {
  it('accepts a correct level without warnings', () => {
    expect(validateLevel(makeLevel())).toMatchObject({ errors: [], warnings: [] });
  });

  it.each([null, 42, 'x', [], {}])('rejects %j without throwing', (input) => {
    expect(validateLevel(input).level).toBeNull();
  });

  it('never throws on damaged parts', () => {
    const walk = (node: any, visit: (parent: any, key: string) => void): void => {
      for (const key of Object.keys(node)) {
        visit(node, key);
        if (typeof node[key] === 'object' && node[key] !== null) walk(node[key], visit);
      }
    };
    const paths: [parent: any, key: string][] = [];
    const level: any = makeLevel();
    walk(level, (parent, key) => paths.push([parent, key]));
    for (const [parent, key] of paths) {
      const original = parent[key];
      for (const damaged of [null, undefined, 'x', -1, NaN, [], {}]) {
        parent[key] = damaged;
        expect(() => validateLevel(level)).not.toThrow();
      }
      parent[key] = original;
    }
  });

  it.each<[string, (level: any) => void, RegExp]>([
    ['unsafe id', (l) => (l.id = '../evil'), /id: tylko/],
    ['unknown field', (l) => (l.extra = 1), /nieznane pole "extra"/],
    ['unknown type', (l) => (l.main.objects[0].type = 'toString'), /nieznany typ/],
    ['uneven terrain', (l) => (l.main.terrain[3] += '.'), /musi mieć 40 znaków/],
    ['unknown tile', (l) => (l.main.terrain[3] = 'x'.repeat(40)), /dozwolone są tylko znaki/],
    ['duplicate id', (l) => (l.hiddenRooms[0].objects[0].id = 'b1'), /"b1" powtarza się/],
    ['missing start', (l) => l.main.objects.shift(), /jeden obiekt start \(jest 0\)/],
    ['two finishes', (l) => l.main.objects.push({ id: 'f2', type: 'finish', x: 500, y: FLOOR }), /jest 2/],
    ['checkpoint in a room', (l) => l.hiddenRooms[0].objects.push({ id: 'c9', type: 'checkpoint', x: 200, y: FLOOR }), /tylko na mapie głównej/],
    ['floating checkpoint', (l) => (find(l.main, 'c1').y -= 16), /musi w całości stać/],
    ['buried brush', (l) => (find(l.main, 'b1').y = FLOOR + 10), /nachodzi na Teren/],
    ['outside the area', (l) => (find(l.main, 'b1').x = 639), /wystaje/],
    ['no landing points', (l) => (find(l.main, 'v1').landingPoints = []), /co najmniej jeden Punkt/],
    ['floating landing point', (l) => (find(l.main, 'v1').landingPoints[0].y = 100), /Punkt lądowania 1: musi/],
    ['missing portal target', (l) => (find(l.main, 'p1').targetPortalId = 'nope'), /nie istnieje/],
    ['portal to itself', (l) => (find(l.main, 'p1').targetPortalId = 'p1'), /łączyć mapę/],
    ['room without portal', (l) => (l.hiddenRooms[0].objects = []), /brak Portalu/],
  ])('rejects %s', (_name, change, message) => {
    expect(errorsAfter(change)).toMatch(message);
  });

  it('warns about missing checkpoints and holes too wide to jump', () => {
    const level = makeLevel();
    level.main.terrain = terrain(400).map((row) => `${row.slice(0, 26)}.......${row.slice(33)}`);
    find(level.main, 'finish').x = 390 * 16;
    const { errors, warnings } = validateLevel(level);
    expect(errors).toEqual([]);
    expect(warnings.join('\n')).toMatch(/kolumny 35 przez 355 kolumn[\s\S]*kolumny 26 ma 7/);
  });

  it('counts the road from the start to the finish, not a detour behind the start', () => {
    const level = makeLevel();
    level.main.terrain = terrain(400);
    const objects = level.main.objects.filter(({ type }) => type !== 'checkpoint');
    find({ objects } as Area, 'start').x = 200 * 16;
    find({ objects } as Area, 'finish').x = 390 * 16;
    level.main.objects = [...objects, { id: 'c', type: 'checkpoint', x: 320 * 16, y: FLOOR }];
    expect(validateLevel(level).warnings).toEqual([]);
    expect(checkpointHints(level.main)).toEqual([350 * 16]);
  });

  it('wants a topielec on the water of a hole', () => {
    const inHole = (level: any) => {
      level.main.terrain = terrain().map((row: string) => `${row.slice(0, 28)}...${row.slice(31)}`);
      level.main.objects.push({ id: 'w', type: 'waterVampire', x: 29.5 * 16, y: FLOOR });
    };
    expect(errorsAfter(inHole)).toBe('');
    expect(errorsAfter((level) => level.main.objects.push({ id: 'w', type: 'waterVampire', x: 29.5 * 16, y: FLOOR }))).toMatch(
      /w \(waterVampire\): musi być nad Dziurą/,
    );
  });
});

describe('terrain', () => {
  const area = { terrain: ['....', '.##.', '.##.'] };
  it('checks the whole bottom edge', () => {
    expect(standsOnTerrain(area, 32, 16, 32)).toBe(true);
    expect(standsOnTerrain(area, 33, 16, 32)).toBe(false);
    expect(standsOnTerrain(area, 32, 15, 32)).toBe(false);
  });
  it('treats touching as not overlapping', () => {
    expect(overlapsTerrain(area, 32, 16, 32, 16)).toBe(false);
    expect(overlapsTerrain(area, 8, 48, 16, 16)).toBe(false);
    expect(overlapsTerrain(area, 9, 48, 16, 16)).toBe(true);
  });
  it('finds the nearest place where a box stands clear of a block', () => {
    // A floor with a block two tiles high on columns 3–5.
    const room = { terrain: ['........', '...###..', '...###..', '########'] };
    expect(clearX(room, 20, 48, 16, 32, 8, 120)).toBe(20);
    expect(clearX(room, 70, 48, 16, 32, 8, 120)).toBe(40);
    expect(clearX(room, 80, 48, 16, 32, 8, 120)).toBe(104);
    expect(clearX(room, 64, 48, 16, 32, 8, 120)).toBe(40);
    expect(clearX(room, 64, 48, 16, 32, 50, 120)).toBe(104);
    expect(clearX(room, 64, 48, 16, 32, 50, 90)).toBe(64);
  });
  it('sees water only where nothing is below', () => {
    expect(overHole(area, 8, 16, 16)).toBe(true);
    expect(overHole(area, 24, 0, 16)).toBe(false);
  });
  it('finds holes at both edges', () => {
    expect(holes(area)).toEqual([[0, 1], [3, 1]]);
  });
});

describe('repository content', () => {
  it('has valid levels, districts and assets', () => {
    expect(validateLevels().errors).toEqual([]);
    expect(validateDistricts()).toEqual([]);
    expect(validateWaveFile()).toEqual([]);
    expect(validateAssets()).toEqual([]);
  });
});

describe('level:import', () => {
  const setup = () => {
    const dir = `${mkdtempSync(join(tmpdir(), 'garlic-'))}/`;
    mkdirSync(`${dir}levels`);
    writeFileSync(`${dir}levels/chapters.json`, JSON.stringify({ chapters: [{ id: 'r1', name: 'R', levels: [] }] }));
    const file = `${dir}in.json`;
    writeFileSync(file, JSON.stringify(makeLevel()));
    const run = (...args: string[]) =>
      spawnSync(process.execPath, ['tools/import-level.ts', ...args], { env: { ...process.env, GARLIC_PUBLIC_DIR: dir }, encoding: 'utf8' });
    const chapters = () => JSON.parse(readFileSync(`${dir}levels/chapters.json`, 'utf8')).chapters[0].levels;
    return { dir, file, run, chapters };
  };

  it('adds a level once and replaces it only on request', () => {
    const { dir, file, run, chapters } = setup();
    expect(run(file).status).toBe(0);
    expect(JSON.parse(readFileSync(`${dir}levels/test-1.json`, 'utf8'))).toEqual(makeLevel());
    expect(run(file)).toMatchObject({ status: 1, stderr: expect.stringContaining('--replace') });
    expect(run(file, '--replace').status).toBe(0);
    expect(chapters()).toEqual(['test-1']);
  });

  it('leaves everything untouched when the input is wrong', () => {
    const { file, run, chapters } = setup();
    expect(run(file, '--chapter', 'nope').status).toBe(1);
    writeFileSync(file, '{ broken');
    expect(run(file).status).toBe(1);
    writeFileSync(file, JSON.stringify({ ...makeLevel(), main: null }));
    expect(run(file).status).toBe(1);
    expect(run().status).toBe(1);
    expect(chapters()).toEqual([]);
  });

  it('makes own Tekstury and Klocki files of the game and leaves only their ids in the level', () => {
    const { dir, file, run } = setup();
    mkdirSync(`${dir}assets`);
    const manifest = '{\n  "spritesheets": {\n    "terrain": { "file": "sprites/terrain.png", "frameWidth": 16, "frameHeight": 16 }\n  },\n  "textures": {\n    "wall-brick": { "sheet": "texture-wall-brick", "label": "Cegła", "group": "Ściany" }\n  }\n}\n';
    writeFileSync(`${dir}assets/manifest.json`, manifest);
    const level = makeLevel();
    level.textures = ['kafle'];
    level.main.objects.push({ id: 'k', type: 'block', x: 104, y: 192, blockId: 'skrzynia' });
    level.own = {
      textures: { kafle: { label: 'Kafle', image: pngDataUrl(256, 16) } },
      blocks: { skrzynia: { label: 'Skrzynia', width: 2, height: 1, image: pngDataUrl(32, 16) } },
    };
    writeFileSync(file, JSON.stringify(level));
    expect(run(file).stderr).toBe('');
    const saved = JSON.parse(readFileSync(`${dir}levels/test-1.json`, 'utf8'));
    expect(saved.own).toBeUndefined();
    expect(saved.main.objects.at(-1)).toEqual({ id: 'k', type: 'block', x: 104, y: 192, blockId: 'skrzynia' });
    const written = JSON.parse(readFileSync(`${dir}assets/manifest.json`, 'utf8'));
    expect(written.textures.kafle).toEqual({ sheet: 'texture-kafle', label: 'Kafle', group: 'Własne', own: true });
    expect(written.blocks.skrzynia).toEqual({ sheet: 'block-skrzynia', label: 'Skrzynia', width: 2, height: 1 });
    expect(written.spritesheets['block-skrzynia']).toEqual({ file: 'sprites/block-skrzynia.png', frameWidth: 32, frameHeight: 16 });
    expect(readFileSync(`${dir}assets/sprites/texture-kafle.png`).readUInt32BE(16)).toBe(256);
    // One entry per line, as before.
    expect(readFileSync(`${dir}assets/manifest.json`, 'utf8')).toContain('    "kafle": { "sheet": "texture-kafle", "label": "Kafle", "group": "Własne", "own": true }\n');
    // A built-in id is not taken over.
    level.own.textures = { 'wall-brick': { label: 'Moja', image: pngDataUrl(256, 16) } };
    writeFileSync(file, JSON.stringify(level));
    expect(run(file, '--replace')).toMatchObject({ status: 1, stderr: expect.stringContaining('wbudowana') });
  });

  it('keeps the layout of the manifest when it adds or replaces an entry', () => {
    const text = '{\n  "textures": {\n    "a": { "sheet": "s" }\n  }\n}\n';
    const added = setManifestEntry(text, 'textures', 'b', { sheet: 't' });
    expect(added).toBe('{\n  "textures": {\n    "a": { "sheet": "s" },\n    "b": { "sheet": "t" }\n  }\n}\n');
    expect(setManifestEntry(added, 'textures', 'a', { sheet: 'u' })).toContain('    "a": { "sheet": "u" },\n');
    expect(JSON.parse(setManifestEntry(text, 'blocks', 'k', { width: 1 }))).toEqual({ textures: { a: { sheet: 's' } }, blocks: { k: { width: 1 } } });
  });

  it('is available as an npm script', () => {
    expect(execFileSync('npm', ['pkg', 'get', 'scripts.level:import'], { encoding: 'utf8' })).toContain('import-level');
  });
});

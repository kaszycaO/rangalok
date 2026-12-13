import { describe, expect, it } from 'vitest';
import { validateDistrict } from '../src/district/validate';
import { checkDistrict, createDistrict, districtObjects, districtOfDoc, docOfDistrict, fileOf, parseDocument, renameDistrict, setDistrictFields } from '../src/editor/district';
import { kindOf, rulesOf } from '../src/editor/kinds';
import { addObject, createLevel, duplicate, growArea, paint, rectangleCells, snap } from '../src/editor/operations';
import { captureStamp, placeStamp } from '../src/editor/stamps';
import { rulesFor } from '../src/editor/kinds';

const FLOOR = 14 * 16;

describe('a Dzielnica in the editor', () => {
  it('starts as one that keeps every rule', () => {
    const doc = createDistrict();
    expect(kindOf(doc)).toBe('district');
    expect(validateDistrict(districtOfDoc(doc)).errors).toEqual([]);
    expect(checkDistrict(doc).zones.map(({ name, start }) => [name, start])).toEqual([['Bazar', true]]);
  });

  it('becomes its file and comes back the same', () => {
    const doc = createDistrict();
    const file = fileOf(doc);
    expect(file).toMatchObject({ kind: 'district', formatVersion: 1, id: 'nowa-dzielnica' });
    expect(Object.keys(file)).not.toContain('main');
    const again = parseDocument(JSON.parse(JSON.stringify(file)));
    expect(again.doc).toEqual(doc);
    expect(docOfDistrict(districtOfDoc(doc))).toEqual(doc);
  });

  it('keeps a Poziom a Poziom', () => {
    const level = createLevel();
    expect(kindOf(level)).toBe('level');
    expect(fileOf(level)).toEqual(level);
    expect(parseDocument(level).doc).toEqual(level);
  });

  it('places its own objects and not those of a Poziom', () => {
    const doc = createDistrict();
    const zone = addObject(doc, 'main', 'zone', { x: 200, y: FLOOR });
    expect(kindOf(zone.level)).toBe('district');
    expect(districtObjects(zone.level).find(({ id }) => id === zone.id)).toMatchObject({ type: 'zone', name: 'Strefa 2' });
    const station = addObject(doc, 'main', 'station', { x: 200, y: FLOOR }, { characterId: 'sovereign' });
    expect(districtObjects(station.level).find(({ id }) => id === station.id)).toMatchObject({ type: 'station', npc: 'sovereign' });
    expect(addObject(doc, 'main', 'portal', { x: 200, y: FLOOR })).toEqual({ level: doc, id: '' });
  });

  it('has as many starts as it needs, unlike a Poziom', () => {
    const doc = createDistrict();
    const { level } = addObject(doc, 'main', 'start', { x: 300, y: FLOOR });
    expect(districtObjects(level).filter(({ type }) => type === 'start')).toHaveLength(5);
    expect(duplicate(doc, 'main', [{ objectId: 'start-1', landing: null }]).ids).toHaveLength(1);
  });

  it('puts a Szary blok into a tile, wherever the pointer is', () => {
    const rules = rulesFor('district');
    expect(snap('greyBlock', { x: 37, y: 100.5 }, false, rules)).toEqual({ x: 40, y: 112 });
    expect(snap('greyBlock', { x: 37, y: 100.5 }, true, rules)).toEqual({ x: 40, y: 112 });
    expect(snap('greyBlock', { x: 37, y: 100.5 }, true)).toEqual({ x: 40, y: 104 });
    expect(rulesOf('district', 'hook').grounded).toBe(true);
    expect(rulesOf('level', 'hook').grounded).toBe(false);
  });

  it('shows the Strefy a wall of Szare bloki divides', () => {
    let doc = createDistrict();
    for (let row = 1; row < 14; row++) doc = addObject(doc, 'main', 'greyBlock', snap('greyBlock', { x: 40 * 16, y: row * 16 }, true, rulesFor('district'))).level;
    doc = addObject(doc, 'main', 'zone', { x: 50 * 16 + 8, y: FLOOR }).level;
    const check = checkDistrict(doc);
    expect(check.zones.map(({ name }) => name)).toEqual(['Bazar', 'Strefa 2']);
    expect(check.walls.map(({ between }) => between.length)).toEqual([2]);
    expect(checkDistrict(doc)).toBe(check);
  });

  it('changes the fields of its objects and its name', () => {
    const doc = createDistrict();
    const limited = setDistrictFields(doc, 'entry-1', { types: ['batling'] });
    expect(districtObjects(limited).find(({ id }) => id === 'entry-1')).toEqual({ id: 'entry-1', type: 'entry', x: 40, y: FLOOR, types: ['batling'] });
    expect(districtObjects(setDistrictFields(limited, 'entry-1', { types: undefined })).find(({ id }) => id === 'entry-1')).not.toHaveProperty('types');
    const renamed = renameDistrict(doc, 'Kramy');
    expect([renamed.name, renamed.main.name, districtOfDoc(renamed).name]).toEqual(['Kramy', 'Kramy', 'Kramy']);
  });

  it('grows with its objects and is painted like a Poziom', () => {
    const doc = createDistrict();
    const grown = growArea(doc, 'main', { left: 2 });
    expect(kindOf(grown)).toBe('district');
    expect(districtObjects(grown)[0]!.x).toBe(districtObjects(doc)[0]!.x + 32);
    const painted = paint(doc, 'main', rectangleCells({ column: 10, row: 10 }, { column: 12, row: 10 }), true);
    expect(districtOfDoc(painted).terrain[10]!.slice(10, 13)).toBe('###');
  });

  it('takes from a piece of a Poziom only what a Dzielnica can have', () => {
    let level = createLevel();
    level = addObject(level, 'main', 'brush', { x: 11 * 16 + 8, y: 9 * 16 + 8 }).level;
    level = addObject(level, 'main', 'hook', { x: 12 * 16 + 8, y: 9 * 16 + 8 }).level;
    const stamp = captureStamp(level, 'main', { column: 10, row: 8 }, { column: 13, row: 10 }, 'Półka')!;
    const { level: placed, ids } = placeStamp(createDistrict(), 'main', stamp, { column: 30, row: 4 });
    expect(ids).toHaveLength(1);
    expect(districtObjects(placed).find(({ id }) => id === ids[0])?.type).toBe('hook');
  });
});

import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PUBLIC_DIR, readJson } from '../tools/lib';
import { colorsRestored, vampiresOf } from '../src/core/colors';
import { newGame, parseSave } from '../src/core/save';
import { applyGameOver, Session } from '../src/core/session';
import { isServed, serve, unserve } from '../src/core/vendors';
import { moodOf, trade, undoTrade } from '../src/story/cook';
import type { Level, LevelObject } from '../src/level/types';

const story = { recipes: { a: { item: 'garlic', title: 'A', text: '' }, b: { item: 'onion', title: 'B', text: '' }, c: { item: 'garlic', title: 'C', text: '' } } } as never;

describe('Vendors sell once a level', () => {
  it('serving is kept by level and can be taken back', () => {
    const save = newGame('easy', 'bazar');
    serve(save, 'artist');
    expect(isServed(save, 'artist')).toBe(true);
    expect(isServed(save, 'cook')).toBe(false);
    expect(isServed({ ...save, levelId: 'ghaty' }, 'artist')).toBe(false);
    unserve(save, 'artist');
    expect(isServed(save, 'artist')).toBe(false);
  });

  it('Hulia trades one onion a level, then only talks', () => {
    const save = newGame('real', 'bazar');
    const session = new Session(save);
    session.collect('o1', 'onion');
    session.collect('o2', 'onion');
    expect(trade(save, story, () => false, () => 0)).toHaveLength(2);
    expect(moodOf(save, story, () => false)).toBe('served');
    expect(trade(save, story, () => false, () => 0)).toEqual([]);
    undoTrade(save);
    expect(moodOf(save, story, () => false)).toBe('ready');
  });

  it('the mark is gone once spoken to, and stays gone once served', () => {
    const save = newGame('easy', 'bazar');
    const first = new Session(save);
    expect(first.hasNewsFrom('cook')).toBe(true);
    first.talkTo('cook');
    expect(first.hasNewsFrom('cook')).toBe(false);
    expect(new Session(save).hasNewsFrom('cook')).toBe(true);
    serve(save, 'cook');
    expect(new Session(save).hasNewsFrom('cook')).toBe(false);
  });

  it('a Real mode death lets them sell again', () => {
    const save = newGame('real', 'ghaty');
    serve(save, 'artist');
    applyGameOver(save, ['bazar', 'ghaty'], 'bazar');
    expect(save.served).toEqual([]);
  });

  it('older saves load without served vendors or defeated vampires', () => {
    const { served: _, defeated: __, ...old } = newGame('easy', 'bazar');
    expect(parseSave(JSON.stringify(old))).toMatchObject({ served: [], defeated: {} });
    expect(parseSave(JSON.stringify({ ...newGame('easy', 'bazar'), served: [1] }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...newGame('easy', 'bazar'), defeated: { bazar: 'x' } }))).toBeNull();
  });
});

const object = (id: string, type: LevelObject['type']): LevelObject => ({ id, type, x: 0, y: 0 }) as LevelObject;
const level = (id: string, objects: LevelObject[], hidden: LevelObject[] = []): Level =>
  ({ id, main: { objects }, hiddenRooms: [{ objects: hidden }] }) as unknown as Level;

describe('All the colours of a chapter', () => {
  const levels = [
    level('bazar', [object('v1', 'vampire'), object('v2', 'vampling'), object('b', 'brush')], [object('m1', 'vampireMother')]),
    level('sala-tronowa', [object('boss', 'boss'), object('v3', 'vampire')]),
  ];

  it('counts vampires placed by the designer, also in hidden rooms, but not the boss', () => {
    expect(vampiresOf(levels[0]!)).toEqual(['v1', 'v2', 'm1']);
    expect(vampiresOf(levels[1]!)).toEqual(['v3']);
  });

  it('remembers the defeated ones for the game, also after a death', () => {
    const save = newGame('easy', 'bazar');
    const session = new Session(save);
    session.defeat('v1');
    session.defeat('v1');
    session.die();
    session.defeat('m1');
    expect(colorsRestored(save, levels)).toEqual({ have: 2, need: 4 });
    session.defeat('v2');
    save.levelId = 'sala-tronowa';
    session.defeat('v3');
    session.defeat('boss');
    expect(colorsRestored(save, levels)).toEqual({ have: 4, need: 4 });
  });
});

describe('Vendors in the levels', () => {
  // A plain Postać with their face only talks: trading needs the object of its own (Hulia, Uliczny artysta, Safed).
  const VENDORS: Record<string, string> = { safed: 'gallerist', hulia: 'cook', artist: 'artist' };
  const files = readdirSync(`${PUBLIC_DIR}levels`).filter((file) => file.endsWith('.json') && file !== 'chapters.json');

  it.each(files)('%s has no vendor standing as a plain Postać', (file) => {
    const level = readJson(`${PUBLIC_DIR}levels/${file}`) as Level;
    const plain = [level.main, ...level.hiddenRooms]
      .flatMap((room) => room.objects)
      .filter((object) => object.type === 'npc' && object.characterId in VENDORS)
      .map((object) => `${object.id}: use ${VENDORS[(object as { characterId: string }).characterId]}`);
    expect(plain).toEqual([]);
  });
});

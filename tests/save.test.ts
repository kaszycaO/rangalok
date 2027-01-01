import { describe, expect, it } from 'vitest';
import { newGame, parseSave, SaveStore, type SaveData } from '../src/core/save';
import { applyFinish, applyGameOver, beginLevel, Session } from '../src/core/session';
import { DEFAULT_SETTINGS, parseSettings, stepSetting } from '../src/core/settings';

const CHAPTER = ['level-1', 'level-2'];

/** A game in the second level with items collected in both. */
function game(mode: 'easy' | 'classic'): SaveData {
  const data = newGame(mode, 'level-1');
  const collect = (prefix: string): void => {
    const session = new Session(data);
    session.collect(`${prefix}-b`, 'brush');
    session.collect(`${prefix}-o`, 'onion');
    session.collect(`${prefix}-g`, 'garlic');
  };
  collect('one');
  applyFinish(data, 'level-2');
  collect('two');
  data.checkpointId = 'c1';
  return data;
}

describe('game over', () => {
  it('in easy mode returns to the start of the level', () => {
    const data = game('easy');
    applyGameOver(data, CHAPTER);
    expect(data).toMatchObject({ levelId: 'level-2', checkpointId: null, lives: 3, brushes: 2, hasGarlic: false, completed: ['level-1'] });
    expect(data.collected['level-2']).toEqual({ 'two-b': 'brush' });
    expect(data.collected['level-1']).toEqual({ 'one-b': 'brush', 'one-o': 'onion', 'one-g': 'garlic' });
  });

  it('in classic mode returns to the start of the chapter', () => {
    const data = game('classic');
    applyGameOver(data, CHAPTER);
    expect(data).toMatchObject({ levelId: 'level-1', checkpointId: null, lives: 3, brushes: 2, hasGarlic: false, completed: [] });
    expect(data.collected['level-1']).toEqual({ 'one-b': 'brush' });
    expect(data.collected['level-2']).not.toHaveProperty('two-o');
  });
});

it('a lost life spoils a level until it begins again', () => {
  const data = newGame('easy', 'one');
  new Session(data).die();
  expect(data.flawless).toBe(false);
  expect(parseSave(JSON.stringify({ ...data, flawless: undefined }))?.flawless).toBe(false);
  beginLevel(data, 'one');
  expect(data.flawless).toBe(true);
});

describe('levels', () => {
  it('finishing keeps belongings and moves on without a checkpoint', () => {
    const data = game('easy');
    applyFinish(data, 'level-3');
    expect(data).toMatchObject({ levelId: 'level-3', checkpointId: null, hasGarlic: true, lives: 5, completed: CHAPTER });
  });

  it('replaying returns garlic only and completes once', () => {
    const data = game('easy');
    beginLevel(data, 'level-1');
    expect(data.collected['level-1']).toEqual({ 'one-b': 'brush', 'one-o': 'onion' });
    applyFinish(data, null);
    expect(data.completed).toEqual(['level-1']);
  });

  it('keeps items of different levels apart', () => {
    const session = new Session(game('easy'));
    expect([session.isCollected('two-b'), session.isCollected('one-b'), session.isCollected('toString')]).toEqual([true, false, false]);
  });
});

describe('parseSave', () => {
  it('restores what was written', () => {
    const data = game('classic');
    expect(parseSave(JSON.stringify(data))).toEqual(data);
  });

  it.each<[string, Partial<Record<keyof SaveData, unknown>>]>([
    ['version', { version: 2 }],
    ['mode', { mode: 'hard' }],
    ['level', { levelId: '../x' }],
    ['checkpoint', { checkpointId: 1 }],
    ['no lives', { lives: 0 }],
    ['fractional brushes', { brushes: 1.5 }],
    ['garlic', { hasGarlic: 'yes' }],
    ['collected', { collected: { 'level-1': { a: 'gold' } } }],
    ['completed', { completed: 'level-1' }],
  ])('rejects a wrong %s', (_name, change) => {
    expect(parseSave(JSON.stringify({ ...game('easy'), ...change }))).toBeNull();
  });

  it.each([null, '', '{', 'null', '[]'])('rejects %j', (text) => {
    expect(parseSave(text)).toBeNull();
  });
});

describe('SaveStore', () => {
  it('knows whether the current state is saved', () => {
    const map = new Map<string, string>();
    const store = new SaveStore({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value) });
    const data = game('easy');
    expect(store.write(data)).toBe(true);
    expect(store.isSaved(data)).toBe(true);
    // The time running on is nothing to ask about before leaving.
    data.levelTime += 5000;
    expect(store.isSaved(data)).toBe(true);
    data.brushes++;
    expect(store.isSaved(data)).toBe(false);
    expect(store.load()?.brushes).toBe(data.brushes - 1);
  });

  it('survives storage that is missing or refuses', () => {
    const broken = (): never => {
      throw new Error('denied');
    };
    for (const store of [new SaveStore(null), new SaveStore({ getItem: broken, setItem: broken })]) {
      expect(store.load()).toBeNull();
      expect(store.write(game('easy'))).toBe(false);
    }
  });
});

describe('settings', () => {
  it('keeps good values and replaces bad ones', () => {
    const text = JSON.stringify({ music: 20, effects: 900, buttonSize: 'big', leftHanded: true, extra: 1 });
    expect(parseSettings(text)).toEqual({ ...DEFAULT_SETTINGS, music: 20, leftHanded: true });
    for (const bad of [null, '{', 'null', '5']) expect(parseSettings(bad)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps the switches of Multiplayer, off at first', () => {
    expect(parseSettings(null)).toMatchObject({ foldMates: false, muteFinds: false });
    expect(parseSettings('{"foldMates":true,"muteFinds":true}')).toMatchObject({ foldMates: true, muteFinds: true });
  });

  it('steps within the range', () => {
    expect([stepSetting('music', 95, 1), stepSetting('music', 0, -1), stepSetting('buttonSize', 100, 1)]).toEqual([100, 0, 110]);
  });
});

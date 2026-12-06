import { describe, expect, it } from 'vitest';
import { newGame, parseSave } from '../src/core/save';
import { applyFinish, applyGameOver, beginLevel, Session } from '../src/core/session';
import { formatTime, lampsOf, levelSummary, mergeRecord, Records, type LevelSummary } from '../src/core/summary';
import { createLevel } from '../src/editor/operations';
import type { Level, LevelObject } from '../src/level/types';

const memory = () => {
  const data = new Map<string, string>();
  return { data, storage: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) } };
};

/** A level with two brushes, two vampires, a hidden room with a book, and Hulia. */
function level(extra: LevelObject[] = []): Level {
  const made = createLevel();
  made.id = 'poziom';
  made.main.objects.push(
    { id: 'b1', type: 'brush', x: 40, y: 40 },
    { id: 'v1', type: 'vampling', x: 60, y: 240 },
    { id: 'v2', type: 'vampire', x: 80, y: 240, landingPoints: [] },
    { id: 'cook', type: 'cook', x: 100, y: 240 },
    ...extra,
  );
  made.hiddenRooms.push({ ...made.main, id: 'room', name: 'Pokój', objects: [{ id: 'b2', type: 'brush', x: 40, y: 40 }, { id: 'book', type: 'book', x: 50, y: 240, bookId: 'ksiega' }] });
  return made;
}

describe('the summary of a level', () => {
  it('lights a lamp for every goal met', () => {
    const save = newGame('easy', 'poziom');
    const session = new Session(save);
    session.collect('b1', 'brush');
    session.defeat('v1');
    session.die();
    let summary = levelSummary(level(), save);
    expect(summary.brushes).toEqual({ have: 1, need: 2 });
    expect(summary.vampires).toEqual({ have: 1, need: 2 });
    expect(summary.goals).toEqual({ brushes: false, colors: false, flawless: false });
    expect(summary.lamps).toBe(0);
    expect(summary.deaths).toBe(1);

    session.collect('b2', 'brush');
    session.defeat('v2');
    summary = levelSummary(level(), save);
    expect(summary.goals).toEqual({ brushes: true, colors: true, flawless: false });
    expect(summary.lamps).toBe(2);
  });

  it('counts the colour goal as met in a boss level and where there is nothing to defeat', () => {
    const save = newGame('easy', 'poziom');
    const boss: LevelObject = { id: 'boss', type: 'boss', x: 200, y: 240, checkpointId: '' };
    expect(levelSummary(level([boss]), save).goals.colors).toBe(true);
    const empty = createLevel();
    expect(levelSummary(empty, save).goals).toEqual({ brushes: true, colors: true, flawless: true });
    expect(lampsOf({ brushes: true, colors: true, flawless: true })).toBe(3);
  });

  it('shows what there is to find, found or not', () => {
    const save = newGame('easy', 'poziom');
    const kinds = (summary: LevelSummary) => summary.finds.map(({ kind, have }) => `${kind}:${have}`);
    expect(kinds(levelSummary(level(), save))).toEqual(['room:0', 'book:0', 'cook:0']);
    const session = new Session(save);
    session.visit('room');
    session.visit('room');
    save.scenes.push('ksiega');
    save.served.push('poziom/cook');
    expect(save.rooms).toEqual(['poziom/room']);
    expect(kinds(levelSummary(level(), save))).toEqual(['room:1', 'book:1', 'cook:1']);
  });

  it('times only play and starts again with the level', () => {
    const save = newGame('classic', 'poziom');
    const session = new Session(save);
    session.update(1500);
    session.update(500);
    session.die();
    expect(levelSummary(level(), save).time).toBe(2000);
    expect(formatTime(2000)).toBe('0:02');
    expect(formatTime(247_900)).toBe('4:07');
    applyFinish(save, 'next');
    expect([save.levelTime, save.levelDeaths]).toEqual([0, 0]);
    save.levelTime = 99;
    beginLevel(save, 'poziom');
    expect(save.levelTime).toBe(0);
  });
});

describe('records', () => {
  const summary = (lamps: [boolean, boolean, boolean], time: number, have = 1): LevelSummary => {
    const goals = { brushes: lamps[0], colors: lamps[1], flawless: lamps[2] };
    return { brushes: { have: 0, need: 0 }, vampires: { have, need: 2 }, boss: false, goals, lamps: lampsOf(goals), time, deaths: 0, finds: [] };
  };

  it('keeps the best of every game and says what was beaten', () => {
    const first = mergeRecord(undefined, summary([true, false, false], 5000));
    expect(first.beaten).toEqual({ lamps: false, time: false });
    expect(first.record).toMatchObject({ lamps: 1, time: 5000, color: 0.5 });
    const second = mergeRecord(first.record, summary([false, true, true], 6000, 2));
    expect(second.beaten).toEqual({ lamps: true, time: false });
    expect(second.record).toEqual({ lamps: 2, goals: { brushes: false, colors: true, flawless: true }, time: 5000, color: 1 });
    const third = mergeRecord(second.record, summary([true, false, false], 4000, 0));
    expect(third.beaten).toEqual({ lamps: false, time: true });
    expect(third.record).toMatchObject({ lamps: 2, time: 4000, color: 1 });
  });

  it('last on the account and survive damage', () => {
    const { data, storage } = memory();
    new Records(storage).add('bazar', summary([true, true, true], 3000));
    expect(new Records(storage).of('bazar')).toMatchObject({ lamps: 3, time: 3000 });
    data.set('garlic-girl:records', JSON.stringify({ bazar: { lamps: 'x' }, ghaty: { lamps: 1, goals: { brushes: true, colors: false, flawless: false }, time: 10, color: 0 } }));
    const records = new Records(storage);
    expect(records.of('bazar')).toBeUndefined();
    expect(records.of('ghaty')?.lamps).toBe(1);
    data.set('garlic-girl:records', '{');
    expect(new Records(storage).of('ghaty')).toBeUndefined();
  });
});

describe('the save of a level', () => {
  it('reads older saves without time, deaths, rooms and the dash', () => {
    const old = newGame('easy', 'bazar') as unknown as Record<string, unknown>;
    for (const key of ['levelTime', 'levelDeaths', 'rooms', 'dash']) delete old[key];
    expect(parseSave(JSON.stringify(old))).toMatchObject({ levelTime: 0, levelDeaths: 0, rooms: [], dash: false });
    expect(parseSave(JSON.stringify({ ...newGame('easy', 'bazar'), levelTime: -1 }))).toBeNull();
  });

  it('keeps the dash after a classic game over, not after a real one', () => {
    const classic = { ...newGame('classic', 'ghaty'), dash: true };
    applyGameOver(classic, ['bazar', 'ghaty']);
    expect(classic.dash).toBe(true);
    const real = { ...newGame('real', 'ghaty'), dash: true };
    applyGameOver(real, ['bazar', 'ghaty'], 'bazar');
    expect(real.dash).toBe(false);
  });

  it('remembers grey blocks broken only for the visit', () => {
    const save = newGame('easy', 'bazar');
    const session = new Session(save);
    session.breakBlock('g1');
    session.die();
    expect(session.isBroken('g1')).toBe(true);
    expect(new Session(save).isBroken('g1')).toBe(false);
  });
});

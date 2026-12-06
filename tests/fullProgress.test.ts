import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Achievements } from '../src/core/achievements';
import { Chronicle } from '../src/core/chronicle';
import { provenBy } from '../src/core/achievements';
import { Records } from '../src/core/summary';
import { fullProgress } from '../src/core/fullProgress';
import { parseSave } from '../src/core/save';
import type { ChapterList } from '../src/level/types';
import { parseRoom } from '../src/room/store';
import type { Story } from '../src/story/types';

const read = (path: string): unknown => JSON.parse(readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8'));
const { chapters } = read('levels/chapters.json') as ChapterList;
const story = read('story/chapter-1.json') as Story;

describe('fullProgress', () => {
  const state = fullProgress(chapters, story);
  const storage = (key: string, value: unknown) => ({ getItem: (asked: string) => (asked === key ? JSON.stringify(value) : null), setItem: () => {} });

  it('is a valid save with every level done', () => {
    const save = parseSave(JSON.stringify(state['save']))!;
    expect(save).not.toBeNull();
    const levels = chapters.flatMap(({ prologue, levels: ids }) => [...(prologue ? [prologue] : []), ...ids]);
    expect(save.completed).toEqual(levels);
    expect(save.hasGarlic).toBe(true);
  });

  it('fills the chronicle, the achievements and the room', () => {
    const chronicle = new Chronicle(storage('garlic-girl:chronicle', state['chronicle']));
    expect(Object.keys(story.scenes).every((id) => chronicle.hasScene(id))).toBe(true);
    expect(Object.keys(story.books ?? {}).every((id) => chronicle.hasBook(id))).toBe(true);
    expect(Object.keys(story.recipes ?? {}).every((id) => chronicle.hasRecipe(id))).toBe(true);
    const achievements = new Achievements(storage('garlic-girl:achievements', state['achievements']));
    expect(achievements.has('classic') && achievements.has('recipes')).toBe(true);
    expect(parseRoom(JSON.stringify(state['room'])).owned.length).toBeGreaterThan(20);
    expect(provenBy(chronicle, story)).toContain('paths');
  });

  it('lights every lamp and gives the dash', () => {
    const records = new Records(storage('garlic-girl:records', state['records']));
    for (const { levels } of chapters) for (const id of levels) expect(records.of(id)?.lamps).toBe(3);
    expect(parseSave(JSON.stringify(state['save']))!.dash).toBe(true);
  });
});

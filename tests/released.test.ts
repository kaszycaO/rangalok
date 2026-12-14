import { describe, expect, it } from 'vitest';
import type { Level } from '../src/level/types';
import { answersKnown } from '../src/story/choices';
import { bookPlaces, releasedStory } from '../src/story/released';
import type { Story } from '../src/story/types';

const level = (id: string, name: string, main: string[], room: string[] = []): Level =>
  ({
    id,
    name,
    main: { objects: main.map((bookId) => ({ id: `m-${bookId}`, type: 'book', bookId, x: 0, y: 0 })) },
    hiddenRooms: [{ objects: room.map((bookId) => ({ id: `r-${bookId}`, type: 'book', bookId, x: 0, y: 0 })) }],
  }) as unknown as Level;

const levels = [level('galeria', 'Wystawa', ['vault'], ['dybuk']), level('wspolnota', 'Wspólnota', [], ['rule'])];

const story = {
  chapters: [{ title: 'II', sections: [{ title: 'Wystawa', scenes: ['g1'] }, { title: 'Wspólnota', scenes: ['w1'] }] }],
  scenes: {
    g1: { title: 'G', steps: [{ choice: 'c-g', options: [{ id: 'a', text: 'A', sentiment: 1 }, { id: 'b', text: 'B', sentiment: 0 }] }] },
    w1: { title: 'W', steps: [{ choice: 'c-w', options: [{ id: 'a', text: 'A', sentiment: 1 }] }] },
  },
} as unknown as Story;

describe('Kronika and Poziomy w przygotowaniu', () => {
  it('knows where each book lies, on the way or behind a Portal', () => {
    const places = bookPlaces(levels);
    expect(places.get('vault')).toEqual({ levelId: 'galeria', hiddenRoom: false });
    expect(places.get('dybuk')).toEqual({ levelId: 'galeria', hiddenRoom: true });
  });

  it('hides the sections, scenes and books of an upcoming level', () => {
    const released = releasedStory(story, levels, new Set(['wspolnota']));
    expect(released.section('Wystawa')).toBe(true);
    expect(released.section('Wspólnota')).toBe(false);
    expect(released.scene('g1')).toBe(true);
    expect(released.scene('w1')).toBe(false);
    expect(released.book('dybuk')).toBe(true);
    expect(released.book('rule')).toBe(false);
  });

  it('hides a book lying in no level, except to an admin', () => {
    expect(releasedStory(story, levels, new Set()).book('nowhere')).toBe(false);
    const admin = releasedStory(story, levels, new Set(), true);
    expect(admin.book('nowhere')).toBe(true);
    expect(admin.book('rule')).toBe(true);
    expect(admin.scene('w1')).toBe(true);
  });

  it('counts only the answers of scenes shown', () => {
    const released = releasedStory(story, levels, new Set(['wspolnota']));
    expect(answersKnown(story, () => new Set(['a']), (id) => released.scene(id))).toEqual({ have: 1, need: 2 });
    expect(answersKnown(story, () => new Set(['a']))).toEqual({ have: 2, need: 3 });
  });
});

import { describe, expect, it } from 'vitest';
import { upcomingOf, upcomingProblems, type Chapter } from '../src/level/types';
import { PUBLIC_DIR, readJson } from '../tools/lib';
import type { ChapterList } from '../src/level/types';

const chapter = (upcoming?: string[]): Chapter => ({ id: 'r2', name: 'R2', prologue: ['p1', 'p2'], levels: ['a', 'b', 'c', 'boss'], epilogue: 'e', ...(upcoming ? { upcoming } : {}) });

describe('Poziom w przygotowaniu', () => {
  it('is one of the last levels in a row, up to the boss', () => {
    expect(upcomingProblems(chapter())).toEqual([]);
    expect(upcomingProblems(chapter(['boss']))).toEqual([]);
    expect(upcomingProblems(chapter(['c', 'boss']))).toEqual([]);
    expect(upcomingProblems(chapter(['boss', 'c', 'b']))).toEqual([]);
    expect(upcomingProblems(chapter(['b']))).toHaveLength(1);
    expect(upcomingProblems(chapter(['b', 'boss']))).toHaveLength(1);
  });

  it('is never the prologue or the epilogue on its own', () => {
    expect(upcomingProblems(chapter(['p2'])).join()).toContain('Pilot');
    expect(upcomingProblems(chapter(['e'])).join()).toContain('Epilog');
  });

  it('takes the epilogue with the boss', () => {
    expect([...upcomingOf(chapter(['c']))]).toEqual(['c']);
    expect([...upcomingOf(chapter(['c', 'boss']))].sort()).toEqual(['boss', 'c', 'e']);
  });

  it('is set right in the game’s chapters', () => {
    const { chapters } = readJson(`${PUBLIC_DIR}levels/chapters.json`) as ChapterList;
    for (const one of chapters) expect(upcomingProblems(one)).toEqual([]);
  });
});

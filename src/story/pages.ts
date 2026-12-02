import type { Story } from './types.ts';

export const PAGE_SIZE = 6;

export interface ScenePage {
  chapter: string;
  section: string;
  /** Which page of its section, and of how many. */
  part: number;
  parts: number;
  scenes: string[];
}

/** Pages of the chronicle: every section begins on a new one. Scenes in no section come last. */
export function scenePages({ chapters = [], scenes }: Pick<Story, 'chapters' | 'scenes'>): ScenePage[] {
  const placed = new Set(chapters.flatMap(({ sections }) => sections.flatMap((section) => section.scenes)));
  const rest = Object.keys(scenes).filter((id) => !placed.has(id));
  const all = [
    ...chapters.flatMap(({ title, sections }) => sections.map((section) => ({ chapter: title, section: section.title, ids: section.scenes }))),
    { chapter: '', section: '', ids: rest },
  ];
  return all.flatMap(({ chapter, section, ids }) => {
    const parts = Math.ceil(ids.length / PAGE_SIZE);
    return Array.from({ length: parts }, (_, index) => ({
      chapter,
      section,
      part: index + 1,
      parts,
      scenes: ids.slice(index * PAGE_SIZE, (index + 1) * PAGE_SIZE),
    }));
  });
}

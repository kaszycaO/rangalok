import type { Story } from './types.ts';

/** The story files in the order of the chapters. */
export const STORY_FILES = ['chapter-1', 'chapter-2'] as const;

type Keyed = 'characters' | 'tutorials' | 'scenes' | 'books' | 'recipes';
const KEYED: readonly Keyed[] = ['characters', 'tutorials', 'scenes', 'books', 'recipes'];

/**
 * One story of every chapter's file. An id may be used in one file only; `errors` names each repeated one.
 * Every file's boss goes to `bosses`, the one without a level stays `boss`.
 */
export function mergeStories(parts: readonly Story[]): { story: Story; errors: string[] } {
  const errors: string[] = [];
  const story: Story = { characters: {}, tutorials: {}, scenes: {} };
  const bosses = parts.flatMap(({ boss }) => (boss ? [boss] : []));
  parts.forEach((part, index) => {
    for (const key of KEYED) {
      const from = part[key] as Record<string, unknown> | undefined;
      if (!from) continue;
      const into = (story[key] ??= {}) as Record<string, unknown>;
      for (const [id, value] of Object.entries(from)) {
        if (Object.hasOwn(into, id)) errors.push(`${STORY_FILES[index] ?? index}: ${key}.${id} jest już w innym pliku fabuły.`);
        else into[id] = value;
      }
    }
    if (part.chapters) story.chapters = [...(story.chapters ?? []), ...part.chapters];
    if (part.talk) story.talk = { ...part.talk, ...story.talk };
  });
  const main = bosses.find(({ level }) => level === undefined) ?? bosses[0];
  if (main) story.boss = main;
  if (bosses.length > 0) story.bosses = bosses;
  const levels = bosses.map(({ level }) => level ?? '');
  for (const level of new Set(levels)) if (levels.filter((one) => one === level).length > 1) errors.push(`boss: dwa Bossy ${level ? `w Poziomie "${level}"` : 'bez Poziomu (level)'}.`);
  return { story, errors };
}

import { mergeStories, STORY_FILES } from './merge';
import type { Story } from './types';

export const EMPTY_STORY: Story = { characters: {}, tutorials: {}, scenes: {} };

async function loadPart(base: string, file: string): Promise<Story | null> {
  try {
    const response = await fetch(`${base}story/${file}.json`);
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json()) as Story;
  } catch (error) {
    console.warn(`Story ${file} not loaded`, error);
    return null;
  }
}

/** The build validates the files. Without them the levels can still be played. */
export async function loadStory(base = ''): Promise<Story> {
  const parts = await Promise.all(STORY_FILES.map((file) => loadPart(base, file)));
  const found = parts.filter((part) => part !== null);
  if (found.length === 0) return EMPTY_STORY;
  const { story, errors } = mergeStories(found);
  if (errors.length > 0) console.warn('Story files overlap', errors);
  return story;
}

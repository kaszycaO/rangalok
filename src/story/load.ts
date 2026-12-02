import type { Story } from './types';

export const EMPTY_STORY: Story = { characters: {}, tutorials: {}, scenes: {} };

/** The build validates the file. Without it the levels can still be played. */
export async function loadStory(base = ''): Promise<Story> {
  try {
    const response = await fetch(`${base}story/chapter-1.json`);
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json()) as Story;
  } catch (error) {
    console.warn('Story not loaded', error);
    return EMPTY_STORY;
  }
}

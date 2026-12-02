import { findChosen } from './runner.ts';
import { isChoice, type Choices, type Story } from './types.ts';

export interface Relation {
  characterId: string;
  name: string;
  /** null before they meet. */
  label: string | null;
}

/** The sum of sentiments of the answers given to a character. */
export function relationValue(story: Story, choices: Choices, characterId: string): number {
  let value = 0;
  for (const { steps } of Object.values(story.scenes)) {
    for (const step of steps) {
      if (isChoice(step) && step.character === characterId) value += findChosen(step, choices)?.sentiment ?? 0;
    }
  }
  return value;
}

export function relationLabel(value: number): string {
  if (value <= -2) return 'Chłodna';
  if (value === -1) return 'Napięta';
  if (value === 0) return 'Neutralna';
  return value === 1 ? 'Życzliwa' : 'Bliska';
}

/** Good enough for a favour; favours never block anything. */
export const likesHer = (story: Story, choices: Choices, characterId: string): boolean => relationValue(story, choices, characterId) >= 1;

/** How many of those with a relation like the heroine. */
export const friendsOf = ({ characters }: Story, likes: (characterId: string) => boolean): number =>
  Object.entries(characters).filter(([id, { relation }]) => relation && likes(id)).length;

/** Characters seen in colour again. */
export function coloredCharacters({ characters }: Story, seen: (sceneId: string) => boolean): Set<string> {
  return new Set(Object.entries(characters).flatMap(([id, { regains }]) => (regains !== undefined && seen(regains) ? [id] : [])));
}

/** Relations in words; a character is known after the first seen scene with them. */
export function relations(story: Story, choices: Choices, seen: readonly string[]): Relation[] {
  const met = new Set<string>();
  for (const id of seen) {
    for (const step of story.scenes[id]?.steps ?? []) {
      if ('speaker' in step) met.add(step.speaker);
      else if (isChoice(step)) met.add(step.character);
    }
  }
  return Object.entries(story.characters)
    .filter(([, { relation }]) => relation)
    .map(([characterId, { name }]) => ({
      characterId,
      name,
      label: met.has(characterId) ? relationLabel(relationValue(story, choices, characterId)) : null,
    }));
}

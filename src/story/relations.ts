import { findChosen } from './runner.ts';
import { isChoice, isStage, type ChoiceOption, type ChoiceStep, type Choices, type Lasting, type Line, type Narration, type Step, type Story, type StoryScene } from './types.ts';

export interface Relation {
  characterId: string;
  name: string;
  /** null before they meet. */
  label: string | null;
}

/** From these values on. Below zero the relation is negative. */
export const FRIENDLY = 3;
export const CLOSE = 8;

/** What a character begins with in this game, and the sum of sentiments of the answers given to them. */
export function relationValue(story: Story, choices: Choices, characterId: string, lasting: Lasting = {}): number {
  let value = startOf(story, characterId, lasting);
  for (const { steps } of Object.values(story.scenes)) {
    for (const step of steps) {
      if (isChoice(step) && step.character === characterId) value += findChosen(step, choices)?.sentiment ?? 0;
    }
  }
  return value;
}

/** The story's value, or for a lasting character the one carried over from earlier games. */
export function startOf({ characters }: Story, characterId: string, lasting: Lasting = {}): number {
  const character = characters[characterId];
  return (character?.lasting ? lasting[characterId] : undefined) ?? character?.relation ?? 0;
}

/** What the lasting characters think of her now: the next game begins with it. */
export const lastingRelations = (story: Story, choices: Choices, lasting: Lasting = {}): Record<string, number> =>
  Object.fromEntries(Object.entries(story.characters).filter(([, character]) => character.lasting).map(([id]) => [id, relationValue(story, choices, id, lasting)]));

/** The answers she may give now: one with a requirement only when the Relation has reached it. */
export function shownOptions(story: Story, choices: Choices, { character, options }: ChoiceStep, lasting: Lasting = {}): ChoiceOption[] {
  const value = relationValue(story, choices, character, lasting);
  return options.filter(({ requirement }) => requirement === undefined || value >= requirement);
}

/** Told instead of a scene while the Relation is too low for it, unless the scene says what the character answers. */
export const REFUSAL = 'Lomdi czuje, że nie powinna teraz zaczynać rozmowy, i przechodzi obojętnie.';

/** What happens instead of the scene, or null when its requirement is met. */
export function refusal(story: Story, choices: Choices, { requirement }: StoryScene, lasting: Lasting = {}): Line | Narration | null {
  if (!requirement || relationValue(story, choices, requirement.character, lasting) >= requirement.relation) return null;
  return requirement.refusal === undefined ? { narration: REFUSAL } : { speaker: requirement.character, text: requirement.refusal };
}

export function relationLabel(value: number): string {
  if (value < 0) return 'Negatywna';
  if (value < FRIENDLY) return 'Neutralna';
  return value < CLOSE ? 'Życzliwa' : 'Bliska';
}

/** Good enough for a favour; favours never block anything. */
export const likesHer = (story: Story, choices: Choices, characterId: string, lasting: Lasting = {}): boolean =>
  relationValue(story, choices, characterId, lasting) >= FRIENDLY;

/** How many of those with a relation like the heroine. */
export const friendsOf = ({ characters }: Story, likes: (characterId: string) => boolean): number =>
  Object.entries(characters).filter(([id, { relation }]) => relation !== undefined && likes(id)).length;

/** Whether the answers have turned someone against her; not who disliked her from the beginning. */
export const hasOffended = (story: Story, choices: Choices): boolean =>
  Object.entries(story.characters).some(([id, { relation = -1 }]) => relation >= 0 && relationValue(story, choices, id) < 0);

/** Characters seen in colour again. */
export function coloredCharacters({ characters }: Story, seen: (sceneId: string) => boolean): Set<string> {
  return new Set(Object.entries(characters).flatMap(([id, { regains }]) => (regains !== undefined && seen(regains) ? [id] : [])));
}

/** The heroine and the world are in colour for good: a seen scene or a given answer had a recolor. */
export function worldInColor({ scenes }: Story, choices: Choices, seen: (sceneId: string) => boolean): boolean {
  const recolors = (steps: readonly Step[]): boolean => steps.some((step) => isStage(step) && step.stage === 'recolor');
  return Object.entries(scenes).some(
    ([id, { steps }]) => (seen(id) && recolors(steps)) || steps.some((step) => isChoice(step) && recolors(findChosen(step, choices)?.reply ?? [])),
  );
}

/** Relations in words; a character is known after the first seen scene with them. */
export function relations(story: Story, choices: Choices, seen: readonly string[], lasting: Lasting = {}): Relation[] {
  const met = new Set<string>();
  for (const id of seen) {
    for (const step of story.scenes[id]?.steps ?? []) {
      if ('speaker' in step) met.add(step.speaker);
      else if (isChoice(step)) met.add(step.character);
    }
  }
  return Object.entries(story.characters)
    .filter(([, { relation }]) => relation !== undefined)
    .map(([characterId, { name }]) => ({
      characterId,
      name,
      label: met.has(characterId) ? relationLabel(relationValue(story, choices, characterId, lasting)) : null,
    }));
}

import { findChosen } from './runner.ts';
import { choiceCharacters, isChoice, isStage, type Character, type ChoiceOption, type ChoiceStep, type Choices, type Lasting, type Line, type Narration, type Sentiment, type Step, type Story, type StoryScene } from './types.ts';

export interface Relation {
  characterId: string;
  name: string;
  /** null before they meet. */
  label: string | null;
}

/** From these values on. Below zero the relation is negative. */
export const FRIENDLY = 3;
export const CLOSE = 8;

/** The character whose Relation it is: another name of the same person shares it, see Character.sameAs. */
export const relationOwner = ({ characters }: Pick<Story, 'characters'>, characterId: string): string => characters[characterId]?.sameAs ?? characterId;

/** Whether the answer to this choice changes the Relation of the character. */
export const concerns = (story: Pick<Story, 'characters'>, step: ChoiceStep, characterId: string): boolean => {
  const owner = relationOwner(story, characterId);
  return choiceCharacters(step).some((one) => relationOwner(story, one) === owner);
};

/** What a character begins with in this game, and the sum of sentiments of the answers given to them. */
export function relationValue(story: Story, choices: Choices, characterId: string, lasting: Lasting = {}): number {
  const owner = relationOwner(story, characterId);
  let value = startOf(story, owner, lasting);
  for (const { steps } of Object.values(story.scenes)) {
    for (const step of steps) {
      if (isChoice(step) && concerns(story, step, owner)) value += findChosen(step, choices)?.sentiment ?? 0;
    }
  }
  return value;
}

/**
 * Every answer given to the character had this sentiment, and there was at least one. A choice never seen does not
 * count either way. With `scenes`, only choices of those scenes, e.g. of one chapter.
 */
export function allAnswered(story: Story, choices: Choices, characterId: string, sentiment: number, scenes?: ReadonlySet<string>): boolean {
  let given = 0;
  for (const [id, { steps }] of Object.entries(story.scenes)) {
    if (scenes && !scenes.has(id)) continue;
    for (const step of steps) {
      if (!isChoice(step) || !concerns(story, step, characterId)) continue;
      const chosen = findChosen(step, choices);
      if (!chosen) continue;
      if (chosen.sentiment !== sentiment) return false;
      given++;
    }
  }
  return given > 0;
}

/** Scenes of a chapter of the chronicle, by its index. */
export const chapterScenes = ({ chapters = [] }: Pick<Story, 'chapters'>, index: number): Set<string> =>
  new Set(chapters[index]?.sections.flatMap(({ scenes }) => scenes) ?? []);

/** Whether they go by their alias now: from its `after` scene, e.g. the mask put on, until its `until` scene. */
export const underAlias = ({ alias }: Character, seen: (sceneId: string) => boolean): boolean =>
  alias !== undefined && (alias.after === undefined || seen(alias.after)) && !seen(alias.until);

/** The name the heroine knows them by now: an alias between its scenes. */
export function nameOf({ characters }: Pick<Story, 'characters'>, characterId: string, seen: (sceneId: string) => boolean): string {
  const character = characters[characterId];
  if (!character) return characterId;
  return underAlias(character, seen) ? character.alias!.name : character.name;
}

/**
 * What had been seen when this scene happens: a scene later in the story does not count, even when it was seen in an
 * earlier game or before a level was replayed, so that names and looks in the scene are those of its time.
 * Scenes outside the chronicle's order (topics, tutorials) keep counting as seen.
 */
export function seenBefore({ chapters = [] }: Pick<Story, 'chapters'>, sceneId: string | undefined, seen: (sceneId: string) => boolean): (other: string) => boolean {
  const order = chapters.flatMap(({ sections }) => sections.flatMap(({ scenes }) => scenes));
  const at = sceneId === undefined ? -1 : order.indexOf(sceneId);
  if (at < 0) return seen;
  return (other) => {
    const when = order.indexOf(other);
    return seen(other) && (when < 0 || when < at);
  };
}

/** Their look now, e.g. `mask`: the last of their looks whose scene has been seen; none when missing. */
export function lookOf({ characters }: Pick<Story, 'characters'>, characterId: string, seen: (sceneId: string) => boolean): string | undefined {
  return characters[characterId]?.looks?.find(({ after }) => after !== undefined && seen(after))?.look;
}

/** The look after this one, when the mask falls in the middle of a scene: `looks` lists the latest first. */
export function unmaskedLook({ characters }: Pick<Story, 'characters'>, characterId: string, look: string | undefined): string | undefined {
  const looks = characters[characterId]?.looks ?? [];
  const at = looks.findIndex((one) => one.look === look);
  return at > 0 ? looks[at - 1]!.look : look;
}

/** What the dialogue says when an answer is remembered, e.g. „Izabela długo to zapamięta”. */
export function rememberNote(names: readonly string[], sentiment: Sentiment): string {
  const who = names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} i ${names.at(-1)}`;
  const how = sentiment >= 2 ? ' dobrze' : sentiment <= -2 ? ' długo' : '';
  return `${who}${how} to zapamięta${names.length > 1 ? 'ją' : ''}`;
}

/** The story's value, or for a lasting character the one carried over from earlier games. */
export function startOf({ characters }: Story, characterId: string, lasting: Lasting = {}): number {
  const character = characters[characterId];
  return (character?.lasting ? lasting[characterId] : undefined) ?? character?.relation ?? 0;
}

/** What the lasting characters think of her now: the next game begins with it. */
export const lastingRelations = (story: Story, choices: Choices, lasting: Lasting = {}): Record<string, number> =>
  Object.fromEntries(Object.entries(story.characters).filter(([, character]) => character.lasting).map(([id]) => [id, relationValue(story, choices, id, lasting)]));

/** The answers she may give now: one with a requirement only when the Relation has reached it, one with requirementMax only while it has not gone past it. */
export function shownOptions(story: Story, choices: Choices, step: ChoiceStep, lasting: Lasting = {}): ChoiceOption[] {
  // With several characters each of them must be close enough, or cold enough.
  const values = choiceCharacters(step).map((character) => relationValue(story, choices, character, lasting));
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return step.options.filter(({ requirement, requirementMax }) => (requirement === undefined || low >= requirement) && (requirementMax === undefined || high <= requirementMax));
}

/** Whether the answer is shown while the Relation is at this value. */
export const visibleAt = ({ requirement, requirementMax }: ChoiceOption, value: number): boolean =>
  (requirement === undefined || value >= requirement) && (requirementMax === undefined || value <= requirementMax);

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
export const friendsOf = ({ characters }: Story, likes: (characterId: string) => boolean, among?: ReadonlySet<string>): number =>
  Object.entries(characters).filter(([id, { relation }]) => relation !== undefined && (!among || among.has(id)) && likes(id)).length;

/** The chapter of the chronicle that tells this scene, or -1. */
export const chapterOfScene = ({ chapters = [] }: Pick<Story, 'chapters'>, sceneId: string): number =>
  chapters.findIndex(({ sections }) => sections.some(({ scenes }) => scenes.includes(sceneId)));

/** Those with a Relation who speak or are answered in these scenes: the friends a chapter can make. */
export function castOf(story: Story, scenes: ReadonlySet<string>): Set<string> {
  const cast = new Set<string>();
  const add = (id: string): void => {
    const owner = relationOwner(story, id);
    if (story.characters[owner]?.relation !== undefined) cast.add(owner);
  };
  const walk = (steps: readonly Step[]): void => {
    for (const step of steps) {
      if ('choice' in step) {
        choiceCharacters(step).forEach(add);
        for (const { reply } of step.options) walk(reply);
      } else if ('speaker' in step) add(step.speaker);
    }
  };
  for (const id of scenes) walk(story.scenes[id]?.steps ?? []);
  return cast;
}

/** Whether the answers have turned someone against her; not who disliked her from the beginning. */
export const hasOffended = (story: Story, choices: Choices): boolean =>
  Object.entries(story.characters).some(([id, { relation = -1 }]) => relation >= 0 && relationValue(story, choices, id) < 0);

/** Characters seen in colour again. */
export function coloredCharacters({ characters }: Story, seen: (sceneId: string) => boolean): Set<string> {
  return new Set(Object.entries(characters).flatMap(([id, { regains }]) => (regains !== undefined && seen(regains) ? [id] : [])));
}

/** Characters whose scene of regaining colours is still to come: they stay grey until it plays. */
export function greyCharacters({ characters }: Story, seen: (sceneId: string) => boolean): Set<string> {
  return new Set(Object.entries(characters).flatMap(([id, { regains }]) => (regains !== undefined && !seen(regains) ? [id] : [])));
}

/** The world is in colour for good: a seen scene or a given answer had a recolor. A level may be in colour by itself, see Level.inColor. */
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
      if ('speaker' in step) met.add(relationOwner(story, step.speaker));
      else if (isChoice(step)) for (const character of choiceCharacters(step)) met.add(relationOwner(story, character));
    }
  }
  const seenSet = new Set(seen);
  return Object.entries(story.characters)
    .filter(([, { relation }]) => relation !== undefined)
    .map(([characterId]) => ({
      characterId,
      name: nameOf(story, characterId, (id) => seenSet.has(id)),
      label: met.has(characterId) ? relationLabel(relationValue(story, choices, characterId, lasting)) : null,
    }));
}

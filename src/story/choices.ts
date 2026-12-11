import { scenePages } from './pages.ts';
import { isChoice, type ChoiceStep, type Story } from './types.ts';

export interface StoryChoice {
  sceneId: string;
  /** The section of the chronicle, e.g. Bazar; empty for scenes in no section. */
  section: string;
  step: ChoiceStep;
}

/** Every choice of the story, in the order of the chronicle. */
export function storyChoices(story: Pick<Story, 'chapters' | 'scenes'>): StoryChoice[] {
  return scenePages(story).flatMap(({ section, scenes }) =>
    scenes.flatMap((sceneId) => (story.scenes[sceneId]?.steps ?? []).filter(isChoice).map((step) => ({ sceneId, section, step }))),
  );
}

/** Answers known from every game, out of all there are in the scenes shown. */
export function answersKnown(
  story: Pick<Story, 'chapters' | 'scenes'>,
  known: (choice: string) => ReadonlySet<string>,
  shown: (sceneId: string) => boolean = () => true,
): { have: number; need: number } {
  let have = 0;
  let need = 0;
  for (const { sceneId, step } of storyChoices(story)) {
    if (!shown(sceneId)) continue;
    const answers = known(step.choice);
    need += step.options.length;
    have += step.options.filter(({ id }) => answers.has(id)).length;
  }
  return { have, need };
}

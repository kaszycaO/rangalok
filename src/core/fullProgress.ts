// Run by tools/full-progress.ts under Node too: imports name their files.
import { ACHIEVEMENT_IDS } from './achievements.ts';
import { ROOM_ITEMS } from '../room/catalog.ts';
import type { Chapter } from '../level/types.ts';
import type { RoomData } from '../room/store.ts';
import type { SaveData } from './save.ts';
import { isChoice, type Choices, type Story, type StoryScene } from '../story/types.ts';

const LIVES = 9;
const BRUSHES = 999;

/** The kindest answer to every choice of the scene. */
function kindestChoices({ steps }: StoryScene): Choices {
  const choices: Choices = {};
  for (const step of steps) {
    if (!isChoice(step)) continue;
    const best = step.options.reduce((kindest, option) => (option.sentiment > kindest.sentiment ? option : kindest));
    choices[step.choice] = best.id;
  }
  return choices;
}

/**
 * The account state of a player who has seen it all: every level done and open in the level list, every scene seen,
 * the whole chronicle, every achievement and every room item. For testing levels after changes.
 */
export function fullProgress(chapters: readonly Chapter[], story: Story): Record<string, unknown> {
  const levels = chapters.flatMap(({ prologue, levels: ids }) => [...(prologue === undefined ? [] : [prologue]), ...ids]);
  const last = levels.at(-1);
  if (last === undefined) throw new Error('No levels in chapters.json');
  const sceneChoices = Object.fromEntries(Object.entries(story.scenes).map(([id, scene]) => [id, kindestChoices(scene)]));
  const books = Object.keys(story.books ?? {});
  const save: SaveData = {
    version: 1,
    mode: 'easy',
    levelId: last,
    checkpointId: null,
    lives: LIVES,
    brushes: BRUSHES,
    hasGarlic: true,
    collected: {},
    completed: levels,
    scenes: [...Object.keys(story.scenes), ...books],
    traded: [],
    choices: Object.assign({}, ...Object.values(sceneChoices)) as Choices,
    flawless: true,
    offers: {},
    // Safed waits in every level, for testing her.
    commissions: [],
    served: [],
    defeated: {},
    spareLost: false,
  };
  const room: RoomData = { owned: [...ROOM_ITEMS.keys()], placed: [], wallpaper: null, flooring: null };
  return {
    save,
    chronicle: { scenes: sceneChoices, books, recipes: Object.keys(story.recipes ?? {}) },
    achievements: ACHIEVEMENT_IDS,
    room,
  };
}

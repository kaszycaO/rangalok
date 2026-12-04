/** Prints the account state of a player who has seen it all, for server/tester.ts: see the README. */
import { fullProgress } from '../src/core/fullProgress.ts';
import type { ChapterList } from '../src/level/types.ts';
import { PUBLIC_DIR, readJson, readStory } from './lib.ts';

const { chapters } = readJson(`${PUBLIC_DIR}levels/chapters.json`) as ChapterList;
console.log(JSON.stringify(fullProgress(chapters, readStory())));

import type { Level } from '../level/types.ts';
import { scenePages } from './pages.ts';
import type { Story } from './types.ts';

/** Where a book lies: in which level, and whether behind a Portal. */
export interface BookPlace {
  levelId: string;
  hiddenRoom: boolean;
}

/** Every book lying in a level, with its place. */
export function bookPlaces(levels: Iterable<Level>): Map<string, BookPlace> {
  const places = new Map<string, BookPlace>();
  for (const level of levels) {
    for (const [index, area] of [level.main, ...level.hiddenRooms].entries()) {
      for (const object of area.objects) {
        if (object.type === 'book' && !places.has(object.bookId)) places.set(object.bookId, { levelId: level.id, hiddenRoom: index > 0 });
      }
    }
  }
  return places;
}

/** What the chronicle may show of the story while Poziomy w przygotowaniu wait. */
export interface Released {
  /** A section of the chronicle, named like its level. */
  section(title: string): boolean;
  scene(id: string): boolean;
  /** Only a book lying in a released level; an admin sees every one. */
  book(id: string): boolean;
}

/** Everything of the Poziomy w przygotowaniu stays out of the chronicle: sections, scenes and books. */
export function releasedStory(story: Pick<Story, 'chapters' | 'scenes'>, levels: Iterable<Level>, upcoming: ReadonlySet<string>, everything = false): Released {
  const all = [...levels];
  const hiddenSections = new Set(all.filter(({ id }) => upcoming.has(id)).map(({ name }) => name));
  const hiddenScenes = new Set(scenePages(story).flatMap(({ section, scenes }) => (hiddenSections.has(section) ? scenes : [])));
  const places = bookPlaces(all);
  return {
    section: (title) => !hiddenSections.has(title),
    scene: (id) => !hiddenScenes.has(id),
    book: (id) => {
      const place = places.get(id);
      return everything || (place !== undefined && !upcoming.has(place.levelId));
    },
  };
}

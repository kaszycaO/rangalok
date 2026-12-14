import type { Level } from '../level/types';
import type { Story } from './types';

/**
 * Scenes of the boss fights, also those met in a boss's level: after a death in Real mode they play again.
 * Also the entrance and the flight of every mini-boss: she fights at every meeting.
 */
export function bossScenes({ boss, bosses }: Pick<Story, 'boss' | 'bosses'>, levels: Iterable<Level>): Set<string> {
  const ids = new Set<string>();
  for (const one of bosses ?? (boss ? [boss] : [])) {
    for (const { scenes } of one.phases) for (const id of scenes) ids.add(id);
    ids.add(one.finale.grand).add(one.finale.modest);
  }
  for (const { main, hiddenRooms } of levels) {
    for (const { objects } of [main, ...hiddenRooms]) {
      for (const object of objects) {
        if (object.type !== 'arena') continue;
        for (const id of [object.introScene, object.fleeScene]) if (id !== '') ids.add(id);
      }
    }
    if (!main.objects.some(({ type }) => type === 'boss')) continue;
    for (const { objects } of [main, ...hiddenRooms]) {
      for (const object of objects) if ((object.type === 'trigger' || object.type === 'npc') && object.sceneId !== '') ids.add(object.sceneId);
    }
  }
  return ids;
}

/** Scenes the objects of this level play: its triggers and its characters' conversations. */
export function levelScenes({ main, hiddenRooms }: Pick<Level, 'main' | 'hiddenRooms'>): Set<string> {
  const ids = new Set<string>();
  for (const { objects } of [main, ...hiddenRooms]) {
    for (const object of objects) {
      if (object.type === 'trigger' || object.type === 'npc') {
        if (object.sceneId !== '') ids.add(object.sceneId);
        if (object.type === 'npc') for (const { sceneId } of object.topics ?? []) ids.add(sceneId);
      }
    }
  }
  return ids;
}

/** Scenes of this level that finish it or the game: without them it cannot be left, so they play every time. */
export function endingScenes({ scenes }: Pick<Story, 'scenes'>, level: Pick<Level, 'main' | 'hiddenRooms'>): Set<string> {
  return new Set([...levelScenes(level)].filter((id) => scenes[id]?.ends === true || scenes[id]?.over === true));
}

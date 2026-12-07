import type { Level } from '../level/types';
import type { Story } from './types';

/** Scenes of the boss fights, also those met in a boss's level: after a death in Real mode they play again. */
export function bossScenes({ boss, bosses }: Pick<Story, 'boss' | 'bosses'>, levels: Iterable<Level>): Set<string> {
  const ids = new Set<string>();
  for (const one of bosses ?? (boss ? [boss] : [])) {
    for (const { scenes } of one.phases) for (const id of scenes) ids.add(id);
    ids.add(one.finale.grand).add(one.finale.modest);
  }
  for (const { main, hiddenRooms } of levels) {
    if (!main.objects.some(({ type }) => type === 'boss')) continue;
    for (const { objects } of [main, ...hiddenRooms]) {
      for (const object of objects) if ((object.type === 'trigger' || object.type === 'npc') && object.sceneId !== '') ids.add(object.sceneId);
    }
  }
  return ids;
}

import type { AchievementId } from '../core/achievements';
import { FALE_REWARDS, furnishing } from '../room/catalog';
import { SIEGE_PAINTINGS } from '../room/paintings';
import { characterItem, READY_IDS, readyOf } from '../sim/looks';
import type { FaleFeat, FaleStats } from '../sim/ranking';

/** Revives in all matches together for Anioł stróż (§15.2). */
export const ANGEL_REVIVES = 50;

/** The Osiągnięcie each feat of one match proves (§15.2). */
export const FEAT_ACHIEVEMENT: Record<FaleFeat, AchievementId> = {
  legendary: 'faleGambler',
  ghostRevive: 'faleHand',
  blanks: 'faleCanvas',
  onions: 'faleEdge',
  cursed: 'faleCursed',
  fullTeam: 'faleFour',
  allZones: 'faleZones',
  closedZones: 'faleClosed',
};

/** The highest Fala beaten in any team. */
export const bestWave = (stats: FaleStats): number => Math.max(0, ...Object.values(stats.best));

/** Osiągnięcia of Fale her statistics prove. */
export function faleAchievements(stats: FaleStats): AchievementId[] {
  const best = bestWave(stats);
  const ids: AchievementId[] = stats.feats.map((feat) => FEAT_ACHIEVEMENT[feat]);
  if (best >= 5) ids.push('faleShift');
  if (best >= 20) ids.push('faleGuard');
  if ((stats.best['1'] ?? 0) >= 15) ids.push('faleWolf');
  if (stats.revives >= ANGEL_REVIVES) ids.push('faleAngel');
  return ids;
}

export interface Reward {
  /** Stored in the account's room. */
  item: string;
  title: string;
}

/** Kamienie milowe other than characters and the Obrazy of Oblężenie (§15.1). */
const MILESTONE_THINGS: readonly { wave: number; item: string }[] = [{ wave: 25, item: FALE_REWARDS[0]!.id }];

/**
 * What she has earned in Fale and has not got yet (§15.1): the characters and things of the Fale she has beaten,
 * and an Obraz of Oblężenie for every match that beat Fala 15, while the pool lasts. They belong to the account,
 * like the Pokój, and outlive a Nowa gra.
 */
export function faleRewards(stats: FaleStats, owns: (item: string) => boolean, seen: (sceneId: string) => boolean): Reward[] {
  const best = bestWave(stats);
  const rewards: Reward[] = [];
  for (const id of READY_IDS) {
    const unlock = readyOf(id).unlock;
    if (unlock.kind !== 'milestone' || best < unlock.wave) continue;
    // Not a word of a face she has not seen yet in the story.
    const hidden = unlock.after !== undefined && !seen(unlock.after);
    rewards.push({ item: characterItem(id), title: hidden ? 'Postać, która czeka na swoją Scenkę' : `Postać: ${readyOf(id).name}` });
  }
  for (const { wave, item } of MILESTONE_THINGS) if (best >= wave) rewards.push({ item, title: furnishing(item)?.title ?? item });
  const paintings = SIEGE_PAINTINGS.filter(({ id }) => owns(id)).length;
  const missing = SIEGE_PAINTINGS.filter(({ id }) => !owns(id));
  rewards.push(...missing.slice(0, Math.max(0, Math.min(stats.sieges, SIEGE_PAINTINGS.length) - paintings)).map(({ id, title }) => ({ item: id, title: `Obraz: ${title}` })));
  return rewards.filter(({ item }) => !owns(item));
}

import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../src/core/achievements';
import { unlockedCharacters } from '../src/fale/characters';
import { faleAchievements, faleRewards } from '../src/fale/rewards';
import { ROOM_ITEMS } from '../src/room/catalog';
import { SIEGE_PAINTINGS } from '../src/room/paintings';
import { characterItem, UNMASK_SCENE } from '../src/sim/looks';
import type { FaleStats } from '../src/sim/ranking';

const stats = (extra: Partial<FaleStats> = {}): FaleStats => ({ matches: 1, kills: 0, revives: 0, downs: 0, best: {}, favourite: null, feats: [], classes: [], sieges: 0, ...extra });
const items = (rewards: { item: string }[]): string[] => rewards.map(({ item }) => item);

describe('Kamienie milowe of Fale (§15.1)', () => {
  it('gives each reward of the Fale beaten once', () => {
    const none = (): boolean => false;
    expect(faleRewards(stats({ best: { 2: 9 } }), none, none)).toEqual([]);
    expect(items(faleRewards(stats({ best: { 2: 10 } }), none, none))).toEqual([characterItem('bazaarLomdi')]);
    expect(items(faleRewards(stats({ best: { 1: 4, 3: 30 } }), none, none))).toEqual([characterItem('bazaarLomdi'), characterItem('trytytka'), characterItem('trytytkaBare'), 'garlic-wreath']);
    const owned = new Set([characterItem('bazaarLomdi'), 'garlic-wreath']);
    expect(items(faleRewards(stats({ best: { 1: 25 } }), (id) => owned.has(id), none))).toEqual([characterItem('trytytka')]);
    for (const id of ['garlic-wreath', ...SIEGE_PAINTINGS.map(({ id }) => id)]) expect(ROOM_ITEMS.has(id)).toBe(true);
  });

  it('gives an Obraz of Oblężenie for every match past Fala 15 while the pool lasts', () => {
    const owned = new Set<string>();
    const claim = (sieges: number): string[] => {
      const got = items(faleRewards(stats({ best: { 1: 16 }, sieges }), (id) => owned.has(id), () => false)).filter((id) => id.startsWith('painting-'));
      for (const id of got) owned.add(id);
      return got;
    };
    expect(claim(1)).toHaveLength(1);
    expect(claim(1)).toHaveLength(0);
    expect(claim(3)).toHaveLength(2);
    expect(claim(99)).toHaveLength(SIEGE_PAINTINGS.length - 3);
    expect(claim(100)).toHaveLength(0);
  });

  it('keeps the face of Trytytka hidden until her mask has fallen in the story', () => {
    const owns = (id: string): boolean => id === characterItem('trytytkaBare');
    const story = { scenes: {} };
    expect(unlockedCharacters(story, () => false, owns).has('trytytkaBare')).toBe(false);
    expect(unlockedCharacters(story, (id) => id === UNMASK_SCENE, owns).has('trytytkaBare')).toBe(true);
    const [reward] = faleRewards(stats({ best: { 4: 30 } }), (id) => id !== characterItem('trytytkaBare'), () => false);
    expect(reward!.title).not.toContain('Trytytka');
  });
});

describe('Osiągnięcia of Fale (§15.2)', () => {
  it('reads them from the statistics of the account', () => {
    expect(faleAchievements(stats())).toEqual([]);
    expect(faleAchievements(stats({ best: { 2: 20 }, revives: 50, feats: ['legendary', 'closedZones'] })).sort()).toEqual(['faleAngel', 'faleClosed', 'faleGambler', 'faleGuard', 'faleShift']);
    expect(faleAchievements(stats({ best: { 1: 15 } })).sort()).toEqual(['faleShift', 'faleWolf']);
    expect(faleAchievements(stats({ best: { 2: 15 } }))).not.toContain('faleWolf');
    expect(Object.entries(ACHIEVEMENTS).filter(([id, one]) => 'fale' in one && id.startsWith('fale'))).toHaveLength(12);
  });
});

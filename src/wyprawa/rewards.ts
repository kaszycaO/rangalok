/** What a Wyprawa gives her account for good (docs/Wyprawa-multiplayer.md): Osiągnięcia and characters. */
import { achievement, type AchievementId } from '../core/achievements';
import type { Reward } from '../fale/rewards';
import type { RunFeat, RunStats } from '../sim/expedition/records';
import { CLASS_NAMES, type EarnedClass } from '../sim/classes';
import { characterItem, READY_IDS, readyOf } from '../sim/looks';

/** The Osiągnięcie each feat proves; `taxman` gives only a character. */
const FEAT_ACHIEVEMENT: Partial<Record<RunFeat, AchievementId>> = {
  firstLand: 'runFirst',
  audience: 'runAudience',
  solo: 'runSolo',
  secondLap: 'runLap',
  taxReturn: 'runTax',
  cursed: 'runCursed',
  express: 'runExpress',
  collection: 'runCollector',
};

export const runAchievements = (feats: readonly RunFeat[]): AchievementId[] => feats.flatMap((feat) => FEAT_ACHIEVEMENT[feat] ?? []);

/** Characters her feats give her; they are kept in the account's room. */
const charactersFor = (feats: readonly RunFeat[]) => READY_IDS.filter((id) => {
  const { unlock } = readyOf(id);
  return unlock.kind === 'wyprawa' && feats.includes(unlock.feat);
});

export const runRewards = ({ feats }: Pick<RunStats, 'feats'>, owns: (item: string) => boolean): Reward[] =>
  charactersFor(feats)
    .map((id) => ({ item: characterItem(id), title: `Postać: ${readyOf(id).name}` }))
    .filter(({ item }) => !owns(item));

export interface RewardLine {
  kind: 'milestone' | 'feat';
  caption: string;
  title: string;
  hint?: string;
}

/** For the summary: what this Wyprawa has proven, and the Klasy new to her. */
export function rewardLines(feats: readonly RunFeat[], classes: readonly EarnedClass[] = []): RewardLine[] {
  return [
    ...classes.map((id): RewardLine => ({ kind: 'feat', caption: 'NOWA KLASA', title: CLASS_NAMES[id], hint: 'Wybierzesz ją w Poczekalni.' })),
    ...charactersFor(feats).map((id): RewardLine => ({ kind: 'milestone', caption: 'NOWA POSTAĆ', title: readyOf(id).name })),
    ...runAchievements(feats).map((id): RewardLine => {
      const { title, hint } = achievement(id);
      return { kind: 'feat', caption: 'OSIĄGNIĘCIE', title, hint };
    }),
  ];
}

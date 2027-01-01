/** A picture for each group of Osiągnięcia: what they are about, told at a glance (menu, Konto). */
import type { UiIcon } from '../fale/ui';
import type { AchievementId } from './achievements';

const GROUPS = {
  /** What she says to others. */
  hello: ['refusal', 'balance', 'burnout', 'friends', 'critic', 'paths'],
  'emote-broken': ['brokenHeart'],
  book: ['books'],
  'up-warmSoup': ['recipes'],
  brush: ['brushes', 'colorsI', 'colorsII', 'modestHoli', 'grandHoli'],
  'up-diya': ['lampsI', 'lampsII', 'modestDiwali', 'grandDiwali'],
  heart: ['flawless', 'firstTerm', 'classic', 'reality', 'realist'],
  vampire: ['combo', 'breath'],
  help: ['rescuer', 'nobodyLeft', 'faleAngel', 'faleHand'],
  crown: ['faleShift', 'faleGuard', 'faleWolf', 'faleFour', 'faleZones', 'faleClosed', 'faleEdge'],
  canvas: ['faleGambler', 'faleCanvas'],
  'up-fragile': ['faleCursed', 'runCursed'],
  gate: ['runFirst', 'runAudience', 'runSolo', 'runLap', 'runTax', 'runExpress', 'runCollector'],
} as const satisfies Partial<Record<UiIcon, readonly AchievementId[]>>;

const ICON_OF = new Map<AchievementId, UiIcon>(Object.entries(GROUPS).flatMap(([icon, ids]) => ids.map((id) => [id, icon as UiIcon] as const)));
export const achievementIcon = (id: AchievementId): UiIcon => ICON_OF.get(id) ?? 'check';
/** Those no group has, for the tests. */
export const withoutIcon = (ids: readonly AchievementId[]): AchievementId[] => ids.filter((id) => !ICON_OF.has(id));

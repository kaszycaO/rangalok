import { expect, it } from 'vitest';
import { withoutIcon } from '../src/core/achievementIcons';
import { ACHIEVEMENT_IDS } from '../src/core/achievements';

it('every Osiągnięcie has the picture of a group', () => {
  expect(withoutIcon(ACHIEVEMENT_IDS)).toEqual([]);
});

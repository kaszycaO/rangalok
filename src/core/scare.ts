import { BREATH } from '../config/gameplay';
import type { Box } from './box';

/** Whether a vampire standing here sees the breath begin: in front of her mouth and near enough. */
export function seesBreath(mouth: { x: number; y: number }, facing: -1 | 1, box: Box): boolean {
  const ahead = ((box.left + box.right) / 2 - mouth.x) * facing;
  const middle = (box.top + box.bottom) / 2;
  return ahead >= 0 && ahead <= BREATH.scare.x && Math.abs(middle - mouth.y) <= BREATH.scare.y;
}

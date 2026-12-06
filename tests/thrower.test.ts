import { describe, expect, it } from 'vitest';
import { CLERK_VAMPIRE } from '../src/config/gameplay';
import { Thrower } from '../src/core/thrower';

/** Times of the throws during the given time. */
function throws(sees: (time: number) => boolean, duration: number): number[] {
  const thrower = new Thrower(() => 0.5);
  const found: number[] = [];
  for (let time = 10; time <= duration; time += 10) if (thrower.update(10, sees(time))) found.push(time);
  return found;
}

describe('Thrower', () => {
  it('throws after a gesture, then rests', () => {
    const rest = (CLERK_VAMPIRE.rest[0] + CLERK_VAMPIRE.rest[1]) / 2;
    const first = CLERK_VAMPIRE.warningTime * 2;
    expect(throws(() => true, 8000)).toEqual([first, first + rest + CLERK_VAMPIRE.warningTime, first + 2 * (rest + CLERK_VAMPIRE.warningTime)].filter((time) => time <= 8000));
  });

  it('does not throw at someone it does not see', () => {
    expect(throws(() => false, 8000)).toEqual([]);
  });

  it('finishes a started gesture', () => {
    expect(throws((time) => time <= CLERK_VAMPIRE.warningTime + 10, 3000)).toHaveLength(1);
  });
});

import { expect, it } from 'vitest';
import { NewsQueue } from '../src/fale/newsQueue';

it('shows things picked up one at a time, her own first, and hurries while others wait', () => {
  const shown: (string | null)[] = [];
  const queue = new NewsQueue<string>((item) => shown.push(item));
  queue.add('a', false);
  queue.update(0);
  queue.add('b', false);
  queue.add('mine 1', true);
  queue.add('mine 2', true);
  queue.update(1399);
  expect(shown).toEqual(['a']);
  queue.update(1400);
  queue.update(2800);
  queue.update(4200);
  expect(shown).toEqual(['a', 'mine 1', 'mine 2', 'b']);
  queue.update(6900);
  expect(shown).toHaveLength(4);
  queue.update(7000);
  expect(shown.at(-1)).toBeNull();
  queue.add('c', false);
  queue.update(7010);
  expect(shown.at(-1)).toBe('c');
  queue.add('d', false);
  queue.clear();
  queue.update(20_000);
  expect(shown.slice(-2)).toEqual(['c', null]);
});

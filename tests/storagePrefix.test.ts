import { describe, expect, it } from 'vitest';
import { prefixedStorage, type KeyValueStorage } from '../src/ui/browser';

function memory(): KeyValueStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

describe('prefixedStorage', () => {
  it('leaves production keys as they are', () => {
    const local = memory();
    expect(prefixedStorage(local, '')).toBe(local);
  });

  it('keeps the test build apart from production on the same site', () => {
    const local = memory();
    local.setItem('garlic-girl:save', 'production');
    const test = prefixedStorage(local, 'garlic-test:');
    expect(test.getItem('garlic-girl:save')).toBeNull();
    test.setItem('garlic-girl:save', 'test');
    test.removeItem('garlic-girl:cloud');
    expect(local.items).toEqual(new Map([['garlic-girl:save', 'production'], ['garlic-test:garlic-girl:save', 'test']]));
  });
});

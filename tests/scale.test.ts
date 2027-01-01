import { expect, test } from 'vitest';
import { scaleFor } from '../src/ui/scale';

test('the menus grow with the monitor and never past what fits', () => {
  expect(scaleFor(1280, 720, 100)).toBe(1);
  expect(scaleFor(1440, 900, 100)).toBe(1);
  expect(scaleFor(1920, 1080, 100)).toBe(1.25);
  expect(scaleFor(2560, 1440, 100)).toBe(1.5);
  expect(scaleFor(3840, 2160, 100)).toBe(2);
  for (const [width, height] of [[1024, 600], [1440, 900], [1920, 1080], [3440, 1440], [3840, 2160]] as const) {
    for (const size of [80, 100, 150]) {
      const scale = scaleFor(width, height, size);
      if (scale <= 1) continue;
      expect(width / scale).toBeGreaterThanOrEqual(1275);
      expect(height / scale).toBeGreaterThanOrEqual(715);
    }
  }
});

test('a phone keeps the layout of its own whatever the setting', () => {
  for (const size of [80, 150]) {
    expect(scaleFor(844, 390, size)).toBe(1);
    expect(scaleFor(390, 844, size)).toBe(1);
  }
});

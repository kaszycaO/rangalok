import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { COLORS } from '../src/ui/colors';

const style = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8');

test('the colours of Phaser are those of the styles', () => {
  const ofStyle = Object.fromEntries([...style.matchAll(/--([a-z0-9-]+): (#[0-9a-f]{6});/g)].map(([, name, color]) => [name!.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase()), color]));
  expect(ofStyle).toEqual(COLORS);
});

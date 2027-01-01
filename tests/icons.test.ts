import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RUN_ELITE_IDS } from '../src/sim/expedition/foes';
import { UPGRADE_IDS } from '../src/sim/upgrades';
import { ELITE_COLORS, UI_ICONS } from '../src/fale/ui';

const file = (name: string): URL => new URL(`../public/assets/ui/${name}.png`, import.meta.url);

describe('icons of the Multiplayer', () => {
  it('are all drawn', () => {
    expect(UI_ICONS.filter((name) => !existsSync(file(name)))).toEqual([]);
  });

  it('are each listed once and look each another way', () => {
    const pictures = new Map<string, string>();
    for (const name of UI_ICONS) {
      const picture = createHash('sha1').update(readFileSync(file(name))).digest('hex');
      expect(pictures.get(picture), name).toBeUndefined();
      pictures.set(picture, name);
    }
  });

  it('show every Ulepszenie and every Elitarny', () => {
    expect(UPGRADE_IDS.every((id) => UI_ICONS.includes(`up-${id}`))).toBe(true);
    expect([...RUN_ELITE_IDS, 'smart' as const].every((id) => UI_ICONS.includes(`elite-${id}`) && ELITE_COLORS[id])).toBe(true);
    expect(new Set(Object.values(ELITE_COLORS)).size).toBe(Object.keys(ELITE_COLORS).length);
  });
});

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { EnemyType } from '../src/entities/Enemy';
import { DYBUK_LOOK, OBJECTS } from '../src/level/objects';
import { EYE_RED, EYES, eyesAt, blinks } from '../src/world/eyes';
import { PUBLIC_DIR, readJson } from '../tools/lib';
import { readPng } from './helpers/png';

interface Sheet {
  file: string;
  frameWidth: number;
  frameHeight: number;
}
const sheets = (readJson(`${PUBLIC_DIR}assets/manifest.json`) as { spritesheets: Record<string, Sheet> }).spritesheets;
const themes = new Set(
  readdirSync(`${PUBLIC_DIR}levels`)
    .filter((file) => file.endsWith('.json') && file !== 'chapters.json')
    .map((file) => (readJson(`${PUBLIC_DIR}levels/${file}`) as { theme?: string }).theme)
    .filter((theme) => theme !== undefined),
);
/** The sheet and its costumes: in a theme (AreaWorld.themed) and in colour. */
const costumes = (sprite: string): string[] =>
  [sprite, ...[...themes].map((theme) => `${sprite}-${theme}`)].flatMap((key) => [key, `${key}-color`]).filter((key) => key in sheets);

describe('eyes in the dark', () => {
  it('mirror with the sprite', () => {
    const eyes = EYES.vampire!(0);
    expect(eyesAt(eyes, 100, 50, 32, false).map(({ x, y }) => [x, y])).toEqual([[113, 57], [117, 57]]);
    expect(eyesAt(eyes, 100, 50, 32, true).map(({ x }) => x)).toEqual([117, 113]);
    expect(eyes.color).toBe(EYE_RED);
  });

  it('close for a moment now and then, not all at once', () => {
    expect(blinks(0, 0, 3600, 140)).toBe(true);
    expect(blinks(200, 0, 3600, 140)).toBe(false);
    expect(blinks(0, 0.5, 3600, 140)).toBe(false);
  });

  // A redrawn sheet must keep its eyes where the dark shows them, or have its line in EYES moved.
  for (const [type, eyesOf] of Object.entries(EYES) as [EnemyType, NonNullable<(typeof EYES)[EnemyType]>][]) {
    const sprite = type === 'dybuk' ? DYBUK_LOOK.sprite : OBJECTS[type].sprite!;
    for (const key of costumes(sprite)) {
      it(`are on the eyes of ${key}`, () => {
        const { file, frameWidth, frameHeight } = sheets[key]!;
        const png = readPng(readFileSync(`${PUBLIC_DIR}assets/${file}`));
        for (let frame = 0; frame < png.width / frameWidth; frame++) {
          for (const { x, y, width, height } of eyesAt(eyesOf(frame), frame * frameWidth, 0, frameWidth, false)) {
            for (let dy = 0; dy < height; dy++)
              for (let dx = 0; dx < width; dx++) {
                const [r, g, b, a] = png.pixel(x + dx, y + dy);
                expect(y + dy, `${key} frame ${frame}`).toBeLessThan(frameHeight);
                expect(a > 0 && r > 150 && r > b && (g < 90 || g > 180), `${key} frame ${frame} at ${x + dx - frame * frameWidth},${y + dy}: ${[r, g, b, a].join(',')}`).toBe(true);
              }
          }
        }
      });
    }
  }
});

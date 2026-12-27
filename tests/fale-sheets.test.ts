import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { AssetManifest } from '../src/core/assets';
import { READY_IDS, readySheet } from '../src/sim/looks';

const { spritesheets } = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as AssetManifest;

// tools/fale-sheets.mjs draws them; the Akcesorium goes over them frame by frame.
it.each(READY_IDS)('%s has a sheet on the frames of the Manekin', (id) => {
  const manekin = spritesheets['manekin']!;
  const { file, frameWidth, frameHeight, animations } = spritesheets[readySheet(id)]!;
  expect({ frameWidth, frameHeight, animations }).toEqual({ frameWidth: manekin.frameWidth, frameHeight: manekin.frameHeight, animations: manekin.animations });
  // The menus load it by this name.
  expect(file).toBe(`sprites/${readySheet(id)}.png`);
  const size = (path: string): number[] => {
    const png = readFileSync(`public/assets/${path}`);
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };
  expect(size(file)).toEqual(size(manekin.file));
});

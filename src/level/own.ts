import type { BlockSpec, TextureSpec } from '../core/assets.ts';
import type { Level, OwnBlock, OwnTexture } from './types.ts';

/**
 * Own Tekstury and Klocki: drawn in the editor and kept on the server (docs/adr/0005). A level carries those it uses
 * in `own` while it is tested or exported; `npm run level:import` makes them files of the game and takes them out.
 */

const TILE = 16;
/** A Tekstura is one row of 16 tiles, one for every set of exposed sides, like the built-in ones. */
export const TEXTURE_FRAMES = 16;
export const TEXTURE_SIZE = { width: TEXTURE_FRAMES * TILE, height: TILE } as const;
/** A Klocek has whole tiles, at most this many each way. */
export const BLOCK_MAX = 4;
/** Where own Tekstury go in the editor's catalog when they have no group of their own. */
export const OWN_GROUP = 'Własne';
const PNG = 'data:image/png;base64,';

/** Keys of their pictures in the game, apart from the sheets of the manifest. */
export const ownTextureKey = (id: string): string => `own-texture-${id}`;
export const ownBlockKey = (id: string): string => `own-block-${id}`;

/** Sheet names given to them by level:import, in the manifest. */
export const textureSheetName = (id: string): string => `texture-${id}`;
export const blockSheetName = (id: string): string => `block-${id}`;

/** The width and height written in a PNG data URL, or null when it is not one. */
export function pngSize(dataUrl: string): { width: number; height: number } | null {
  if (!dataUrl.startsWith(PNG)) return null;
  let text: string;
  try {
    text = atob(dataUrl.slice(PNG.length, PNG.length + 32));
  } catch {
    return null;
  }
  const byte = (index: number): number => text.charCodeAt(index);
  const word = (index: number): number => ((byte(index) << 24) | (byte(index + 1) << 16) | (byte(index + 2) << 8) | byte(index + 3)) >>> 0;
  if (text.length < 24 || word(0) !== 0x89504e47 || text.slice(12, 16) !== 'IHDR') return null;
  return { width: word(16), height: word(20) };
}

/** What is wrong with an own Tekstura, in Polish for the designer; empty when nothing. */
export function textureProblems(texture: OwnTexture, path: string): string[] {
  const errors: string[] = [];
  if (typeof texture.label !== 'string' || texture.label.trim() === '') errors.push(`${path}.label: wymagana nazwa.`);
  if (texture.group !== undefined && typeof texture.group !== 'string') errors.push(`${path}.group: wymagana nazwa grupy.`);
  if (texture.inset !== undefined && typeof texture.inset !== 'boolean') errors.push(`${path}.inset: wymagane true albo false.`);
  const size = typeof texture.image === 'string' ? pngSize(texture.image) : null;
  if (!size || size.width !== TEXTURE_SIZE.width || size.height !== TEXTURE_SIZE.height) {
    errors.push(`${path}.image: wymagany PNG ${TEXTURE_SIZE.width}×${TEXTURE_SIZE.height}.`);
  }
  return errors;
}

/** What is wrong with an own Klocek, in Polish for the designer; empty when nothing. */
export function blockProblems(block: OwnBlock, path: string): string[] {
  const errors: string[] = [];
  if (typeof block.label !== 'string' || block.label.trim() === '') errors.push(`${path}.label: wymagana nazwa.`);
  const whole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= BLOCK_MAX;
  if (!whole(block.width) || !whole(block.height)) {
    errors.push(`${path}: szerokość i wysokość od 1 do ${BLOCK_MAX} kratek.`);
    return errors;
  }
  const size = typeof block.image === 'string' ? pngSize(block.image) : null;
  if (!size || size.width !== block.width * TILE || size.height !== block.height * TILE) {
    errors.push(`${path}.image: wymagany PNG ${block.width * TILE}×${block.height * TILE}.`);
  }
  return errors;
}

/** Specs of the level's own Tekstury, to be used beside those of the manifest. */
export const ownTextureSpecs = ({ own }: Pick<Level, 'own'>): Record<string, TextureSpec> =>
  Object.fromEntries(
    Object.entries(own?.textures ?? {}).map(([id, { label, group, inset }]) => [id, { sheet: ownTextureKey(id), label, group: group ?? OWN_GROUP, ...(inset ? { inset } : {}) }]),
  );

/** Specs of the level's own Klocki, to be used beside those of the manifest. */
export const ownBlockSpecs = ({ own }: Pick<Level, 'own'>): Record<string, BlockSpec> =>
  Object.fromEntries(Object.entries(own?.blocks ?? {}).map(([id, { label, width, height }]) => [id, { sheet: ownBlockKey(id), label, width, height }]));

/** Klocek ids placed anywhere in the level. */
export const blocksUsed = (level: Pick<Level, 'main' | 'hiddenRooms'>): Set<string> =>
  new Set([level.main, ...level.hiddenRooms].flatMap(({ objects }) => objects.flatMap((object) => (object.type === 'block' ? [object.blockId] : []))));

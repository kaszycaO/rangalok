/**
 * Tekstury and Klocki drawn in the editor and kept on the server: everyone signed in may use them, only an admin may
 * change them (docs/adr/0005). The editor bakes those a level uses into its export; the game never asks for them here.
 */

export type OwnKind = 'texture' | 'block';

export const OWN_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TILE = 16;
/** A Tekstura: one row of 16 tiles, one for every set of exposed sides. */
const TEXTURE_SIZE = { width: 16 * TILE, height: TILE };
/** A Klocek: whole tiles, at most this many each way. */
export const BLOCK_MAX = 4;
const MAX_LABEL = 40;
const PNG = 'data:image/png;base64,';

export interface OwnSpec {
  label: string;
  /** Tekstura: its group in the catalog, and edges also against other textures (windows, doors). */
  group?: string;
  inset?: boolean;
  /** Klocek: its size in tiles. */
  width?: number;
  height?: number;
}

/** The width and height written in a PNG, or null when it is not one. */
export function pngSize(dataUrl: string): { width: number; height: number } | null {
  if (!dataUrl.startsWith(PNG)) return null;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(dataUrl.slice(PNG.length, PNG.length + 48), 'base64');
  } catch {
    return null;
  }
  // The signature, then the IHDR chunk with the size.
  if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= BLOCK_MAX;

/** What is stored of it, or null when something does not fit. */
export function ownSpecOf(kind: OwnKind, body: Record<string, unknown>): { spec: OwnSpec; image: string } | null {
  const { label, group, inset, width, height, image } = body;
  if (typeof label !== 'string' || label.trim() === '' || label.length > MAX_LABEL || typeof image !== 'string') return null;
  const size = pngSize(image);
  if (!size) return null;
  if (kind === 'texture') {
    if (group !== undefined && (typeof group !== 'string' || group.length > MAX_LABEL)) return null;
    if (inset !== undefined && typeof inset !== 'boolean') return null;
    if (size.width !== TEXTURE_SIZE.width || size.height !== TEXTURE_SIZE.height) return null;
    return { spec: { label: label.trim(), ...(group?.trim() ? { group: group.trim() } : {}), ...(inset ? { inset: true } : {}) }, image };
  }
  if (!isWhole(width) || !isWhole(height) || size.width !== width * TILE || size.height !== height * TILE) return null;
  return { spec: { label: label.trim(), width, height }, image };
}

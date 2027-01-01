/**
 * Every picture the game draws, in one file: `assets/pictures.pack`, made with the build (vite.config.ts). Some four
 * hundred small files would each wait their turn on a phone network. Without it (the server of `npm run dev`, a lost
 * answer) the files are loaded one by one.
 *
 * "RGPK", the length of the list in 4 bytes, the list as JSON ({ path: [start, length] }), then the files.
 */
import type { AssetManifest } from './assets.ts';

const SIGN = 'RGPK';
const HEAD = 8;

/** The files BootScene loads, in `assets/`. */
export function picturesOf({ spritesheets, backgrounds }: Pick<AssetManifest, 'spritesheets' | 'backgrounds'>): string[] {
  const sheets = Object.values(spritesheets).flatMap(({ file, mask, zones }) => [file, ...(mask ? [mask] : []), ...(zones ? [zones] : [])]);
  return [...new Set([...sheets, ...Object.values(backgrounds).flatMap(({ layers }) => layers.map(({ file }) => file))])];
}

export function pack(files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const list: Record<string, [number, number]> = {};
  let length = 0;
  for (const [path, bytes] of files) {
    list[path] = [length, bytes.length];
    length += bytes.length;
  }
  const words = new TextEncoder().encode(JSON.stringify(list));
  const all = new Uint8Array(HEAD + words.length + length);
  all.set(new TextEncoder().encode(SIGN));
  new DataView(all.buffer).setUint32(4, words.length);
  all.set(words, HEAD);
  let at = HEAD + words.length;
  for (const bytes of files.values()) {
    all.set(bytes, at);
    at += bytes.length;
  }
  return all;
}

/** The files of a pack, or null when it is something else, e.g. a page that says there is no such file. */
export function unpack(data: ArrayBuffer): Map<string, Uint8Array<ArrayBuffer>> | null {
  if (data.byteLength < HEAD || new TextDecoder().decode(new Uint8Array(data, 0, 4)) !== SIGN) return null;
  const words = new DataView(data).getUint32(4);
  const start = HEAD + words;
  if (start > data.byteLength) return null;
  const list = JSON.parse(new TextDecoder().decode(new Uint8Array(data, HEAD, words))) as Record<string, [number, number]>;
  const entries = Object.entries(list);
  if (entries.some(([, [from, length]]) => start + from + length > data.byteLength)) return null;
  return new Map(entries.map(([path, [from, length]]) => [path, new Uint8Array(data, start + from, length)]));
}

/** Postać gracza in Fale (docs/Fale-multiplayer.md §2): the Manekin's zones and colours, and the ready characters. Shared by the page and the servers. */

import type { RunFeat } from './expedition/records.ts';
import { DEFAULT_CLASS, isClassId, type ClassId } from './classes.ts';
import { parseWheel, type EmoteId } from './signals.ts';
import type { Quality } from './upgrades.ts';

/** Zones of the Manekin, in the order of its zone mask (§2.1). */
export const ZONES = ['skin', 'hair', 'eyes', 'top', 'bottom', 'shoes', 'extra'] as const;
export type Zone = (typeof ZONES)[number];
export const ZONE_NAMES: Record<Zone, string> = {
  skin: 'Skóra',
  hair: 'Włosy',
  eyes: 'Oczy',
  top: 'Góra stroju',
  bottom: 'Dół stroju',
  shoes: 'Buty',
  extra: 'Dodatek',
};
/** The colours of the zone mask, by zone: sprites/manekin-zones.png. */
export const ZONE_MASK: Record<Zone, readonly [number, number, number]> = {
  skin: [255, 0, 0],
  hair: [0, 255, 0],
  eyes: [0, 0, 255],
  top: [255, 255, 0],
  bottom: [255, 0, 255],
  shoes: [0, 255, 255],
  extra: [255, 255, 255],
};
/** The grey the Manekin is drawn in: a pixel this bright takes a zone's colour as it is. */
export const MANEKIN_GREY = 200;

export type Colors = Record<Zone, string>;
export type Look = { kind: 'manekin'; colors: Colors } | { kind: 'ready'; id: ReadyId };

/** How a ready character is earned (§2.2). */
export type Unlock = { kind: 'story'; speaker: string } | { kind: 'shop'; price: number } | { kind: 'milestone'; wave: number; after?: string } | { kind: 'wyprawa'; feat: RunFeat; how: string } | { kind: 'bread'; quality: SkinQuality; drawOnly?: true };

/** Of a Skin (§20). */
export type SkinQuality = Exclude<Quality, 'common'>;

export interface ReadyCharacter {
  name: string;
  colors: Colors;
  unlock: Unlock;
  /** A boss or a secret of the story: hidden until its Scenka. */
  secret?: boolean;
}

/** The Scenka in which Trytytka's mask falls: her face is shown only to who has seen it (§15.1). */
export const UNMASK_SCENE = 'R2-4-05';

const colors = (skin: string, hair: string, eyes: string, top: string, bottom: string, shoes: string, extra: string): Colors => ({ skin, hair, eyes, top, bottom, shoes, extra });

/**
 * The ready characters. Each has a sheet `readySheet(id)` on the Manekin's frames, made from her sprite of the story
 * by tools/fale-sheets.mjs (§2.2), or drawn by tools/skins.mjs for a Skin; the colours are those of the Manekin that starts from her.
 */
export const READY = {
  dadi: { name: 'Dadi', colors: colors('#c98f66', '#e8e4ea', '#3a2418', '#e8d9a8', '#8a5a9a', '#6a4028', '#ffc233'), unlock: { kind: 'story', speaker: 'dadi' } },
  chotu: { name: 'Chotu', colors: colors('#b98660', '#1e1418', '#2a1810', '#4d9a3a', '#5a4a3a', '#3a2a20', '#ffc233'), unlock: { kind: 'story', speaker: 'chotu' } },
  wolodia: { name: 'Wołodia', colors: colors('#e0bfa0', '#8d5a32', '#2a66b8', '#3a4a6a', '#2a2a3a', '#1b0b1e', '#d3122f'), unlock: { kind: 'story', speaker: 'wolodia' } },
  ruti: { name: 'Ruti', colors: colors('#a8724e', '#2a1420', '#3a2418', '#e2246f', '#2a66b8', '#7a3b1d', '#ffc233'), unlock: { kind: 'story', speaker: 'ruti' } },
  hulia: { name: 'Hulia', colors: colors('#d9ab83', '#5a2a1a', '#2a1810', '#19a39a', '#7a3bb8', '#4a2a1a', '#ffc233'), unlock: { kind: 'shop', price: 300 } },
  artist: { name: 'Jaro', colors: colors('#e8c4a4', '#c25a1a', '#3a6a2a', '#ffc233', '#2a66b8', '#8d5a32', '#e2246f'), unlock: { kind: 'shop', price: 250 } },
  safed: { name: 'Safed', colors: colors('#f0e0d0', '#ffffff', '#4a4a5a', '#ffffff', '#e8e4ea', '#c9c3d6', '#c9c3d6'), unlock: { kind: 'shop', price: 400 } },
  piedmont: { name: 'Piedmont', colors: colors('#d9ab83', '#3a2a20', '#2a1810', '#6a2a3a', '#2a2a3a', '#1b0b1e', '#ffc233'), unlock: { kind: 'story', speaker: 'piedmont' } },
  pianisty: { name: 'Pianisty', colors: colors('#e8c4a4', '#1b0b1e', '#2a1810', '#1b0b1e', '#1b0b1e', '#1b0b1e', '#ffffff'), unlock: { kind: 'story', speaker: 'pianisty' } },
  priest: { name: 'Ojciec Benoît', colors: colors('#e0bfa0', '#9a9aa8', '#3a4a6a', '#1b0b1e', '#1b0b1e', '#3a2a20', '#ffffff'), unlock: { kind: 'story', speaker: 'priest' } },
  // Kamienie milowe of Fale (§15.1).
  bazaarLomdi: { name: 'Lomdi w stroju bazarowym', colors: colors('#c98f66', '#1e1418', '#3a2418', '#e2246f', '#ffc233', '#7a3b1d', '#19a39a'), unlock: { kind: 'milestone', wave: 10 } },
  trytytka: { name: 'Zamaskowana Wampirzyca', colors: colors('#c9c3d6', '#2a1420', '#d3122f', '#2a2a3a', '#2a2a3a', '#1b0b1e', '#1b0b1e'), unlock: { kind: 'milestone', wave: 20 } },
  trytytkaBare: { name: 'Trytytka bez maski', colors: colors('#c9c3d6', '#2a1420', '#d3122f', '#2a2a3a', '#2a2a3a', '#1b0b1e', '#d3122f'), unlock: { kind: 'milestone', wave: 30, after: UNMASK_SCENE }, secret: true },
  izabela: { name: 'Rani Izabela', colors: colors('#e8e0f0', '#1b0b1e', '#d3122f', '#7a1a3a', '#4a0a2a', '#1b0b1e', '#ffc233'), unlock: { kind: 'story', speaker: 'izabela' }, secret: true },
  vladimir: { name: 'Vladimir', colors: colors('#d8d0e0', '#2a1420', '#d3122f', '#1b0b1e', '#1b0b1e', '#1b0b1e', '#d3122f'), unlock: { kind: 'story', speaker: 'vladimir' }, secret: true },
  sovereign: { name: 'Sovereign', colors: colors('#c98f66', '#1b0b1e', '#ffc233', '#ffc233', '#d3122f', '#7a3b1d', '#ffffff'), unlock: { kind: 'story', speaker: 'sovereign' }, secret: true },
  // The Wyprawa (docs/Wyprawa-multiplayer.md).
  collector: { name: 'Poborca Barw', colors: colors('#c9c3d6', '#4a4a5a', '#ffc233', '#4a4a5a', '#2a2a3a', '#1b0b1e', '#ffc233'), unlock: { kind: 'wyprawa', feat: 'taxman', how: 'Za pokonanie Poborcy Barw w Wyprawie' } },
  commander: { name: 'Komendant Straży', colors: colors('#c9c3d6', '#1b0b1e', '#d3122f', '#8a8fa8', '#4a4f6a', '#2a2a3a', '#d3122f'), unlock: { kind: 'wyprawa', feat: 'audience', how: 'Za pokonanie Rani Izabeli w Wyprawie' } },
  // Skiny for Kromki chleba (§20), winks at pop culture.
  marian: { name: 'Marian Hydraulik', colors: colors('#f0b98d', '#5a2f1a', '#2a5fc8', '#d8232f', '#2a5fc8', '#6e3b1c', '#ffd23f'), unlock: { kind: 'bread', quality: 'rare' } },
  portier: { name: 'Harry Portier', colors: colors('#f0c8a4', '#2a1e1e', '#3f9a4a', '#2a2438', '#3a3a4a', '#1b0b1e', '#c9302f'), unlock: { kind: 'bread', quality: 'rare' } },
  sroda: { name: 'Środa Adamska', colors: colors('#e8e0ea', '#1e1824', '#2a2030', '#241e2c', '#241e2c', '#1b0b1e', '#ffffff'), unlock: { kind: 'bread', quality: 'rare' } },
  indyk: { name: 'Indyk Jones', colors: colors('#d9a074', '#5a3a22', '#3a2418', '#8a5a34', '#9a8258', '#4a2c1a', '#ffc233'), unlock: { kind: 'bread', quality: 'rare' } },
  naruciak: { name: 'Naruciak Uzumakaron', colors: colors('#f2bd8c', '#ffd23f', '#2f7fd8', '#f58a1f', '#f58a1f', '#2a5fc8', '#2a2f4a'), unlock: { kind: 'bread', quality: 'rare', drawOnly: true } },
  eman: { name: 'Eman Hunter', colors: colors('#edbb92', '#4a2c1a', '#2fa38a', '#b98a55', '#f0ece0', '#6e3b1c', '#3f8a4a'), unlock: { kind: 'bread', quality: 'epic' } },
  chalwa: { name: 'Czarodziejka z Chałwy', colors: colors('#f8d2b0', '#ffd84a', '#2f6fd8', '#ffffff', '#2a5fc8', '#d8233f', '#e2304a'), unlock: { kind: 'bread', quality: 'epic' } },
  gerard: { name: 'Gerard z Rybii', colors: colors('#dcb08c', '#eceaf0', '#e8a21a', '#4a3a30', '#3a2c26', '#2a1c18', '#c9c3d6'), unlock: { kind: 'bread', quality: 'epic', drawOnly: true } },
  elza: { name: 'Elza z Lodówki', colors: colors('#fbdcc4', '#f4e4a4', '#2f7fd8', '#58b8e8', '#58b8e8', '#bfe8f8', '#ffffff'), unlock: { kind: 'bread', quality: 'epic', drawOnly: true } },
  son: { name: 'Son Czosnku', colors: colors('#f2bd8c', '#ffd52e', '#1fa89a', '#f5801f', '#f5801f', '#2a4fb8', '#2a4fb8'), unlock: { kind: 'bread', quality: 'legendary', drawOnly: true } },
  wiader: { name: 'Lord Wiader', colors: colors('#4a4a58', '#2a2a36', '#ff3030', '#2a2a36', '#1e1e28', '#14141c', '#8a8fa8'), unlock: { kind: 'bread', quality: 'legendary' } },
  gandolf: { name: 'Gandolf Kolorowy', colors: colors('#edc4a0', '#f4f0f4', '#3a6ac8', '#8a8a9a', '#8a8a9a', '#5a3a22', '#c69cff'), unlock: { kind: 'bread', quality: 'legendary', drawOnly: true } },
  homar: { name: 'Homar Simson', colors: colors('#ffcf2e', '#2a2030', '#2a2030', '#f4f1ea', '#3f78c8', '#5a5868', '#ff7fb0'), unlock: { kind: 'bread', quality: 'rare' } },
  milionek: { name: 'Milionek', colors: colors('#ffd83a', '#2a2636', '#8a5a2a', '#3a66b0', '#3a66b0', '#2a2636', '#9aa2b4'), unlock: { kind: 'bread', quality: 'rare' } },
  janusz: { name: 'Janusz Brawo', colors: colors('#f0b888', '#ffd640', '#2a2836', '#2a2836', '#3f6ab8', '#3a2a2a', '#5ad0c0'), unlock: { kind: 'bread', quality: 'rare' } },
  lysajtama: { name: 'Łysajtama', colors: colors('#f8d0a8', '#f8d0a8', '#4a3a30', '#ffd23a', '#ffd23a', '#d8283a', '#f4f1ea'), unlock: { kind: 'bread', quality: 'rare', drawOnly: true } },
  bufet: { name: 'Monki D. Bufet', colors: colors('#f2bc8c', '#2a1e28', '#2a1a18', '#d8262f', '#3a66b0', '#a8703c', '#ffd23a'), unlock: { kind: 'bread', quality: 'epic' } },
  bob: { name: 'Kanciasty Bób', colors: colors('#ffe04a', '#ffe04a', '#3a9ae8', '#f4f1ea', '#a8643a', '#2a2030', '#d3202f'), unlock: { kind: 'bread', quality: 'epic' } },
  bzyk: { name: 'Bzyk Astralny', colors: colors('#f0bc94', '#7a4ac8', '#3a7ad8', '#e8ecf6', '#e8ecf6', '#5a48b8', '#6ac83a'), unlock: { kind: 'bread', quality: 'epic' } },
  tandyr: { name: 'Tandyr Komoda', colors: colors('#f0c09a', '#7a2430', '#a8324a', '#2fa07a', '#2a2a38', '#e8e4da', '#a86a3a'), unlock: { kind: 'bread', quality: 'epic', drawOnly: true } },
  wegeta: { name: 'Książę Wegeta', colors: colors('#f0bc90', '#2a2030', '#2a2030', '#f4f1ea', '#2f4ab8', '#f4f1ea', '#e8b03a'), unlock: { kind: 'bread', quality: 'epic', drawOnly: true } },
  ogrek: { name: 'Ogrek Kiszony', colors: colors('#8abf3a', '#5a3a24', '#7a4a1a', '#e8dcb8', '#a8803c', '#5a3a24', '#7a5030'), unlock: { kind: 'bread', quality: 'legendary' } },
  pikaczosnek: { name: 'Pikaczosnek', colors: colors('#ffd92e', '#ffd92e', '#6a3a20', '#ffd92e', '#ffd92e', '#a8602a', '#e8402a'), unlock: { kind: 'bread', quality: 'legendary', drawOnly: true } },
  totolotek: { name: 'Totolotek', colors: colors('#6f7488', '#6f7488', '#1b0b1e', '#ece4d0', '#6f7488', '#6f7488', '#5ab04a'), unlock: { kind: 'bread', quality: 'legendary', drawOnly: true } },
} satisfies Record<string, ReadyCharacter>;
export type ReadyId = keyof typeof READY;
export const READY_IDS = Object.keys(READY) as ReadyId[];
/** Her sheet in the manifest, sprites/<this>.png. */
export const readySheet = (id: ReadyId): string => `fale-${id}`;
export const isReadyId = (id: unknown): id is ReadyId => typeof id === 'string' && Object.hasOwn(READY, id);
export const readyOf = (id: ReadyId): ReadyCharacter => READY[id];
/** Bought or given, it is kept in the account's room with the things of the Pokój. */
export const characterItem = (id: ReadyId): string => `character-${id}`;

/** Lomdi's own colours: the first Manekin. */
export const DEFAULT_COLORS: Colors = colors('#d9ab83', '#2a1420', '#4a2413', '#2a66b8', '#c2203c', '#7a3b1d', '#ffc233');
export const DEFAULT_LOOK: Look = { kind: 'manekin', colors: DEFAULT_COLORS };

/** The colours a look is drawn with. */
export const colorsOf = (look: Look): Colors => (look.kind === 'ready' ? readyOf(look.id).colors : look.colors);

export const isColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A look as it came from storage or a client; null when it is not one. */
export function parseLook(value: unknown): Look | null {
  if (!isRecord(value)) return null;
  if (value['kind'] === 'ready') return isReadyId(value['id']) ? { kind: 'ready', id: value['id'] } : null;
  if (value['kind'] !== 'manekin' || !isRecord(value['colors'])) return null;
  const given = value['colors'];
  if (!ZONES.every((zone) => isColor(given[zone]))) return null;
  return { kind: 'manekin', colors: Object.fromEntries(ZONES.map((zone) => [zone, given[zone]])) as Colors };
}

/** Projects of the Konto (§2.1): up to three, the one played in Fale, and the shades mixed on the paletka. */
export interface Characters {
  designs: Look[];
  chosen: number;
  shades: string[];
  /** The Klasa she last chose (§17.5); the match server lets her play an earned one only. */
  classId: ClassId;
  /** Emotki in her wheel, keys 6–9 (§9). */
  wheel: EmoteId[];
}
export const DESIGNS = 3;
export const SHADES = 8;

export function parseCharacters(text: string | null): Characters {
  const characters: Characters = { designs: [DEFAULT_LOOK], chosen: 0, shades: [], classId: DEFAULT_CLASS, wheel: parseWheel(null) };
  let value: unknown;
  try {
    value = JSON.parse(text ?? 'null');
  } catch {
    return characters;
  }
  if (!isRecord(value)) return characters;
  if (Array.isArray(value['designs'])) {
    const designs = value['designs'].map(parseLook).filter((look) => look !== null).slice(0, DESIGNS);
    if (designs.length > 0) characters.designs = designs;
  }
  const chosen = value['chosen'];
  if (Number.isSafeInteger(chosen) && (chosen as number) >= 0 && (chosen as number) < characters.designs.length) characters.chosen = chosen as number;
  if (isClassId(value['classId'])) characters.classId = value['classId'];
  characters.wheel = parseWheel(value['wheel']);
  if (Array.isArray(value['shades'])) characters.shades = [...new Set(value['shades'].filter(isColor))].slice(0, SHADES);
  return characters;
}

// OKLab (Björn Ottosson): paints mix there without grey mud in the middle (§2.1).
const toLinear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (c: number): number => {
  const value = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
};
const rgbOf = (color: string): [number, number, number] => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)) as [number, number, number];
const hexOf = (channels: readonly number[]): string => `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;

function toOklab(color: string): [number, number, number] {
  const [r, g, b] = rgbOf(color).map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function fromOklab([L, a, b]: readonly number[]): string {
  const l = (L! + 0.3963377774 * a! + 0.2158037573 * b!) ** 3;
  const m = (L! - 0.1055613458 * a! - 0.0638541728 * b!) ** 3;
  const s = (L! - 0.0894841775 * a! - 1.291485548 * b!) ** 3;
  return hexOf([
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]);
}

/** Two or three paints in the given parts (any scale), mixed in OKLab. */
export function mixColors(paints: readonly string[], parts: readonly number[]): string {
  const total = parts.reduce((sum, part) => sum + part, 0);
  if (paints.length === 0 || total <= 0) return paints[0] ?? '#000000';
  const sum = [0, 0, 0];
  paints.forEach((paint, index) => {
    const lab = toOklab(paint);
    for (let k = 0; k < 3; k++) sum[k]! += (lab[k]! * parts[index]!) / total;
  });
  return fromOklab(sum);
}

/** A Manekin coloured at random from the given colours. */
export function randomLook(colorsToUse: readonly string[], random: () => number = Math.random): Look {
  const pick = (): string => colorsToUse[Math.floor(random() * colorsToUse.length)]!;
  return { kind: 'manekin', colors: Object.fromEntries(ZONES.map((zone) => [zone, pick()])) as Colors };
}

/** Recolours a Manekin sheet in place: each zone's pixel takes the zone's colour, shaded by its own brightness. */
export function recolor(pixels: Uint8ClampedArray, mask: Uint8ClampedArray, colorsToUse: Colors): Uint8ClampedArray {
  const result = new Uint8ClampedArray(pixels);
  const zones = ZONES.map((zone) => ({ key: ZONE_MASK[zone], rgb: rgbOf(colorsToUse[zone]) }));
  for (let i = 0; i < result.length; i += 4) {
    if (result[i + 3] === 0 || mask[i + 3] === 0) continue;
    const zone = zones.find(({ key }) => mask[i] === key[0] && mask[i + 1] === key[1] && mask[i + 2] === key[2]);
    if (!zone) continue;
    const light = result[i]! / MANEKIN_GREY;
    for (let k = 0; k < 3; k++) result[i + k] = Math.min(255, Math.round(zone.rgb[k]! * light));
  }
  return result;
}

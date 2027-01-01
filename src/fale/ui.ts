/** Shared pieces of the UI of Fale (canvas „Rangalok – Fale (UI multiplayer)”): player colours, icons, plates. */
import { COLORS } from '../ui/colors';
import { CLASS_NAMES, DEFAULT_CLASS, type ClassId } from '../sim/classes';
import type { Elite } from '../sim/vampire';
import type { WaveBoss } from '../sim/waves';
import { UPGRADE_IDS, type UpgradeId } from '../sim/upgrades';
import type { RunElite } from '../sim/expedition/foes';
import { create } from '../ui/dom';
import { EXTRA_EMOTE_IDS, isExtraEmote, type EmoteId, type ExtraEmoteId, type PingId, type Signal } from '../sim/signals';

/** Player colours 1–6: never alone, always with the number (§2.3). */
export const PLAYER_COLORS = [COLORS.yellow, COLORS.pink, COLORS.mint, COLORS.orange, '#6CC4FF', '#C69CFF'] as const;
export const playerColor = (index: number): string => PLAYER_COLORS[index % PLAYER_COLORS.length]!;

/** Pixel icons in public/assets/ui. */
export const UI_ICONS = [
  'heart', 'heart-half', 'heart-empty', 'garlic', 'onion', 'brush', 'bread', 'gem', 'vampire', 'help', 'pin', 'bag', 'check',
  'hello', 'dance', 'thanks', 'oops', 'red', 'blue', 'block', 'crown', 'hourglass',
  'class-basic', 'class-medic', 'class-tank', 'class-gambler', 'class-garlicFan', 'class-foodie', 'class-fencer',
  'meal-broth', 'meal-fishBalls', 'meal-cutlet', 'meal-dumplings', 'meal-goulash', 'meal-chicken',
  'gate', 'lock', 'book', 'canvas', 'canvas-empty', 'trinket',
  'elite-armoured', 'elite-fast', 'elite-smart', 'elite-stubborn', 'elite-giant', 'elite-bloodthirsty', 'elite-explosive', 'elite-grey',
  ...UPGRADE_IDS.map((id): `up-${UpgradeId}` => `up-${id}`),
  ...EXTRA_EMOTE_IDS.map((id): `emote-${ExtraEmoteId}` => `emote-${id}`),
] as const;
export type UiIcon = (typeof UI_ICONS)[number];
export const uiIconUrl = (name: UiIcon): string => `assets/ui/${name}.png`;

/** An icon at a whole multiple of its pixels: `scale` × the drawn size. */
export function uiIcon(name: UiIcon, { scale = 2, alt = '', className = '' }: { scale?: number; alt?: string; className?: string } = {}): HTMLImageElement {
  const image = create('img', { src: uiIconUrl(name), alt, className: `fale-icon${className ? ` ${className}` : ''}`, draggable: false });
  image.style.setProperty('--scale', String(scale));
  if (!alt) image.setAttribute('aria-hidden', 'true');
  return image;
}

/** The icon of a Klasa, read out by its name (§17.5). */
export const classIcon = (id: ClassId, { scale = 2 }: { scale?: number } = {}): HTMLImageElement => uiIcon(`class-${id}`, { scale, alt: CLASS_NAMES[id], className: 'fale-class-icon' });

/** In a Mecz only a Klasa other than the Podstawowa is marked. */
export const classMark = (id: ClassId, scale = 2): HTMLImageElement[] => (id === DEFAULT_CLASS ? [] : [classIcon(id, { scale })]);

/** The square with a player's number on her colour. */
export function playerNumber(index: number, size: 's' | 'm' | 'l' = 'm'): HTMLElement {
  const node = create('span', { className: `fale-number ${size}` }, String(index + 1));
  node.style.setProperty('--player', playerColor(index));
  return node;
}

/** A small label: number, Klasa and nick on the player's colour. */
export function playerTag(index: number, nick: string, classId: ClassId = DEFAULT_CLASS): HTMLElement {
  const node = create('span', { className: 'fale-tag' }, playerNumber(index, 's'), ...classMark(classId, 1), create('span', {}, nick));
  node.style.setProperty('--player', playerColor(index));
  return node;
}

/** Hearts as text: "2", "2,5". */
export const heartCount = (count: number): string => String(count).replace('.', ',');

/** Hearts as icons: full, a half (only in a Wyprawa), then empty up to the most. */
export function hearts(full: number, most: number, scale = 2): HTMLElement {
  const row = create('span', { className: 'fale-hearts' });
  row.setAttribute('role', 'img');
  row.setAttribute('aria-label', `Serca: ${heartCount(full)} z ${most}`);
  for (let index = 0; index < most; index++) row.append(uiIcon(index + 1 <= full ? 'heart' : index < full ? 'heart-half' : 'heart-empty', { scale }));
  // The last heart, or a half of it: it beats.
  if (full > 0 && full <= 1) row.firstElementChild?.classList.add('beat');
  return row;
}

export const PING_ICONS: Record<PingId, UiIcon> = { here: 'pin', help: 'help', vampire: 'vampire', shop: 'bag', ready: 'check' };
const FREE_EMOTE_ICONS: Record<Exclude<EmoteId, ExtraEmoteId>, UiIcon> = { wave: 'hello', dance: 'dance', thanks: 'thanks', oops: 'oops' };
export const emoteIcon = (id: EmoteId): UiIcon => (isExtraEmote(id) ? `emote-${id}` : FREE_EMOTE_ICONS[id]);
export const signalIcon = (signal: Signal): UiIcon => (signal.kind === 'ping' ? PING_ICONS[signal.id] : emoteIcon(signal.id));

/** 1 234 → "1 234": thin groups like on the mockups. */
export const grouped = (value: number): string => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** m:ss */
export const clock = (ms: number): string => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** Each kind of Elitarny of both modes: the colour of its outline and of its name. */
export const ELITE_COLORS: Record<Elite | RunElite, string> = {
  armoured: '#8fb8ff', fast: COLORS.gold, smart: '#d09aff', stubborn: COLORS.red, giant: COLORS.orange, bloodthirsty: COLORS.pink, explosive: '#ff7a3a', grey: COLORS.steel,
};

/** Over an Elitarny: a picture and the name of each thing it can do. */
export function eliteMark(marks: readonly { id: Elite | RunElite; text: string }[]): HTMLElement {
  return create('div', { className: 'fh-elite' }, ...marks.map(({ id, text }) => {
    const mark = create('span', {}, uiIcon(`elite-${id}`, { scale: 1 }), text);
    mark.style.color = ELITE_COLORS[id];
    return mark;
  }));
}

/** Names of the bosses of a Fala bossa (§6). */
/** Who hides under the mask is for the story to say. */
export const ELITE_NAMES: Record<Elite, string> = { armoured: 'Pancerny', fast: 'Szybki', smart: 'Inteligentny', stubborn: 'Uparty' };
export const BOSS_NAMES: Record<WaveBoss, string> = { trytytkaMasked: 'Zamaskowana Wampirzyca', trytytka: 'Zamaskowana Wampirzyca', izabela: 'Izabela', vladimir: 'Vladimir', granny: 'Wampirza Prababcia', commander: 'Komendant Straży', collector: 'Poborca Barw' };

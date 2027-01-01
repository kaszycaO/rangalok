/** Skiny and Kromki chleba (docs/Fale-multiplayer.md §20): shared by the servers and the page. The server alone counts and draws. */
import { BREAD, DRAW, SKIN_PRICES } from '../config/bread.ts';
import { READY_IDS, readyOf, type ReadyId, type SkinQuality } from './looks.ts';
import { EXTRA_EMOTE_IDS, type ExtraEmoteId } from './signals.ts';
import { playedOf } from './stays.ts';
import { isBossWave } from './waves.ts';

export const SKIN_QUALITIES: readonly SkinQuality[] = ['rare', 'epic', 'legendary'];

export interface Skin {
  id: ReadyId;
  name: string;
  quality: SkinQuality;
  /** In Kromki; null when it can only be drawn. */
  price: number | null;
}
export const SKINS: readonly Skin[] = READY_IDS.flatMap((id) => {
  const { name, unlock } = readyOf(id);
  return unlock.kind === 'bread' ? [{ id, name, quality: unlock.quality, price: unlock.drawOnly ? null : SKIN_PRICES[unlock.quality] }] : [];
});
export const skinOf = (id: unknown): Skin | undefined => SKINS.find((skin) => skin.id === id);

/** What an account has: only the servers change it. */
export interface Wallet {
  bread: number;
  skins: ReadyId[];
  /** Emotki beyond those everybody has. */
  emotes: ExtraEmoteId[];
}

/** What a draw may hold: an Emotka, or a Skin of a quality. */
export type Prize = 'emote' | SkinQuality;
export const PRIZES: readonly Prize[] = ['emote', ...SKIN_QUALITIES];

/** What came out of a draw: something new, or `back` Kromki when she has all of that kind. */
export interface Drawn {
  prize: Prize;
  skin: ReadyId | null;
  emote: ExtraEmoteId | null;
  back: number;
}

export const hasAll = ({ skins, emotes }: Pick<Wallet, 'skins' | 'emotes'>): boolean => SKINS.every(({ id }) => skins.includes(id)) && EXTRA_EMOTE_IDS.every((id) => emotes.includes(id));

/** One draw: first what kind by its odds, then one of it that she has not got. `random` gives 0 up to 1. */
export function drawPrize(owned: Pick<Wallet, 'skins' | 'emotes'>, random: () => number): Drawn {
  let left = random() * PRIZES.reduce((sum, prize) => sum + DRAW.odds[prize], 0);
  const prize = PRIZES.find((one) => (left -= DRAW.odds[one]) < 0) ?? PRIZES[0]!;
  const one = <T>(missing: readonly T[]): T | null => missing[Math.floor(random() * missing.length)] ?? null;
  const emote = prize === 'emote' ? one(EXTRA_EMOTE_IDS.filter((id) => !owned.emotes.includes(id))) : null;
  const skin = prize === 'emote' ? null : (one(SKINS.filter(({ id, quality }) => quality === prize && !owned.skins.includes(id)))?.id ?? null);
  return { prize, skin, emote, back: skin === null && emote === null ? DRAW.back : 0 };
}

/** For a Mecz of Fale: `wave` is the last Fala beaten, `left` the one she left in, `played` those beaten with her. */
export function breadForWaves(wave: number, left: number | null, played: readonly number[] = playedOf({ joined: 0, left, before: [] }, wave)): number {
  const bread = played.reduce((sum, beaten) => sum + BREAD.fale.wave + (isBossWave(beaten) ? BREAD.fale.boss : 0), 0);
  return left === null ? Math.max(BREAD.least, bread) : bread;
}

/** For a Wyprawa: `completed`, `beaten` and `won` with her; who left has only the Krainy. */
export function breadForRun({ completed, beaten, won }: { completed: number; beaten: number; won: boolean }, left: number | null, lands = left ?? completed): number {
  const { land, vampires, mostVampires, victory } = BREAD.run;
  if (left !== null) return lands * land;
  return Math.max(BREAD.least, lands * land + Math.min(mostVampires, Math.floor(beaten / vampires)) + (won ? victory : 0));
}

/** "1 Kromka", "3 Kromki", "60 Kromek". */
export function slices(count: number): string {
  const [ten, hundred] = [count % 10, count % 100];
  return `${count} ${count === 1 ? 'Kromka' : ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? 'Kromki' : 'Kromek'}`;
}

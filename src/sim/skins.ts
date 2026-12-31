/** Skiny and Kromki chleba (docs/Fale-multiplayer.md §20): shared by the servers and the page. The server alone counts and draws. */
import { BREAD, DRAW, SKIN_PRICES } from '../config/bread.ts';
import { READY_IDS, readyOf, type ReadyId, type SkinQuality } from './looks.ts';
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
}

/** What came out of a draw: a new skin, or `back` Kromki when she has every one of that quality. */
export interface DrawnSkin {
  quality: SkinQuality;
  skin: ReadyId | null;
  back: number;
}

/** One draw: first the quality by its odds, then a skin of it that she has not got. `random` gives 0 up to 1. */
export function drawSkin(owned: readonly ReadyId[], random: () => number): DrawnSkin {
  const all = SKIN_QUALITIES.reduce((sum, quality) => sum + DRAW.odds[quality], 0);
  let left = random() * all;
  const quality = SKIN_QUALITIES.find((one) => (left -= DRAW.odds[one]) < 0) ?? SKIN_QUALITIES[0]!;
  const missing = SKINS.filter((skin) => skin.quality === quality && !owned.includes(skin.id));
  const skin = missing[Math.floor(random() * missing.length)]?.id ?? null;
  return { quality, skin, back: skin === null ? DRAW.back : 0 };
}

/** For a Mecz of Fale: `wave` is the last Fala beaten, `left` the one she left in. */
export function breadForWaves(wave: number, left: number | null): number {
  let bread = 0;
  for (let beaten = 1; beaten <= Math.min(wave, left ?? wave); beaten++) bread += BREAD.fale.wave + (isBossWave(beaten) ? BREAD.fale.boss : 0);
  return left === null ? Math.max(BREAD.least, bread) : bread;
}

/** For a Wyprawa: who left has only the Krainy completed with her. */
export function breadForRun({ completed, beaten, won }: { completed: number; beaten: number; won: boolean }, left: number | null): number {
  const { land, vampires, mostVampires, victory } = BREAD.run;
  if (left !== null) return left * land;
  return Math.max(BREAD.least, completed * land + Math.min(mostVampires, Math.floor(beaten / vampires)) + (won ? victory : 0));
}

/** "1 Kromka", "3 Kromki", "60 Kromek". */
export function slices(count: number): string {
  const [ten, hundred] = [count % 10, count % 100];
  return `${count} ${count === 1 ? 'Kromka' : ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? 'Kromki' : 'Kromek'}`;
}

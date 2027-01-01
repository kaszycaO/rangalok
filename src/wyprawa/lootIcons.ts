/** Pictures of Znaleziska and every Broń: frames of the sheet run-loot, in the order it is drawn in tools/generate-placeholders.mjs. */
import type { LootId } from '../sim/expedition/finds';
import { create } from '../ui/dom';

export const LOOT_FRAMES = [
  'sharp', 'far', 'lungs', 'feet', 'soles', 'socks', 'huntress', 'chili', 'reek', 'leap', 'spring', 'heart', 'thermos', 'push', 'hands', 'slayer', 'onion',
  'vanish', 'shield', 'series', 'garland', 'mask', 'tooth', 'ghost',
  'breath', 'cloves', 'knife', 'paste', 'stake', 'bomb', 'boomerang', 'censer', 'curse',
  'oil', 'plate', 'bigfeet', 'crasher', 'torch', 'spikes',
  'courage', 'haggle', 'opener', 'amok', 'trail', 'oath', 'blanket', 'inspire', 'guardian', 'finale', 'lastScene', 'sword',
] as const satisfies readonly (LootId | 'curse')[];

export const lootFrame = (id: LootId | 'curse'): number => (LOOT_FRAMES as readonly string[]).indexOf(id);

/** The same picture on the page; its name is written beside it. */
export function lootIcon(id: LootId | 'curse', scale = 2): HTMLElement {
  const icon = create('span', { className: 'run-loot', ariaHidden: 'true' });
  // Inline, so the address is read from the page and not from the built stylesheet's folder.
  icon.style.backgroundImage = 'url(assets/sprites/run-loot.png)';
  icon.style.setProperty('--scale', String(scale));
  icon.style.setProperty('--frame', String(lootFrame(id)));
  return icon;
}

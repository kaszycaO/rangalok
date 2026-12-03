import type { SaveData } from '../core/save';
import { DECOR, type RoomItem } from '../room/catalog';
import { buy } from '../room/purchase';
import type { RoomStore } from '../room/store';
import { create } from './dom';
import type { ScreenButton, Screens } from './screens';

export interface ShopParts {
  screens: Screens;
  room: RoomStore;
  save: SaveData;
  write: (save: SaveData) => boolean;
  onBought: () => void;
}

const ON_PAGE = 6;

function preview(item: RoomItem): HTMLElement {
  if (item.kind === 'furnishing') return create('img', { className: 'preview', src: `assets/${item.image}`, alt: '' });
  const swatch = create('span', { className: 'preview swatch' });
  swatch.style.background = `repeating-linear-gradient(45deg, ${item.base} 0 8px, ${item.accent} 8px 16px)`;
  return swatch;
}

export function showShop(parts: ShopParts, back: () => void, index = 0, message?: string): void {
  const { screens, room, save } = parts;
  const pages = Math.ceil(DECOR.length / ON_PAGE);
  const turn = (to: number): void => showShop(parts, back, to);
  const button = (item: RoomItem): ScreenButton => {
    const owned = room.owns(item.id);
    return {
      label: item.title,
      icon: preview(item),
      hint: owned ? 'Kupione' : save.brushes < item.price ? `Pędzle: ${item.price} (brakuje ${item.price - save.brushes})` : `Pędzle: ${item.price}`,
      disabled: owned || save.brushes < item.price,
      onSelect: () => confirmPurchase(parts, item, (text) => showShop(parts, back, index, text)),
    };
  };
  screens.show({
    id: 'shop',
    title: 'Sklep',
    text: [message ?? `Masz Pędzli: ${save.brushes}`],
    backdrop: 'menu',
    onBack: back,
    buttons: DECOR.slice(index * ON_PAGE, (index + 1) * ON_PAGE).map(button),
    footer: [
      { label: 'Wróć', onSelect: back },
      { label: 'Poprzednia', disabled: index === 0, onSelect: () => turn(index - 1) },
      { label: `${index + 1} / ${pages}`, disabled: true },
      { label: 'Następna', disabled: index >= pages - 1, onSelect: () => turn(index + 1) },
    ],
  });
}

function confirmPurchase({ screens, room, save, write, onBought }: ShopParts, item: RoomItem, back: (message?: string) => void): void {
  screens.show({
    id: 'purchase',
    title: item.title,
    text: [`Pędzle: ${item.price}. Zostanie ${save.brushes - item.price}.`],
    backdrop: 'menu',
    onBack: () => back(),
    buttons: [
      {
        label: 'Kup',
        onSelect: () => {
          const bought = buy(item, save, room, write) === 'bought';
          if (bought) onBought();
          back(bought ? `Kupione! Zostało Pędzli: ${save.brushes}` : 'Nie udało się zapisać zakupu.');
        },
      },
      { label: 'Nie teraz', onSelect: () => back() },
    ],
  });
}

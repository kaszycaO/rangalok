import type { StationNpc } from '../district/types';
import type { ClientMessage, PlayerView, ShopView } from '../sim/protocol';
import { cardName, nextLevelText, QUALITY_NAMES, UPGRADES, type UpgradeDefinition } from '../sim/upgrades';
import type { ScreenButton, ScreenSpec } from '../ui/screens';

export const NPC_NAMES: Record<StationNpc, string> = { dadi: 'Dadi', hulia: 'Hulia', sovereign: 'Sovereign', artist: 'Uliczny artysta' };

const NPC_LINES: Record<StationNpc, string> = {
  dadi: 'Weź czosnek, dziecko. Bez niego nie wracaj.',
  hulia: 'Mysza! Zupa cebulowa stawia na nogi. Cebula — nawet z ziemi.',
  sovereign: 'Pigmenty na dziś. Każde płótno inne.',
  artist: 'Płótno pod chustą. Co pod nią? Nie wiem i ja.',
};

export const REFUSALS: Record<string, string> = {
  brushes: 'Za mało Pędzli.',
  full: 'Masz już tyle, ile uniesiesz.',
  far: 'Podejdź bliżej Stanowiska.',
  closed: 'Sklep jest zamknięty.',
  curse: 'Bez czosnku: Dadi nic ci nie sprzeda.',
};

type Send = (message: ClientMessage) => void;

/** The window of an NPC in a Przerwa (§7.1, §7.2, §7.9). */
export function shopScreen(npc: StationNpc, shop: ShopView, me: PlayerView, send: Send, close: () => void): ScreenSpec {
  const short = (price: number): boolean => me.brushes < price;
  const buttons: ScreenButton[] = [];
  switch (npc) {
    case 'dadi':
      buttons.push({
        label: `Czosnek · ${shop.garlic} Pędzli`,
        hint: shop.noGarlic ? 'Bez czosnku: nie w tej Fali.' : `Masz ${me.garlic} z ${me.maxGarlic}.`,
        disabled: shop.noGarlic || short(shop.garlic) || me.garlic >= me.maxGarlic,
        onSelect: () => send({ type: 'buy', item: 'garlic' }),
      });
      break;
    case 'hulia':
      buttons.push(
        {
          label: `Zupa cebulowa · ${shop.soup} Pędzli`,
          hint: '+1 serce.',
          disabled: short(shop.soup) || me.hearts >= me.maxHearts,
          onSelect: () => send({ type: 'buy', item: 'soup' }),
        },
        {
          label: `Cebula · ${shop.onion} Pędzli`,
          hint: 'Powalona, wstajesz sama po 3 s. Jedna naraz.',
          disabled: short(shop.onion) || me.onions >= 1,
          onSelect: () => send({ type: 'buy', item: 'onion' }),
        },
      );
      break;
    case 'sovereign':
      if (shop.red !== null) {
        const red: UpgradeDefinition = UPGRADES.red;
        buttons.push({ label: `${cardName('red', 1)} · ${shop.red} Pędzli`, hint: red.levels[0], disabled: short(shop.red), onSelect: () => send({ type: 'buy', item: 'red' }) });
      }
      shop.cards.forEach((card, index) => {
        if (!card) {
          buttons.push({ label: 'Kupione', disabled: true });
          return;
        }
        const definition: UpgradeDefinition = UPGRADES[card.id];
        const curse = definition.group === 'curse';
        buttons.push({
          label: `${cardName(card.id, card.level)} · ${curse ? 'Klątwa, za darmo' : `${card.price} Pędzli`}`,
          hint: `${curse ? 'Klątwa' : QUALITY_NAMES[definition.quality]}: ${nextLevelText(me.upgrades, card.id)}`,
          disabled: short(card.price),
          onSelect: () => send({ type: 'buy', item: 'card', card: index }),
        });
      });
      buttons.push({ label: `Przelosuj · ${shop.reroll} Pędzli`, hint: 'Nowa trójka tylko dla ciebie.', disabled: short(shop.reroll), onSelect: () => send({ type: 'reroll' }) });
      break;
    case 'artist':
      buttons.push({ label: `Los z płótna · ${shop.gamble} Pędzli`, hint: 'Może nic, może drobiazg, może Ulepszenie.', disabled: short(shop.gamble), onSelect: () => send({ type: 'gamble' }) });
      break;
  }
  return {
    id: 'fale-shop',
    title: NPC_NAMES[npc],
    text: [NPC_LINES[npc], `Pędzle: ${me.brushes}`],
    backdrop: 'dim',
    buttons,
    footer: [{ label: 'Zamknij', onSelect: close }],
    onBack: close,
  };
}

/** Pauza of a Przerwa (§10): the one who paused resumes; the others after 15 s. */
export function pauseScreen(by: string, canResume: boolean, wait: number, send: Send): ScreenSpec {
  return {
    id: 'fale-pause',
    title: `Pauza – ${by}`,
    text: [canResume ? 'Możesz wznowić grę.' : `Wznowić możesz za ${Math.ceil(wait / 1000)} s.`],
    backdrop: 'dim',
    buttons: [{ label: 'Wznów', disabled: !canResume, onSelect: () => send({ type: 'resume' }) }],
  };
}

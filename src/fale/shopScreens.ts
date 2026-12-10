import type { StationNpc } from '../district/types';
import type { ClientMessage, PlayerView, ShopView } from '../sim/protocol';
import type { MatchEvent } from '../sim/match';
import { cardName, levelOf, QUALITY_NAMES, nextLevelText, UPGRADES, type UpgradeDefinition, type UpgradeId } from '../sim/upgrades';
import { create } from '../ui/dom';
import { button, icon } from '../ui/menu/kit';
import type { ScreenSpec } from '../ui/screens';
import { clock, uiIcon, type UiIcon } from './ui';

/**
 * The windows of a match in Fale, as on the canvas: an NPC of a Przerwa with her cards (§7.1, §7.2, §7.9), the Pauza
 * (§10) and the menu over the game, which goes on. The game is still seen, dimmed, behind them.
 */

export const NPC_NAMES: Record<StationNpc, string> = { dadi: 'Dadi', hulia: 'Hulia', sovereign: 'Sovereign', artist: 'Uliczny artysta' };

const NPC_LINES: Record<StationNpc, string> = {
  dadi: '„Weź czosnek, dziecko. Bez niego nie wracaj.”',
  hulia: '„Mysza! Zupa cebulowa stawia na nogi. Cebula — nawet z ziemi.”',
  sovereign: '„Trzy rzeczy, tylko dla ciebie. Reszta to już twoja sprawa.”',
  artist: '„Płótno pod chustą. Co pod nią? Nie wiem i ja.”',
};

export const REFUSALS: Record<string, string> = {
  brushes: 'Za mało Pędzli.',
  full: 'Masz już tyle, ile uniesiesz.',
  far: 'Podejdź bliżej Stanowiska.',
  closed: 'Sklep jest zamknięty.',
  curse: 'Bez czosnku: Dadi nic ci nie sprzeda.',
};

type Send = (message: ClientMessage) => void;
type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'curse' | 'goods';

const RARITY_NAMES: Record<Exclude<Rarity, 'goods'>, string> = {
  ...(Object.fromEntries(Object.entries(QUALITY_NAMES).map(([quality, name]) => [quality, name.toUpperCase()])) as Record<keyof typeof QUALITY_NAMES, string>),
  curse: 'KLĄTWA',
};

/** A picture for each kind of Ulepszenie, from the icons of the game. */
const GROUP_ICONS: Record<UpgradeDefinition['group'], UiIcon> = {
  colour: 'red',
  breath: 'garlic',
  cloves: 'garlic',
  support: 'help',
  helper: 'pin',
  passive: 'heart',
  curse: 'heart-empty',
};
const UPGRADE_ICONS: Partial<Record<UpgradeId, UiIcon>> = { blue: 'blue', yellow: 'gem', push: 'vampire', mask: 'vampire', stock: 'garlic', huntress: 'brush', noGarlic: 'garlic', magnet: 'vampire', hurry: 'hourglass' };

interface CardSpec {
  rarity: Rarity;
  /** Top right of the card: STAŁA OFERTA, ZA DARMO. */
  kind?: string;
  icon: UiIcon;
  name: string;
  level?: string;
  text: string;
  /** What it costs her besides Pędzle, in red. */
  cost?: string;
  /** Null: bought already. */
  price: number | null;
  /** The name of the button, the same whether she can pay or not. */
  label: string;
  /** What she reads on it. */
  action?: string;
  /** Why she cannot take it, besides Pędzle: "Masz 1 z 1". */
  blocked?: string;
  onBuy: () => void;
}

const brushIcon = (scale = 2): HTMLElement => uiIcon('brush', { scale, alt: 'Pędzle' });

function card(spec: CardSpec, brushes: number): HTMLElement {
  const bought = spec.price === null;
  const short = spec.price !== null ? spec.price - brushes : 0;
  const head = create(
    'div',
    { className: 'fs-card-head' },
    create('span', {}, spec.rarity === 'goods' ? 'TOWAR' : RARITY_NAMES[spec.rarity]),
    create('span', {}, spec.kind ?? ''),
  );
  const art = create('div', { className: 'fs-card-art' }, uiIcon(spec.icon, { scale: 5 }));
  const name = create('span', { className: 'fs-card-name' }, create('b', {}, spec.name), ...(spec.level ? [create('span', { className: 'fs-card-level' }, spec.level)] : []));
  const body = create('div', { className: 'fs-card-body' }, name, create('span', { className: 'fs-card-text' }, spec.text), ...(spec.cost ? [create('span', { className: 'fs-card-cost' }, spec.cost)] : []));
  const buy = create('button', { type: 'button', className: 'fs-buy', disabled: bought || short > 0 || spec.blocked !== undefined });
  buy.setAttribute('aria-label', bought ? `${spec.name}: kupione` : spec.label);
  if (bought) buy.append('Kupione');
  else if (spec.blocked !== undefined) buy.append(spec.blocked);
  else if (short > 0) buy.append(`Brakuje ${short}`);
  else if (spec.price === 0) buy.append(spec.action ?? 'Weź · za darmo');
  else buy.append(`${spec.action ?? 'Kup'} · `, brushIcon(), String(spec.price));
  buy.classList.toggle('can', !buy.disabled);
  buy.addEventListener('click', spec.onBuy);
  const node = create('div', { className: `fs-card ${spec.rarity}${bought ? ' bought' : ''}` }, head, art, body, create('div', { className: 'fs-card-foot' }, buy));
  return node;
}

/** The plate of the Przerwa clock; mode.ts moves it on with setBreakClock. */
const breakClock = (left: number): HTMLElement =>
  create('span', { className: 'fs-chip break', title: 'Do końca Przerwy' }, uiIcon('hourglass', { scale: 2, alt: 'Przerwa' }), create('b', { className: 'fs-clock' }, clock(left)));

/** The clocks of an open window, every frame. */
export function setBreakClock(left: number): void {
  for (const node of document.querySelectorAll<HTMLElement>('#screen .fs-clock')) node.textContent = clock(left);
  for (const node of document.querySelectorAll<HTMLElement>('#screen .fs-seconds')) node.textContent = String(Math.ceil(left / 1000));
}

function windowOf(npc: StationNpc, brushes: number, left: number, close: () => void, grid: HTMLElement, footer: HTMLElement | null, extra: HTMLElement | null): HTMLElement {
  const portrait = create('img', { className: 'fs-portrait', src: `assets/portraits/${npc}.png`, alt: '' });
  const title = create('div', { className: 'fs-title' }, create('h1', { id: 'screen-title', className: 'ui-title' }, NPC_NAMES[npc]), create('span', {}, NPC_LINES[npc]));
  const money = create('span', { className: 'fs-chip money', title: 'Pędzle' }, brushIcon(3), create('b', {}, String(brushes)));
  const shut = button(null, { icon: 'close', label: 'Zamknij', onClick: close, className: 'fs-close' });
  const head = create('header', { className: 'fs-head' }, portrait, title, create('div', { className: 'fs-chips' }, ...(extra ? [extra] : []), breakClock(left), money, shut));
  // The keyboard starts on the first thing she can take.
  grid.querySelector<HTMLElement>('.fs-buy.can')?.setAttribute('data-focus', '');
  const section = create('section', { className: `fale-window fs-${npc}` }, head, grid, ...(footer ? [footer] : []));
  section.setAttribute('role', 'dialog');
  section.setAttribute('aria-labelledby', 'screen-title');
  return create('div', { className: 'ui-shade fale-shade' }, section);
}

/** What her last Los z płótna gave, shown in the artist's window; `fresh` only the first time it is drawn. */
export interface Drawn {
  event: Extract<MatchEvent, { type: 'gambled' }>;
  fresh: boolean;
}

/** The canvas taken off: what was under the cloth, on a card beside the Los (§7.9). */
function drawnCard({ event, fresh }: Drawn, me: PlayerView): HTMLElement {
  let rarity: Rarity = 'common';
  let kind = 'PUSTE';
  let art: UiIcon = 'oops';
  let name = 'Puste płótno';
  let level: string | undefined;
  let text = 'Pod chustą nic. Może następnym razem.';
  if (event.result === 'junk') {
    rarity = 'goods';
    kind = 'DROBIAZG';
    art = 'gem';
    name = event.name;
    text = 'Bez mocy, ale twój. Widać go przy twoich Ulepszeniach.';
  } else if (event.id) {
    const definition: UpgradeDefinition = UPGRADES[event.id];
    const now = levelOf(me.upgrades, event.id);
    rarity = definition.quality;
    kind = RARITY_NAMES[definition.quality];
    art = UPGRADE_ICONS[event.id] ?? GROUP_ICONS[definition.group];
    name = definition.name;
    level = cardName(event.id, Math.max(1, now)).slice(definition.name.length).trim() || undefined;
    text = definition.levels[Math.max(0, Math.min(definition.levels.length, now) - 1)] ?? '';
  }
  const head = create('div', { className: 'fs-card-head' }, create('span', {}, 'TWÓJ LOS'), create('span', {}, kind));
  const nameLine = create('span', { className: 'fs-card-name' }, create('b', {}, name), ...(level ? [create('span', { className: 'fs-card-level' }, level)] : []));
  const body = create('div', { className: 'fs-card-body' }, nameLine, create('span', { className: 'fs-card-text' }, text));
  const verdict = event.result === 'upgrade' ? 'Działa od razu!' : event.result === 'junk' ? 'Do kolekcji' : 'Nic tym razem';
  const foot = create('div', { className: 'fs-card-foot' }, create('span', { className: 'fs-drawn-verdict' }, verdict));
  const node = create('div', { className: `fs-card drawn ${rarity} result-${event.result}${fresh ? ' fresh' : ''}` }, head, create('div', { className: 'fs-card-art' }, uiIcon(art, { scale: 5 })), body, foot);
  node.setAttribute('role', 'status');
  node.setAttribute('aria-label', `Twój los: ${event.name}`);
  return node;
}

const backIn = (left: number): HTMLElement =>
  create('span', { className: 'fs-note right' }, 'Gra w tle trwa – wampiry wrócą za ', create('b', { className: 'fs-seconds' }, String(Math.ceil(left / 1000))), ' s.');

/** The window of an NPC in a Przerwa. Dadi has none: she sells at once (§7.1). */
export function shopScreen(npc: StationNpc, shop: ShopView, me: PlayerView, left: number, send: Send, close: () => void, drawn: Drawn | null = null): ScreenSpec {
  const cards: CardSpec[] = [];
  let footer: HTMLElement | null = null;
  let extra: HTMLElement | null = null;
  switch (npc) {
    case 'dadi':
      cards.push({
        rarity: 'goods',
        icon: 'garlic',
        name: 'Czosnek',
        text: shop.noGarlic ? 'Bez czosnku: nie w tej Fali.' : 'Oddech, który zmiata wampiry.',
        price: shop.garlic,
        label: `Czosnek · ${shop.garlic} Pędzli`,
        blocked: shop.noGarlic ? 'Klątwa' : me.garlic >= me.maxGarlic ? `Masz ${me.garlic} z ${me.maxGarlic}` : undefined,
        onBuy: () => send({ type: 'buy', item: 'garlic' }),
      });
      break;
    case 'hulia':
      cards.push(
        {
          rarity: 'goods',
          kind: `${me.hearts}/${me.maxHearts}`,
          icon: 'heart',
          name: 'Zupa cebulowa',
          text: '+1 serce. Gorąca, prosto z garnka.',
          price: shop.soup,
          label: `Zupa cebulowa · ${shop.soup} Pędzli`,
          blocked: me.hearts >= me.maxHearts ? 'Serca pełne' : undefined,
          onBuy: () => send({ type: 'buy', item: 'soup' }),
        },
        {
          rarity: 'goods',
          kind: 'JEDNA NARAZ',
          icon: 'onion',
          name: 'Cebula',
          text: 'Powalona, wstajesz sama po 3 s.',
          price: shop.onion,
          label: `Cebula · ${shop.onion} Pędzli`,
          blocked: me.onions >= 1 ? 'Masz już Cebulę' : undefined,
          onBuy: () => send({ type: 'buy', item: 'onion' }),
        },
      );
      break;
    case 'sovereign': {
      shop.cards.forEach((offer, index) => {
        if (!offer) {
          cards.push({ rarity: 'common', icon: 'check', name: 'Kupione', text: 'Ta karta jest już twoja.', price: null, label: 'Kupione', onBuy: () => undefined });
          return;
        }
        const definition: UpgradeDefinition = UPGRADES[offer.id];
        const curse = definition.group === 'curse';
        const [gain, cost] = curse ? splitCurse(nextLevelText(me.upgrades, offer.id)) : [nextLevelText(me.upgrades, offer.id), undefined];
        const name = cardName(offer.id, offer.level);
        cards.push({
          rarity: curse ? 'curse' : definition.quality,
          kind: curse ? 'ZA DARMO' : undefined,
          icon: UPGRADE_ICONS[offer.id] ?? GROUP_ICONS[definition.group],
          name: definition.name,
          level: name.slice(definition.name.length).trim() || undefined,
          text: gain,
          cost: curse ? `${cost ?? ''} Działa tylko na ciebie.`.trim() : undefined,
          price: offer.price,
          label: `${name} · ${curse ? 'Klątwa, za darmo' : `${offer.price} Pędzli`}`,
          onBuy: () => send({ type: 'buy', item: 'card', card: index }),
        });
      });
      if (shop.red !== null) {
        cards.push({
          rarity: 'rare',
          kind: 'STAŁA OFERTA',
          icon: 'red',
          name: UPGRADES.red.name,
          level: 'I',
          text: UPGRADES.red.levels[0]!,
          price: shop.red,
          label: `${cardName('red', 1)} · ${shop.red} Pędzli`,
          onBuy: () => send({ type: 'buy', item: 'red' }),
        });
      }
      // On a phone it sits up in the head, where the footer has no room.
      const reroll = (where: string): HTMLButtonElement => {
        const node = create('button', { type: 'button', className: `ui-dark fs-reroll ${where}`, disabled: me.brushes < shop.reroll }, icon('reroll', 18), 'Przelosuj · ', brushIcon(), String(shop.reroll));
        node.setAttribute('aria-label', `Przelosuj · ${shop.reroll} Pędzli`);
        node.addEventListener('click', () => send({ type: 'reroll' }));
        return node;
      };
      extra = reroll('in-head');
      footer = create('footer', { className: 'fs-foot' }, reroll('in-foot'), create('span', { className: 'fs-note' }, 'Każde kolejne losowanie drożeje. Twoja trójka jest tylko twoja.'), backIn(left));
      break;
    }
    case 'artist':
      cards.push({
        rarity: 'epic',
        kind: 'LOS',
        icon: 'oops',
        name: 'Los z płótna',
        text: 'Zdejmuje chustę: może nic, może drobiazg, może Ulepszenie.',
        cost: 'Każdy kolejny Los w meczu drożeje.',
        price: shop.gamble,
        label: `Los z płótna · ${shop.gamble} Pędzli`,
        action: 'Losuj',
        onBuy: () => send({ type: 'gamble' }),
      });
      break;
  }
  if (!footer) footer = create('footer', { className: 'fs-foot' }, backIn(left));
  const shown = cards.map((spec) => card(spec, me.brushes));
  if (npc === 'artist' && drawn) shown.push(drawnCard(drawn, me));
  const grid = create('div', { className: `fs-cards count-${shown.length}` }, ...shown);
  return { id: 'fale-shop', title: NPC_NAMES[npc], backdrop: 'dim', buttons: [], onBack: close, view: windowOf(npc, me.brushes, left, close, grid, footer, extra) };
}

/** "−1 serce, ale +50% Pędzli…" → what she gets, and what it costs her. */
function splitCurse(text: string): [string, string | undefined] {
  const at = text.indexOf(', ale ');
  if (at < 0) return [text, undefined];
  const cost = text.slice(0, at);
  const gain = text.slice(at + 6);
  return [`Nagroda: ${gain}`, `Koszt: ${cost}.`];
}

/** A small window of the match: Pauza and the menu. */
function smallWindow(className: string, iconName: UiIcon, title: string, lines: (string | Node)[], ...content: Node[]): HTMLElement {
  const head = create('header', { className: 'fs-small-head' }, create('span', { className: 'fs-small-icon' }, uiIcon(iconName, { scale: 4 })), create('h1', { id: 'screen-title', className: 'ui-title' }, title));
  const section = create('section', { className: `fale-window small ${className}` }, head, ...lines.map((line) => create('p', { className: 'fs-lead' }, line)), ...content);
  section.setAttribute('role', 'dialog');
  section.setAttribute('aria-labelledby', 'screen-title');
  return create('div', { className: 'ui-shade fale-shade' }, section);
}

/** Pauza of a Przerwa (§10): the one who paused resumes; the others after 15 s. */
export function pauseScreen(by: string, canResume: boolean, wait: number, elapsed: number, longest: number, send: Send): ScreenSpec {
  const resume = button(canResume ? 'Wznów' : `Wznów · za ${Math.ceil(wait / 1000)} s`, { kind: 'main', className: 'fs-wide', disabled: !canResume, label: 'Wznów', onClick: () => send({ type: 'resume' }) });
  const share = Math.max(0, Math.min(100, Math.round(((longest - elapsed) / longest) * 100)));
  const fill = create('span');
  fill.style.width = `${share}%`;
  const bar = create('div', { className: 'fs-pause-bar' }, fill, create('b', {}, `Najwyżej jeszcze ${clock(Math.max(0, longest - elapsed))}`));
  return {
    id: 'fale-pause',
    title: `Pauza – ${by}`,
    backdrop: 'dim',
    buttons: [],
    view: smallWindow('fs-pause', 'hourglass', `Pauza – ${by}`, ['Gra stoi dla całej drużyny. Wampiry też czekają.', canResume ? 'Możesz wznowić grę.' : 'Wznowić może ten, kto zatrzymał. Pozostali – po 15 s.'], bar, resume),
  };
}

export interface GameMenuSpec {
  /** "Fala 3", "Przerwa przed Falą 4". */
  when: string;
  district: string;
  inBreak: boolean;
  pauseUsed: boolean;
  onBack: () => void;
  onPause: () => void;
  onQuit: () => void;
}

/** Over the game, which goes on (§10): back to it, the Pauza of a Przerwa, or out of the match. */
export function gameMenuScreen(spec: GameMenuSpec): ScreenSpec {
  const back = button('Wróć do gry', { kind: 'main', className: 'fs-wide', onClick: spec.onBack });
  const pause = button('Pauza', { icon: 'pause', className: 'fs-wide', disabled: !spec.inBreak || spec.pauseUsed, onClick: spec.onPause });
  pause.append(create('small', {}, spec.inBreak ? (spec.pauseUsed ? 'już użyta w tej Przerwie' : 'raz na Przerwę · najwyżej 2 min') : 'tylko w Przerwie'));
  const quit = button('Opuść mecz', { icon: 'logout', className: 'fs-wide fs-quit', onClick: spec.onQuit });
  const lines = [
    create('span', {}, `${spec.when} · ${spec.district}`),
    spec.inBreak ? 'W Przerwie możesz raz zatrzymać grę dla wszystkich.' : 'Mecz toczy się dalej, gdy to menu jest otwarte.',
  ];
  return {
    id: 'fale-menu',
    title: 'Mecz trwa',
    backdrop: 'dim',
    buttons: [],
    onBack: spec.onBack,
    view: smallWindow('fs-menu', 'vampire', 'Mecz trwa', lines, create('div', { className: 'fs-stack' }, back, pause, quit), create('p', { className: 'fs-note' }, 'Drużyna gra dalej bez ciebie.')),
  };
}

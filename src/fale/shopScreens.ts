import type { StationNpc } from '../district/types';
import type { MarketNpc } from '../land/types';
import type { ClientMessage, PlayerView, ShopView } from '../sim/protocol';
import type { MatchEvent } from '../sim/match';
import { cardName, isCurse, levelOf, QUALITY_NAMES, nextLevelText, UPGRADE_IDS, UPGRADES, type UpgradeDefinition, type UpgradeId } from '../sim/upgrades';
import { falePhrase, MEAL_IDS, MEAL_TEXTS, type MealId } from '../sim/meals';
import { MEALS, SHOP } from '../config/gameplay';
import { create } from '../ui/dom';
import { button, icon } from '../ui/menu/kit';
import type { ScreenSpec } from '../ui/screens';
import { clock, uiIcon, type UiIcon } from './ui';

/**
 * The windows of a match in Fale, as on the canvas: an NPC of a Przerwa with her cards (§7.1, §7.2, §7.9), the Pauza
 * (§10) and the menu over the game, which goes on. The game is still seen, dimmed, behind them.
 */

/** Everyone with a window: of a Przerwa and of the Nocny targ. */
type Seller = MarketNpc | StationNpc;

export const NPC_NAMES: Record<Seller, string> = { dadi: 'Dadi', hulia: 'Hulia', sovereign: 'Sovereign', artist: 'Uliczny artysta', safed: 'Safed', stanislaw: 'Pan Stanisław' };

const NPC_LINES: Record<Seller, string> = {
  dadi: '„Weź czosnek, dziecko. Bez niego nie wracaj.”',
  hulia: '„Mysza! Zupa cebulowa stawia na nogi. Cebula — nawet z ziemi.”',
  sovereign: '„Trzy rzeczy, tylko dla ciebie. Reszta to już twoja sprawa.”',
  artist: '„Płótno pod chustą. Co pod nią? Nie wiem i ja.”',
  safed: '„Nie pasuje do kolekcji? Wezmę. Kupon na coś lepszego oprawisz u Sovereigna.”',
  stanislaw: '„Niech pani siada. Zaraz coś pani podam, póki ciepłe.”',
};
/** Hulia when she sells her nothing (§19). */
const HULIA_NO = {
  offended: { line: '„Jadłaś u Stanisława? To niech on cię karmi.”', blocked: 'Hulia obrażona' },
  foodie: { line: '„Znam ja takich łasuchów. Garnek zostaje zamknięty.”', blocked: 'Nie dla Łasucha' },
} as const;

export const REFUSALS: Record<string, string> = {
  brushes: 'Za mało Pędzli.',
  full: 'Masz już tyle, ile uniesiesz.',
  far: 'Podejdź bliżej Stanowiska.',
  closed: 'Sklep jest zamknięty.',
  curse: 'Bez czosnku: Dadi nic ci nie sprzeda.',
  eaten: 'W tej Przerwie Pan Stanisław już nic ci nie poda.',
  offended: 'Hulia jest obrażona: jadłaś u Pana Stanisława.',
  foodie: 'Łasuchowi Hulia nic nie sprzeda.',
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

export interface CardSpec {
  rarity: Rarity;
  /** Top right of the card: STAŁA OFERTA, ZA DARMO. */
  kind?: string;
  icon: UiIcon | HTMLElement;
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
  /** Another way to pay, under the first: a Kupon. */
  second?: { label: string; action: string; onBuy: () => void };
}

export const brushIcon = (scale = 2): HTMLElement => uiIcon('brush', { scale, alt: 'Pędzle' });

export function card(spec: CardSpec, brushes: number): HTMLElement {
  const bought = spec.price === null;
  const short = spec.price !== null ? spec.price - brushes : 0;
  const head = create(
    'div',
    { className: 'fs-card-head' },
    create('span', {}, spec.rarity === 'goods' ? 'TOWAR' : RARITY_NAMES[spec.rarity]),
    create('span', {}, spec.kind ?? ''),
  );
  const art = create('div', { className: 'fs-card-art' }, typeof spec.icon === 'string' ? uiIcon(spec.icon, { scale: 5 }) : spec.icon);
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
  if (spec.second && !bought) {
    const { label, action, onBuy } = spec.second;
    const other = create('button', { type: 'button', className: 'fs-buy can coupon' }, action);
    other.setAttribute('aria-label', label);
    other.addEventListener('click', onBuy);
    buy.after(other);
  }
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

/** `left`: until the Przerwa ends; null where the time stands still. */
export function windowOf(npc: Seller, brushes: number, left: number | null, close: () => void, grid: HTMLElement, footer: HTMLElement | null, extra: HTMLElement | null, line = NPC_LINES[npc]): HTMLElement {
  const portrait = create('img', { className: 'fs-portrait', src: `assets/portraits/${npc}.png`, alt: '' });
  const title = create('div', { className: 'fs-title' }, create('h1', { id: 'screen-title', className: 'ui-title' }, NPC_NAMES[npc]), create('span', {}, line));
  const money = create('span', { className: 'fs-chip money', title: 'Pędzle' }, brushIcon(3), create('b', {}, String(brushes)));
  const shut = button(null, { icon: 'close', label: 'Zamknij', onClick: close, className: 'fs-close' });
  const head = create('header', { className: 'fs-head' }, portrait, title, create('div', { className: 'fs-chips' }, ...(extra ? [extra] : []), ...(left === null ? [] : [breakClock(left)]), money, shut));
  // The keyboard starts on the first thing she can take.
  grid.querySelector<HTMLElement>('.fs-buy.can')?.setAttribute('data-focus', '');
  const section = create('section', { className: `fale-window fs-${npc}` }, head, grid, ...(footer ? [footer] : []));
  section.setAttribute('role', 'dialog');
  section.setAttribute('aria-labelledby', 'screen-title');
  return create('div', { className: 'ui-shade fale-shade' }, section);
}

/** The reel of a Los z płótna or a Posiłek: canvases or dishes roll under the marker, slow down and stop on what she got. */
export const REEL = { time: 4500, tile: 112, count: 46, stop: 39 } as const;

interface ReelTile {
  icon: UiIcon;
  name: string;
  rarity: Rarity;
  blank: boolean;
}

/** What her last Los z płótna or Posiłek gave, shown in the window it came from; `fresh` only the first time its card is drawn. */
export interface Drawn {
  event: Extract<MatchEvent, { type: 'gambled' | 'meal' }>;
  fresh: boolean;
  /** performance.now() when it came: the reel rolls for REEL.time from then. */
  at: number;
  tiles: ReelTile[];
  /** Where in its tile the marker stops, in px from the middle: never quite the same. */
  offset: number;
}

export const spinning = (drawn: Drawn, now = performance.now()): boolean => now - drawn.at < REEL.time;

const upgradeTile = (id: UpgradeId): ReelTile => {
  const definition: UpgradeDefinition = UPGRADES[id];
  return { icon: UPGRADE_ICONS[id] ?? GROUP_ICONS[definition.group], name: definition.name, rarity: definition.quality, blank: false };
};
const BLANK_TILE: ReelTile = { icon: 'oops', name: 'Puste płótno', rarity: 'common', blank: true };

/** A canvas as the odds of the artist give them (§7.9), only for the show: the server has drawn already. */
function randomTile(): ReelTile {
  const odds = Object.entries(SHOP.gambleOdds) as [keyof typeof SHOP.gambleOdds, number][];
  let left = Math.random() * odds.reduce((sum, [, weight]) => sum + weight, 0);
  const outcome = odds.find(([, weight]) => (left -= weight) < 0)?.[0] ?? 'blank';
  if (outcome === 'blank') return BLANK_TILE;
  if (outcome === 'junk') return { icon: 'gem', name: 'Drobiazg', rarity: 'goods', blank: false };
  const quality = outcome === 'plain' ? (Math.random() < 0.6 ? 'common' : 'rare') : outcome;
  const ids = UPGRADE_IDS.filter((id) => !isCurse(id) && UPGRADES[id].quality === quality);
  return ids.length > 0 ? upgradeTile(ids[Math.floor(Math.random() * ids.length)]!) : BLANK_TILE;
}

const mealTile = (id: MealId, rarity: Rarity): ReelTile => ({ icon: `meal-${id}`, name: MEAL_TEXTS[id].name, rarity, blank: false });
const anyMeal = (): MealId => MEAL_IDS[Math.floor(Math.random() * MEAL_IDS.length)]!;

/** A dish as the odds of Pan Stanisław give them (§19), only for the show too. */
function randomMeal(): ReelTile {
  const odds = Object.entries(MEALS.odds) as [keyof typeof MEALS.odds, number][];
  let left = Math.random() * odds.reduce((sum, [, weight]) => sum + weight, 0);
  return mealTile(anyMeal(), odds.find(([, weight]) => (left -= weight) < 0)?.[0] ?? 'common');
}

const resultTile = (event: Extract<MatchEvent, { type: 'gambled' }>): ReelTile =>
  event.id ? upgradeTile(event.id) : event.result === 'junk' ? { icon: 'gem', name: event.name, rarity: 'goods', blank: false } : BLANK_TILE;

/** A new draw: its reel, with what she got under the marker and, now and then, something grand just past it. */
export function drawnOf(event: Drawn['event']): Drawn {
  const meal = event.type === 'meal';
  const tiles = Array.from({ length: REEL.count }, meal ? randomMeal : randomTile);
  tiles[REEL.stop] = meal ? mealTile(event.id, event.quality) : resultTile(event);
  if (Math.random() < 0.4) {
    const grand = UPGRADE_IDS.filter((id) => !isCurse(id) && UPGRADES[id].quality === 'legendary');
    const beside = meal ? mealTile(anyMeal(), 'legendary') : grand.length > 0 ? upgradeTile(grand[Math.floor(Math.random() * grand.length)]!) : null;
    if (beside) tiles[REEL.stop + (Math.random() < 0.5 ? 1 : -1)] = beside;
  }
  return { event, fresh: true, at: performance.now(), tiles, offset: (Math.random() * 2 - 1) * REEL.tile * 0.36 };
}

/** The reel while it rolls; it goes on from where it is now even when the window is drawn again. */
function reelView(drawn: Drawn, onTick: () => void, onSkip: () => void): HTMLElement {
  const tiles = drawn.tiles.map(({ icon: art, name, rarity, blank }) =>
    create('div', { className: `fs-reel-tile ${rarity}${blank ? ' blank' : ''}` }, create('span', { className: 'fs-reel-art' }, uiIcon(art, { scale: 4 })), create('span', { className: 'fs-reel-name' }, name)),
  );
  const strip = create('div', { className: 'fs-reel-strip' }, ...tiles);
  strip.style.setProperty('--tile', `${REEL.tile}px`);
  const reel = create('div', { className: 'fs-reel' }, strip, create('i', { className: 'fs-reel-marker' }));
  reel.setAttribute('aria-hidden', 'true');
  const skip = button('Pomiń', { onClick: onSkip, className: 'fs-reel-skip' });
  const wrap = create('div', { className: 'fs-reel-wrap' }, reel, create('div', { className: 'fs-reel-foot' }, create('span', { className: 'fs-note' }, drawn.event.type === 'meal' ? 'Pan Stanisław podnosi pokrywkę…' : 'Artysta zdejmuje chustę…'), skip));
  wrap.setAttribute('role', 'status');
  wrap.setAttribute('aria-label', 'Losowanie');
  requestAnimationFrame(() => {
    if (!strip.isConnected) return;
    const middle = reel.clientWidth / 2;
    const end = -(REEL.stop * REEL.tile + REEL.tile / 2 + drawn.offset - middle);
    const start = middle - REEL.tile * 1.5;
    const roll = strip.animate([{ transform: `translateX(${start}px)` }, { transform: `translateX(${end}px)` }], {
      duration: REEL.time,
      easing: 'cubic-bezier(0.08, 0.75, 0.16, 1)',
      fill: 'forwards',
    });
    roll.currentTime = Math.min(REEL.time, performance.now() - drawn.at);
    // A tick for each canvas that passes the marker.
    let passed = -1;
    const tick = (): void => {
      if (!strip.isConnected || roll.playState === 'finished') return;
      const progress = roll.effect?.getComputedTiming().progress ?? 0;
      const x = start + (end - start) * progress;
      const under = Math.floor((middle - x) / REEL.tile);
      if (passed >= 0 && under !== passed) onTick();
      passed = under;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  return wrap;
}

/** The canvas taken off: what was under the cloth, on a card beside the Los (§7.9). */
function drawnCard({ event, fresh }: Drawn, me: PlayerView): HTMLElement {
  if (event.type === 'meal') return mealCard(event, fresh, me);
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
  const verdict = event.result === 'upgrade' ? 'Działa od razu!' : event.result === 'junk' ? 'Do kolekcji' : 'Nic tym razem';
  return drawnFrame({ title: 'TWÓJ LOS', said: `Twój los: ${event.name}`, className: `${rarity} result-${event.result}`, fresh, kind, art, name, level, text, verdict });
}

/** What Pan Stanisław has served: what it does, and for how long together with what she had of it. */
function mealCard({ id, quality, waves }: Extract<MatchEvent, { type: 'meal' }>, fresh: boolean, me: PlayerView): HTMLElement {
  const { name, text } = MEAL_TEXTS[id];
  const all = me.meals[id] ?? waves;
  const verdict = all > waves ? `Razem na ${falePhrase(all)}` : `Na ${falePhrase(waves)}`;
  return drawnFrame({ title: 'SMACZNEGO', said: `Twój Posiłek: ${name}, na ${falePhrase(waves)}`, className: `${quality} result-upgrade`, fresh, kind: RARITY_NAMES[quality], art: `meal-${id}`, name, text, verdict });
}

interface DrawnFrame {
  title: string;
  /** Read out instead of the card. */
  said: string;
  className: string;
  fresh: boolean;
  kind: string;
  art: UiIcon;
  name: string;
  level?: string | undefined;
  text: string;
  verdict: string;
}

function drawnFrame({ title, said, className, fresh, kind, art, name, level, text, verdict }: DrawnFrame): HTMLElement {
  const head = create('div', { className: 'fs-card-head' }, create('span', {}, title), create('span', {}, kind));
  const nameLine = create('span', { className: 'fs-card-name' }, create('b', {}, name), ...(level ? [create('span', { className: 'fs-card-level' }, level)] : []));
  const body = create('div', { className: 'fs-card-body' }, nameLine, create('span', { className: 'fs-card-text' }, text));
  const foot = create('div', { className: 'fs-card-foot' }, create('span', { className: 'fs-drawn-verdict' }, verdict));
  const node = create('div', { className: `fs-card drawn ${className}${fresh ? ' fresh' : ''}` }, head, create('div', { className: 'fs-card-art' }, uiIcon(art, { scale: 5 })), body, foot);
  node.setAttribute('role', 'status');
  node.setAttribute('aria-label', said);
  return node;
}

const backIn = (left: number): HTMLElement =>
  create('span', { className: 'fs-note right' }, 'Gra w tle trwa – wampiry wrócą za ', create('b', { className: 'fs-seconds' }, String(Math.ceil(left / 1000))), ' s.');

/** The window of an NPC in a Przerwa. Dadi has none: she sells at once (§7.1). */
/** `reel`: a Los z płótna that is rolling, with a tick for each canvas and a way to skip to its end. */
export interface ReelHooks {
  onTick: () => void;
  onSkip: () => void;
}

export function shopScreen(npc: StationNpc, shop: ShopView, me: PlayerView, left: number, send: Send, close: () => void, drawn: Drawn | null = null, reel: ReelHooks | null = null): ScreenSpec {
  const cards: CardSpec[] = [];
  let footer: HTMLElement | null = null;
  let extra: HTMLElement | null = null;
  const huliaNo = npc === 'hulia' && shop.hulia ? HULIA_NO[shop.hulia] : null;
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
          blocked: huliaNo?.blocked ?? (me.hearts >= me.maxHearts ? 'Serca pełne' : undefined),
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
          blocked: huliaNo?.blocked ?? (me.onions >= 1 ? 'Masz już Cebulę' : undefined),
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
    case 'stanislaw':
      cards.push({
        rarity: 'goods',
        kind: `ZOSTAŁO: ${shop.mealsLeft}`,
        icon: 'meal-broth',
        name: 'Posiłek',
        text: `Podnosi pokrywkę: jeden z ${MEAL_IDS.length} Posiłków, na 1 do ${MEALS.waves.legendary} Fal.`,
        cost: shop.hulia === 'foodie' ? undefined : 'Hulia się obrazi: w tej i następnej Przerwie nic ci nie sprzeda.',
        price: shop.meal,
        label: `Posiłek · ${shop.meal} Pędzli`,
        action: 'Losuj',
        blocked: shop.mealsLeft === 0 ? 'Do następnej Przerwy' : undefined,
        onBuy: () => send({ type: 'meal' }),
      });
      break;
  }
  if (!footer) footer = create('footer', { className: 'fs-foot' }, backIn(left));
  const shown = cards.map((spec) => card(spec, me.brushes));
  const rolling = drawn !== null && reel !== null && spinning(drawn);
  if (drawn && !rolling) shown.push(drawnCard(drawn, me));
  const grid = rolling ? create('div', { className: 'fs-cards count-1' }, reelView(drawn, reel.onTick, reel.onSkip)) : create('div', { className: `fs-cards count-${shown.length}` }, ...shown);
  return { id: 'fale-shop', title: NPC_NAMES[npc], backdrop: 'dim', buttons: [], onBack: close, view: windowOf(npc, me.brushes, left, close, grid, footer, extra, huliaNo?.line) };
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
export function smallWindow(className: string, iconName: UiIcon, title: string, lines: (string | Node)[], ...content: Node[]): HTMLElement {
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

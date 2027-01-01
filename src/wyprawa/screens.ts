/** The windows of a Wyprawa: the stalls of the Nocny targ, the menu over the game, the summary. */
import { LOBBY_SIZE } from '../sim/protocol';
import { MARKET } from '../config/expedition';
import type { Tie } from '../sim/friends';
import type { MarketNpc } from '../land/types';
import { awardsOf, breadReward, endCard, rewardItem, shortStanding } from '../fale/rankingScreens';
import { brushIcon, card, NPC_NAMES, smallWindow, windowOf, type CardSpec } from '../fale/shopScreens';
import { heartCount, uiIcon } from '../fale/ui';
import { QUALITY_COLORS } from '../fale/hud';
import type { ClassId } from '../sim/classes';
import { DEFAULT_CLASS } from '../sim/classes';
import { copiesOf, CURSE_IDS, CURSES, FIND_IDS, isHeld, LOOT_IDS, lootOf, scaleText, WEAPON_FINDS, type LootId } from '../sim/expedition/finds';
import { canGive, slotFor } from '../sim/expedition/loot';
import { couponFor } from '../sim/expedition/market';
import type { RunSummary, TravellerSummary } from '../sim/expedition/result';
import type { Coupons, Offer, RunEvent, Trade } from '../sim/expedition/state';
import type { MarketView, MineView, TravellerView } from '../sim/expedition/wire';
import type { Look } from '../sim/looks';
import type { Arms } from '../sim/player';
import { formatTime } from '../sim/ranking';
import { QUALITIES, type Quality } from '../sim/upgrades';
import { create } from '../ui/dom';
import { button, icon } from '../ui/menu/kit';
import type { ScreenSpec } from '../ui/screens';
import { lootIcon } from './lootIcons';
import { rewardLines } from './rewards';
import { findRows } from './RunHud';

export type Gambled = Extract<RunEvent, { type: 'gambled' }>;

export interface MarketSpec {
  npc: MarketNpc;
  market: MarketView;
  mine: MineView;
  me: TravellerView;
  arms: Arms | null;
  /** What her last Hazard gave, while the window is open. */
  drawn: Gambled | null;
  trade: (trade: Trade) => void;
  close: () => void;
}

const sold = (): CardSpec => ({ rarity: 'common', icon: 'check', name: 'Kupione', text: 'To już jest twoje.', price: null, label: 'Kupione', onBuy: () => undefined });

export const COUPON_NAMES: Record<Quality, string> = { common: 'Zwykły', rare: 'Rzadki', epic: 'Epicki', legendary: 'Legendarny' };

/** How many Kupony of each quality she has. */
function couponChips(coupons: Coupons): HTMLElement {
  const chips = QUALITIES.map((quality) => {
    const chip = create('span', { className: `run-coupon${coupons[quality] > 0 ? '' : ' none'}`, title: `Kupon: ${COUPON_NAMES[quality]}` }, create('span', {}, COUPON_NAMES[quality]), create('b', {}, String(coupons[quality])));
    chip.style.setProperty('--quality', QUALITY_COLORS[quality]);
    return chip;
  });
  const node = create('div', { className: 'run-coupons' }, ...chips);
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', 'Twoje Kupony');
  return node;
}

/** What Safed would take, one under another: a tap chooses, and only „Oddaj” gives it away. */
function swapList(mine: MineView, arms: Arms | null, trade: (trade: Trade) => void): { list: HTMLElement; give: HTMLButtonElement } {
  const give = button('Wybierz, co oddajesz', { kind: 'main', className: 'run-give', disabled: true });
  let chosen: number | null = null;
  give.addEventListener('click', () => {
    if (chosen === null) return;
    const at = chosen;
    // One tap, one thing: the next one is chosen anew.
    chosen = null;
    give.disabled = true;
    trade({ deal: 'swap', at });
  });
  const rows = LOOT_IDS.flatMap((id, at) => {
    if (!canGive({ finds: mine.finds, slots: arms?.slots ?? [null, null], onions: mine.onions }, id)) return [];
    const { name, quality, short } = lootOf(id);
    const count = isHeld(id) ? 1 : (mine.finds[id] ?? 1);
    const spare = isHeld(id) || id === 'onion' ? 0 : count - copiesOf(mine.finds, id);
    const row = create(
      'button',
      { type: 'button', className: 'run-swap' },
      lootIcon(id, 2),
      create('span', {}, create('b', {}, count > 1 ? `${name} ×${count}` : name), create('small', {}, spare > 0 ? `${short} · nadmiar: ${spare}` : short)),
      create('span', { className: 'run-swap-for' }, `Kupon: ${COUPON_NAMES[quality]}`),
    );
    row.style.setProperty('--quality', QUALITY_COLORS[quality]);
    row.setAttribute('aria-pressed', 'false');
    row.addEventListener('click', () => {
      chosen = at;
      for (const other of rows) other.setAttribute('aria-pressed', String(other === row));
      give.disabled = false;
      (give.querySelector('span') ?? give).textContent = `Oddaj: ${name}`;
    });
    return [row];
  });
  rows[0]?.setAttribute('data-focus', '');
  return { list: create('div', { className: 'run-swaps' }, ...(rows.length > 0 ? rows : [create('p', { className: 'fale-reward-none' }, 'Nie masz nic, co Safed mogłaby wziąć.')])), give };
}

/** The window of a stall (docs/Wyprawa-multiplayer.md, Nocny targ). */
export function marketScreen({ npc, market, mine, me, arms, drawn, trade, close }: MarketSpec): ScreenSpec {
  const cards: CardSpec[] = [];
  let extra: HTMLElement | null = null;
  const loot = ({ loot: id, price }: Offer, more: Partial<CardSpec> & Pick<CardSpec, 'onBuy'>): CardSpec => {
    const { name, quality, text } = lootOf(id);
    return { rarity: quality, icon: lootIcon(id, 4), name, text: `${text} ${scaleText(id)}`.trim(), price, label: `${name} · ${price} Pędzli`, ...more };
  };
  // With both places full the one a new Broń replaces falls to the ground, where a friend may take it.
  const replaced = arms ? arms.slots[slotFor(arms)] : null;
  const dropped = replaced ? { cost: `Odłożysz: ${WEAPON_FINDS[replaced].name}.` } : {};
  switch (npc) {
    case 'sovereign': {
      market.cards.forEach((offer, at) => {
        const have = offer && !isHeld(offer.loot) ? (mine.finds[offer.loot] ?? 0) : 0;
        const coupon = offer && couponFor(mine.coupons, lootOf(offer.loot).quality);
        const second = offer && coupon ? { second: { label: `${lootOf(offer.loot).name} · za Kupon: ${COUPON_NAMES[coupon]}`, action: `Kupon: ${COUPON_NAMES[coupon]}`, onBuy: () => trade({ deal: 'coupon', at }) } } : {};
        cards.push(offer ? loot(offer, { ...(have > 0 ? { level: `masz ${have}` } : {}), ...(isHeld(offer.loot) ? dropped : {}), ...second, onBuy: () => trade({ deal: 'card', at }) }) : sold());
      });
      const reroll = create('button', { type: 'button', className: 'ui-dark fs-reroll run-reroll', disabled: mine.brushes < market.reroll }, icon('reroll', 18), 'Przelosuj · ', brushIcon(), String(market.reroll));
      reroll.setAttribute('aria-label', `Przelosuj · ${market.reroll} Pędzli`);
      reroll.addEventListener('click', () => trade({ deal: 'reroll', at: 0 }));
      extra = create('div', { className: 'run-extra' }, couponChips(mine.coupons), reroll);
      break;
    }
    case 'dadi':
      market.weapons.forEach((offer, at) => cards.push(offer ? loot(offer, { kind: 'BROŃ', ...(mine.finds.crasher ? { cost: 'Z HeadCrasherem™ nie zadziała.' } : dropped), onBuy: () => trade({ deal: 'weapon', at }) }) : sold()));
      break;
    case 'safed':
      extra = couponChips(mine.coupons);
      break;
    case 'hulia':
      cards.push(
        {
          rarity: 'goods',
          kind: `${heartCount(me.hearts)}/${me.maxHearts}`,
          icon: 'heart',
          name: 'Zupa cebulowa',
          text: `Leczy wszystkie serca, teraz ${heartCount(me.maxHearts - me.hearts)}.`,
          price: market.soup,
          label: `Zupa cebulowa · ${market.soup} Pędzli`,
          blocked: me.hearts >= me.maxHearts ? 'Serca pełne' : undefined,
          onBuy: () => trade({ deal: 'soup', at: 0 }),
        },
        {
          rarity: 'goods',
          kind: 'JEDNA NARAZ',
          icon: 'onion',
          name: 'Cebula',
          text: lootOf('onion').text,
          price: market.onion,
          label: `Cebula · ${market.onion} Pędzli`,
          blocked: mine.onions > 0 ? 'Masz już Cebulę' : undefined,
          onBuy: () => trade({ deal: 'onion', at: 0 }),
        },
        ...CURSE_IDS.flatMap((id, at): CardSpec[] =>
          mine.curses[id]
            ? [
                {
                  rarity: 'curse',
                  kind: 'LECZENIE',
                  icon: lootIcon('curse', 4),
                  name: `Zdejmij: ${CURSES[id].name}`,
                  text: CURSES[id].text,
                  price: market.cure,
                  label: `Zdejmij: ${CURSES[id].name} · ${market.cure} Pędzli`,
                  action: 'Zdejmij',
                  onBuy: () => trade({ deal: 'cure', at }),
                },
              ]
            : [],
        ),
      );
      break;
    case 'artist':
      cards.push({
        rarity: 'epic',
        kind: 'HAZARD',
        icon: 'canvas',
        name: 'Los z płótna',
        text: gambleText(),
        cost: 'Każdy kolejny Los drożeje.',
        price: market.gamble,
        label: `Los z płótna · ${market.gamble} Pędzli`,
        action: 'Losuj',
        onBuy: () => trade({ deal: 'gamble', at: 0 }),
      });
      break;
  }
  const nodes = cards.map((spec) => card(spec, mine.brushes));
  if (npc === 'artist' && drawn) nodes.push(drawnCard(drawn));
  const swaps = npc === 'safed' ? swapList(mine, arms, trade) : null;
  const grid = swaps ? swaps.list : create('div', { className: `fs-cards count-${Math.min(4, nodes.length)}` }, ...nodes);
  const footer = create('footer', { className: `fs-foot${swaps ? ' giving' : ''}` }, create('span', { className: 'fs-note' }, npc === 'safed' ? 'Oddajesz 1 sztukę, dostajesz 1 Kupon tej samej jakości. Sovereign przyjmie go za kartę tej jakości albo gorszej.' : npc === 'sovereign' || npc === 'dadi' ? 'Oferta jest tylko twoja. Czas stoi, wybierz spokojnie.' : 'Czas stoi, a wampiry tu nie wchodzą.'), ...(swaps ? [swaps.give] : []));
  return { id: 'run-market', title: NPC_NAMES[npc], backdrop: 'dim', buttons: [], onBack: close, view: windowOf(npc, mine.brushes, null, close, grid, footer, extra) };
}

/** What the canvas may hide, as the odds have it. */
function gambleText(): string {
  const { gambleOdds: odds } = MARKET;
  const all = Object.values(odds).reduce((sum, one) => sum + one, 0);
  const part = (weight: number): string => `${Math.round((weight / all) * 100)}%`;
  return `Znalezisko ${part(all - odds.blank - odds.junk)}, drobiazg ${part(odds.junk)}, nic ${part(odds.blank)}.`;
}

function drawnCard({ loot, name }: Gambled): HTMLElement {
  const found = loot ? lootOf(loot) : null;
  const title = found?.name ?? name ?? 'Puste płótno';
  const node = create(
    'div',
    { className: `fs-card drawn ${found?.quality ?? (name ? 'goods' : 'common')} fresh` },
    create('div', { className: 'fs-card-head' }, create('span', {}, 'TWÓJ LOS')),
    create('div', { className: 'fs-card-art' }, loot ? lootIcon(loot, 4) : uiIcon(name ? 'trinket' : 'canvas-empty', { scale: 5 })),
    create('div', { className: 'fs-card-body' }, create('span', { className: 'fs-card-name' }, create('b', {}, title)), create('span', { className: 'fs-card-text' }, found?.short ?? (name ? 'Ładne. Do niczego.' : 'Pod chustą nic. Może następnym razem.'))),
    create('div', { className: 'fs-card-foot' }, create('span', { className: 'fs-drawn-verdict' }, found ? 'Działa od razu!' : 'Nic tym razem')),
  );
  node.setAttribute('role', 'status');
  node.setAttribute('aria-label', `Twój los: ${title}`);
  return node;
}

export interface RunMenuSpec {
  where: string;
  mine: MineView | null;
  onBack: () => void;
  onQuit: () => void;
}

/** Over the game, which goes on: what she has found, back, or out for good. */
export function runMenuScreen({ where, mine, onBack, onQuit }: RunMenuSpec): ScreenSpec {
  const rows = mine ? findRows(mine, true) : [];
  const back = button('Wróć do gry', { kind: 'main', className: 'fs-wide', onClick: onBack });
  back.dataset['focus'] = '';
  const quit = button('Opuść Wyprawę', { icon: 'logout', className: 'fs-wide fs-quit', onClick: onQuit });
  return {
    id: 'run-menu',
    title: 'Wyprawa trwa',
    backdrop: 'dim',
    buttons: [],
    onBack,
    view: smallWindow(
      'fs-menu run-menu',
      'vampire',
      'Wyprawa trwa',
      [where, 'Gra toczy się dalej, gdy to menu jest otwarte.'],
      create('div', { className: 'fs-stack' }, back, quit),
      ...(rows.length > 0 ? [create('span', { className: 'fale-caption' }, 'TWOJE ZNALEZISKA'), create('div', { className: 'run-finds' }, ...rows)] : []),
    ),
  };
}

export interface RunSummarySpec {
  won: boolean;
  /** As the last packet showed it, before the server's summary comes. */
  completed: number;
  time: number;
  beaten: number;
  /** The Kraina where it ended. */
  land: string;
  nicks: readonly string[];
  looks: readonly (Look | null)[];
  classes: readonly ClassId[];
  summary: RunSummary | null;
  you: number;
  onFriend: (tag: string) => Promise<string>;
  /** Who is a friend already, or asked; null when it cannot be known. */
  ties: Promise<((tag: string) => Tie) | null>;
  onAgain: () => void;
  onMenu: () => void;
}

const lands = (count: number): string => `${count} ${count === 1 ? 'Kraina' : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? 'Krainy' : 'Krain'}`;

/** The end of a Wyprawa: what the team reached, then everyone's numbers and finds. */
export function runSummaryView(spec: RunSummarySpec): HTMLElement {
  const { summary, won } = spec;
  const players: readonly TravellerSummary[] = summary?.players ?? spec.nicks.map((nick) => ({ nick, classId: DEFAULT_CLASS, kills: 0, revives: 0, downs: 0, earned: 0, weapons: [], finds: {}, curses: {}, left: null, tag: null, feats: [], classes: [], bread: 0 }));
  const count = summary?.crew ?? players.length;
  const title = create(
    'div',
    { className: 'fale-end-title' },
    create('span', { className: 'fale-end-kicker' }, won ? 'KONIEC WYPRAWY · BARWY WRACAJĄ' : 'KONIEC WYPRAWY'),
    create('h1', { id: 'screen-title', className: `fale-end-wave run-end${won ? ' won' : ''}` }, won ? 'Rani Izabela pokonana!' : lands(spec.completed)),
    create('span', { className: 'fale-end-meta' }, `${won ? lands(spec.completed) : spec.land} · ${count === 1 ? 'solo' : `${count} graczy`} · czas ${formatTime(spec.time)}`),
  );
  const beaten = create(
    'div',
    { className: 'fale-end-plate fale-plate' },
    uiIcon('vampire', { scale: 3 }),
    create('span', {}, create('span', { className: 'fale-caption' }, 'POKONANE WAMPIRY'), create('b', { className: 'big' }, String(spec.beaten))),
  );
  const standings = summary?.standings;
  const places = standings ? [
    ...(standings.fastest ? [`Najszybciej ${shortStanding(standings.fastest)}`] : []),
    ...(standings.farthest ? [`Najdalej ${shortStanding(standings.farthest)}`] : []),
  ] : [];
  const ranking = create(
    'div',
    { className: 'fale-end-plate fale-plate fale-standings' },
    icon('trophy', 30),
    create(
      'span',
      {},
      create('span', { className: 'fale-caption' }, `RANKING · ${count === 1 ? 'SOLO' : `${count} GRACZY`}`),
      !summary
        ? create('span', { className: 'faint' }, 'Zapisuję wynik…')
        : !standings
          ? create('span', { className: 'faint' }, 'Wyniku nie udało się zapisać w Rankingu.')
          : places.length > 0
            ? create('b', {}, places.join(' · '))
            : create('span', { className: 'faint' }, 'Ranking zaczyna się od pierwszej ukończonej Krainy.'),
    ),
  );
  const earned = rewardLines(players[spec.you]?.feats ?? [], players[spec.you]?.classes);
  const bread = breadReward(players[spec.you]);
  const rewards = create(
    'div',
    { className: 'fale-rewards fale-plate run-rewards' },
    create('span', { className: 'fale-caption' }, 'NAGRODY Z WYPRAWY'),
    create(
      'div',
      { className: 'run-reward-list' },
      ...bread,
      ...(earned.length > 0
        ? earned.map(({ kind, caption, title, hint }) => rewardItem(kind, caption, title, hint))
        : bread.length > 0 ? [] : [create('p', { className: 'fale-reward-none' }, summary ? 'Tym razem bez nagród.' : '…')]),
    ),
    create('span', { className: 'fale-reward-note' }, 'Znaleziska i Pędzle przepadają. Nagrody zostają na koncie, a te już zdobyte nie wracają drugi raz.'),
  );
  const awards = awardsOf(players);
  const cards = players.flatMap((player, index) => {
    if (player.waited) return [];
    const has: LootId[] = [...player.weapons, ...FIND_IDS.filter((id) => player.finds[id])];
    const bag = create('div', { className: 'run-end-bag' }, ...has.map((id) => {
      const number = isHeld(id) ? 1 : (player.finds[id] ?? 1);
      const chip = create('span', { className: 'run-chip', title: lootOf(id).name }, lootIcon(id, 2), ...(number > 1 ? [create('b', {}, String(number))] : []));
      return chip;
    }));
    return endCard({
      index,
      nick: player.nick,
      classId: summary ? player.classId : (spec.classes[index] ?? DEFAULT_CLASS),
      look: spec.looks[index] ?? null,
      award: awards[index] ?? null,
      stats: [
        ['Zabójstwa', String(player.kills)],
        ['Wskrzeszenia', String(player.revives)],
        ['Powalenia', String(player.downs)],
        ['Pędzle zdobyte', String(player.earned)],
        ...(player.left !== null ? [['Wyjście', `po: ${lands(player.left)}`] as const] : []),
      ],
      saved: summary !== null,
      tag: player.tag,
      left: player.left !== null,
      you: index === spec.you,
      onFriend: spec.onFriend,
      ties: spec.ties,
      extra: has.length > 0 ? [bag] : [],
    });
  });
  const again = button(count === 1 ? 'Zagraj ponownie' : 'Zagraj ponownie · ten sam skład', { kind: 'main', icon: 'next', iconAfter: true, onClick: spec.onAgain, label: 'Zagraj ponownie' });
  again.dataset['focus'] = '';
  const view = create(
    'section',
    { className: 'fale-end-screen run-end-screen' },
    create(
      'div',
      { className: 'fale-end-scroll' },
      create('header', { className: 'fale-end-top' }, title, beaten, ranking),
      create('div', { className: `fale-end-grid players-${Math.min(cards.length, LOBBY_SIZE)}` }, ...cards, rewards),
    ),
    create('div', { className: 'fale-end-actions' }, button('Menu', { onClick: spec.onMenu }), again),
  );
  view.setAttribute('aria-labelledby', 'screen-title');
  return view;
}


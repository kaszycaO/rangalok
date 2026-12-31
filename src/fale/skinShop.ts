/** The Sklep Multiplayer (docs/Fale-multiplayer.md §20): Skiny for Kromki chleba, bought or drawn, and Emotki from the draw. */
import { DRAW } from '../config/bread';
import type { ReadyId, SkinQuality } from '../sim/looks';
import { EMOTES, EXTRA_EMOTE_IDS, type ExtraEmoteId } from '../sim/signals';
import { hasAll, PRIZES, SKIN_QUALITIES, skinOf, SKINS, slices, type Drawn, type Prize, type Skin, type Wallet } from '../sim/skins';
import { create } from '../ui/dom';
import { button, choice, icon } from '../ui/menu/kit';
import { QUALITY_COLORS } from './hud';
import { lookPreview } from './lookSheets';
import { breadCount, gap, page, pageHead } from './screens';
import { emoteIcon, uiIcon } from './ui';

export const SKIN_QUALITY_NAMES: Record<SkinQuality, string> = { rare: 'Rzadki', epic: 'Epicki', legendary: 'Legendarny' };
const PRIZE_NAMES: Record<Prize, string> = { emote: 'Emotka', ...SKIN_QUALITY_NAMES };
const PRIZE_COLORS: Record<Prize, string> = { emote: QUALITY_COLORS.common, rare: QUALITY_COLORS.rare, epic: QUALITY_COLORS.epic, legendary: QUALITY_COLORS.legendary };
const GROUP_NAMES: Record<SkinQuality, string> = { rare: 'Rzadkie', epic: 'Epickie', legendary: 'Legendarne' };

export interface SkinShopSpec {
  /** What she has; fails when it cannot be known. */
  load: () => Promise<Wallet>;
  buy: (id: ReadyId) => Promise<Wallet>;
  draw: () => Promise<{ wallet: Wallet; drawn: Drawn }>;
  /** To the creator with a Skin she has. */
  onWear: (id: ReadyId) => void;
  /** To the creator, to put Emotki in her wheel. */
  onWheel: () => void;
  /** A picture going by in a draw, and what came of it or of a purchase. */
  onSound: (what: 'tick' | 'won' | 'nothing') => void;
  onClose: () => void;
}

/** Pictures that go by before a draw stops, and how long each stays: slower and slower, in ms. */
const SPIN = { pictures: 16, first: 50, slower: 12 } as const;

/** What stands in the frame: a Skin or an Emotka. */
type Thing = { skin: Skin } | { emote: ExtraEmoteId };
const prizeOf = (thing: Thing): Prize => ('skin' in thing ? thing.skin.quality : 'emote');
const nameOf = (thing: Thing): string => ('skin' in thing ? thing.skin.name : EMOTES[thing.emote]);
const pictureOf = (thing: Thing, still = false): HTMLElement => ('skin' in thing ? lookPreview({ kind: 'ready', id: thing.skin.id }, { scale: 5, still }) : uiIcon(emoteIcon(thing.emote), { scale: 12, className: 'mp-emote-big' }));
const anyOf = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

/** The Sklep over the whole page: the draw at the left, every Skin by its quality or every Emotka at the right. */
export function skinShopView(spec: SkinShopSpec): HTMLElement {
  let wallet: Wallet | null = null;
  /** Waiting for the server, or the pictures of a draw are going by. */
  let busy = false;
  let message: { text: string; bad: boolean } | null = null;
  /** In the frame at the left: tapped in the list, or just got. */
  let shown: { thing: Thing; fresh: boolean } | null = null;
  let tab: 'skins' | 'emotes' = 'skins';
  /** The price she has tapped once: the second tap buys. */
  let asking: ReadyId | null = null;

  const balance = create('div', { className: 'mp-shop-balance' });
  const machine = create('div', { className: 'mp-card creator-preview mp-draw' });
  const tabs = create('div', {});
  const list = create('div', { className: 'mp-skins' });
  const colour = <T extends HTMLElement>(node: T, prize: Prize): T => {
    node.style.setProperty('--quality', PRIZE_COLORS[prize]);
    return node;
  };

  const say = (text: string, bad = false): void => {
    message = { text, bad };
  };
  /** A deal with the server. A lost answer may still have gone through, so she is told what she has now. */
  const deal = async (work: () => Promise<void>): Promise<void> => {
    if (busy) return;
    busy = true;
    asking = null;
    message = null;
    render();
    try {
      await work();
    } catch (error) {
      say(error instanceof Error ? error.message : 'Coś poszło nie tak.', true);
      wallet = await spec.load().catch(() => wallet);
    }
    busy = false;
    render();
  };

  const buy = (skin: Skin): Promise<void> =>
    deal(async () => {
      wallet = await spec.buy(skin.id);
      shown = { thing: { skin }, fresh: true };
      say(`Masz nowy skin: ${skin.name}!`);
      spec.onSound('won');
    });

  const spin = async (): Promise<void> => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const stage = machine.querySelector('.mp-stage');
    for (let picture = 0; picture < SPIN.pictures && stage?.isConnected; picture++) {
      const thing: Thing = picture % 2 === 0 ? { emote: anyOf(EXTRA_EMOTE_IDS) } : { skin: anyOf(SKINS) };
      colour(stage as HTMLElement, prizeOf(thing)).classList.add('spinning');
      stage.replaceChildren(pictureOf(thing, true));
      spec.onSound('tick');
      await new Promise((resolve) => setTimeout(resolve, SPIN.first + SPIN.slower * picture));
    }
  };

  const draw = (): Promise<void> =>
    deal(async () => {
      const { wallet: after, drawn } = await spec.draw();
      await spin();
      wallet = after;
      const skin = skinOf(drawn.skin);
      const thing: Thing | null = skin ? { skin } : drawn.emote ? { emote: drawn.emote } : null;
      shown = thing && { thing, fresh: true };
      if (thing) say('skin' in thing ? `Nowy skin: ${nameOf(thing)}!` : `Nowa emotka: „${nameOf(thing)}”`);
      else say(`${drawn.prize === 'emote' ? 'Wszystkie emotki' : `Wszystkie skiny „${SKIN_QUALITY_NAMES[drawn.prize]}”`} już masz. Wraca ${slices(drawn.back)}.`);
      spec.onSound(thing ? 'won' : 'nothing');
    });

  const owns = (id: ReadyId): boolean => wallet?.skins.includes(id) ?? false;

  const drawMachine = (): void => {
    const all = wallet !== null && hasAll(wallet);
    const stage = create('div', { className: `mp-stage${shown?.fresh ? ' fresh' : ''}` }, shown ? pictureOf(shown.thing) : create('span', { className: 'mp-draw-secret', ariaHidden: 'true' }, '?'));
    if (shown) colour(stage, prizeOf(shown.thing));
    const odds = create('ul', { className: 'mp-odds' }, ...PRIZES.map((prize) => colour(create('li', {}, PRIZE_NAMES[prize], create('b', {}, `${DRAW.odds[prize]}%`)), prize)));
    odds.setAttribute('aria-label', 'Szanse w losowaniu');
    const go = button(all ? 'Masz już wszystko' : 'Losuj', { kind: 'main', className: 'mp-draw-button', disabled: busy || all || (wallet?.bread ?? 0) < DRAW.price, onClick: () => void draw() });
    if (!all) {
      go.append(breadCount(DRAW.price));
      go.setAttribute('aria-label', `Losuj za ${slices(DRAW.price)} chleba`);
    }
    go.dataset['focus'] = '';
    const note = create('p', { className: `creator-note${message?.bad ? ' bad' : ''}`, role: 'status' }, message?.text ?? (shown ? ('skin' in shown.thing ? `${SKIN_QUALITY_NAMES[shown.thing.skin.quality]} skin` : 'Emotka z losowania') : 'Emotka albo skin, których nie masz.'));
    machine.replaceChildren(stage, create('b', { className: 'mp-nick' }, shown ? nameOf(shown.thing) : 'Losowanie'), note, odds, go);
  };

  const show = (thing: Thing): void => {
    if (busy) return;
    shown = { thing, fresh: false };
    message = null;
    asking = null;
    render();
  };

  const card = (skin: Skin): HTMLElement => {
    const { id, name, quality, price } = skin;
    const mine = owns(id);
    const look = create('button', { type: 'button', className: 'mp-skin-look' }, lookPreview({ kind: 'ready', id }, { scale: 3, still: true }), create('b', {}, name));
    look.setAttribute('aria-label', `Obejrzyj: ${name}`);
    look.addEventListener('click', () => show({ skin }));
    let action: HTMLElement;
    if (mine) action = button('Załóż', { icon: 'check', label: `Załóż: ${name}`, disabled: busy, onClick: () => spec.onWear(id) });
    else if (price === null) action = create('span', { className: 'mp-draw-only' }, icon('reroll', 16), 'Tylko losowanie');
    else {
      const sure = asking === id;
      const poor = (wallet?.bread ?? 0) < price;
      const pay = button(sure ? 'Kupić?' : null, {
        kind: sure ? 'main' : 'dark',
        label: sure ? `Potwierdź: ${name} za ${slices(price)} chleba` : `Kup: ${name} za ${slices(price)} chleba`,
        disabled: busy || poor,
        onClick: () => {
          if (sure) return void buy(skin);
          asking = id;
          render();
          // The same button, drawn anew.
          list.querySelector<HTMLElement>(`[data-buy="${id}"]`)?.focus({ preventScroll: true });
        },
      });
      pay.append(breadCount(price));
      pay.dataset['buy'] = id;
      action = pay;
    }
    return colour(create('li', { className: `mp-skin${mine ? ' mine' : ''}${shown && 'skin' in shown.thing && shown.thing.skin.id === id ? ' shown' : ''}` }, look, action), quality);
  };

  const skinList = (): HTMLElement[] =>
    SKIN_QUALITIES.flatMap((quality) => {
      const skins = SKINS.filter((skin) => skin.quality === quality);
      return [
        colour(create('h2', { className: 'mp-skins-quality' }, GROUP_NAMES[quality], create('small', {}, `${skins.filter(({ id }) => owns(id)).length} z ${skins.length}`)), quality),
        create('ul', { className: 'mp-skins-grid' }, ...skins.map(card)),
      ];
    });

  const emoteList = (): HTMLElement[] => {
    const mine = (id: ExtraEmoteId): boolean => wallet?.emotes.includes(id) ?? false;
    const cells = EXTRA_EMOTE_IDS.map((id) => {
      const chosen = shown !== null && 'emote' in shown.thing && shown.thing.emote === id;
      const node = create('button', { type: 'button', className: `mp-emote${mine(id) ? ' mine' : ''}${chosen ? ' chosen' : ''}` }, uiIcon(emoteIcon(id), { scale: 4 }), create('b', {}, EMOTES[id]), ...(mine(id) ? [icon('check', 16)] : []));
      node.setAttribute('aria-label', `${EMOTES[id]}${mine(id) ? ' – masz' : ' – tylko losowanie'}`);
      node.addEventListener('click', () => show({ emote: id }));
      return node;
    });
    return [
      colour(create('h2', { className: 'mp-skins-quality' }, 'Emotki', create('small', {}, `${EXTRA_EMOTE_IDS.filter(mine).length} z ${EXTRA_EMOTE_IDS.length} · tylko z losowania`), gap(), button('Ustaw koło', { disabled: busy, onClick: spec.onWheel })), 'emote'),
      create('div', { className: 'mp-emotes' }, ...cells),
    ];
  };

  const render = (): void => {
    tabs.replaceChildren(
      choice([{ id: 'skins', label: 'Skiny' }, { id: 'emotes', label: 'Emotki' }] as const, tab, (id) => {
        tab = id;
        asking = null;
        list.scrollTop = 0;
        render();
      }, { label: 'Co jest w Sklepie', className: 'mp-switch' }),
    );
    balance.replaceChildren(...(wallet ? [breadCount(wallet.bread)] : [uiIcon('bread'), '…']));
    balance.setAttribute('aria-label', wallet ? `Masz ${slices(wallet.bread)} chleba` : 'Liczę Kromki chleba');
    drawMachine();
    // The place in the list stays where it was.
    const { scrollTop } = list;
    list.replaceChildren(
      ...(tab === 'skins' ? skinList() : emoteList()),
      create('p', { className: 'faint' }, 'Kromki chleba dostajesz za każdy zapisany mecz: im lepszy wynik, tym więcej.'),
    );
    list.scrollTop = scrollTop;
  };

  balance.setAttribute('role', 'status');
  render();
  void spec.load().then(
    (loaded) => {
      wallet = loaded;
      render();
    },
    () => {
      say('Nie udało się sprawdzić, ile masz Kromek chleba.', true);
      render();
    },
  );
  return page('mp-shop', pageHead('Sklep', { label: 'Wróć', onClick: spec.onClose }, tabs, gap(), balance), create('div', { className: 'creator-body' }, machine, list));
}

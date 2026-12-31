/** The Sklep Multiplayer (docs/Fale-multiplayer.md §20): Skiny for Kromki chleba, bought or drawn. */
import { DRAW } from '../config/bread';
import type { ReadyId, SkinQuality } from '../sim/looks';
import { SKIN_QUALITIES, skinOf, SKINS, slices, type DrawnSkin, type Skin, type Wallet } from '../sim/skins';
import { create } from '../ui/dom';
import { button, icon } from '../ui/menu/kit';
import { QUALITY_COLORS } from './hud';
import { lookPreview } from './lookSheets';
import { breadCount, gap, page, pageHead } from './screens';
import { uiIcon } from './ui';

export const SKIN_QUALITY_NAMES: Record<SkinQuality, string> = { rare: 'Rzadki', epic: 'Epicki', legendary: 'Legendarny' };
const GROUP_NAMES: Record<SkinQuality, string> = { rare: 'Rzadkie', epic: 'Epickie', legendary: 'Legendarne' };

export interface SkinShopSpec {
  /** What she has; fails when it cannot be known. */
  load: () => Promise<Wallet>;
  buy: (id: ReadyId) => Promise<Wallet>;
  draw: () => Promise<{ wallet: Wallet; drawn: DrawnSkin }>;
  /** To the creator with a Skin she has. */
  onWear: (id: ReadyId) => void;
  /** A picture going by in a draw, and what came of it or of a purchase. */
  onSound: (what: 'tick' | 'won' | 'nothing') => void;
  onClose: () => void;
}

/** Pictures that go by before a draw stops, and how long each stays: slower and slower, in ms. */
const SPIN = { pictures: 16, first: 50, slower: 12 } as const;

/** The Sklep over the whole page: the draw at the left, every Skin by its quality at the right. */
export function skinShopView(spec: SkinShopSpec): HTMLElement {
  let wallet: Wallet | null = null;
  /** Waiting for the server, or the pictures of a draw are going by. */
  let busy = false;
  let message: { text: string; bad: boolean } | null = null;
  /** In the frame at the left: tapped in the list, or just got. */
  let shown: { skin: Skin; fresh: boolean } | null = null;
  /** The price she has tapped once: the second tap buys. */
  let asking: ReadyId | null = null;

  const balance = create('div', { className: 'mp-shop-balance' });
  const machine = create('div', { className: 'mp-card creator-preview mp-draw' });
  const list = create('div', { className: 'mp-skins' });
  const colour = <T extends HTMLElement>(node: T, quality: SkinQuality): T => {
    node.style.setProperty('--quality', QUALITY_COLORS[quality]);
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
      shown = { skin, fresh: true };
      say(`Masz nowy skin: ${skin.name}!`);
      spec.onSound('won');
    });

  const spin = async (): Promise<void> => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const stage = machine.querySelector('.mp-stage');
    for (let picture = 0; picture < SPIN.pictures && stage?.isConnected; picture++) {
      const { id, quality } = SKINS[Math.floor(Math.random() * SKINS.length)]!;
      colour(stage as HTMLElement, quality).classList.add('spinning');
      stage.replaceChildren(lookPreview({ kind: 'ready', id }, { scale: 5, still: true }));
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
      shown = skin ? { skin, fresh: true } : null;
      say(skin ? `Nowy skin: ${skin.name}!` : `Wszystkie skiny „${SKIN_QUALITY_NAMES[drawn.quality]}” już masz. Wraca ${slices(drawn.back)}.`);
      spec.onSound(skin ? 'won' : 'nothing');
    });

  const owns = (id: ReadyId): boolean => wallet?.skins.includes(id) ?? false;

  const drawMachine = (): void => {
    const all = wallet !== null && SKINS.every(({ id }) => owns(id));
    const stage = create('div', { className: `mp-stage${shown?.fresh ? ' fresh' : ''}` }, shown ? lookPreview({ kind: 'ready', id: shown.skin.id }, { scale: 5 }) : create('span', { className: 'mp-draw-secret', ariaHidden: 'true' }, '?'));
    if (shown) colour(stage, shown.skin.quality);
    const odds = create('ul', { className: 'mp-odds' }, ...SKIN_QUALITIES.map((quality) => colour(create('li', {}, SKIN_QUALITY_NAMES[quality], create('b', {}, `${DRAW.odds[quality]}%`)), quality)));
    odds.setAttribute('aria-label', 'Szanse w losowaniu');
    const go = button(all ? 'Masz wszystkie skiny' : 'Losuj skin', { kind: 'main', className: 'mp-draw-button', disabled: busy || all || (wallet?.bread ?? 0) < DRAW.price, onClick: () => void draw() });
    if (!all) {
      go.append(breadCount(DRAW.price));
      go.setAttribute('aria-label', `Losuj skin za ${slices(DRAW.price)} chleba`);
    }
    go.dataset['focus'] = '';
    const note = create('p', { className: `creator-note${message?.bad ? ' bad' : ''}`, role: 'status' }, message?.text ?? (shown ? `${SKIN_QUALITY_NAMES[shown.skin.quality]} skin` : 'Najpierw jakość, potem skin, którego nie masz.'));
    machine.replaceChildren(stage, create('b', { className: 'mp-nick' }, shown ? shown.skin.name : 'Losowanie'), note, odds, go);
  };

  const card = (skin: Skin): HTMLElement => {
    const { id, name, quality, price } = skin;
    const mine = owns(id);
    const look = create('button', { type: 'button', className: 'mp-skin-look' }, lookPreview({ kind: 'ready', id }, { scale: 3, still: true }), create('b', {}, name));
    look.setAttribute('aria-label', `Obejrzyj: ${name}`);
    look.addEventListener('click', () => {
      if (busy) return;
      shown = { skin, fresh: false };
      message = null;
      asking = null;
      render();
    });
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
    return colour(create('li', { className: `mp-skin${mine ? ' mine' : ''}${shown?.skin.id === id ? ' shown' : ''}` }, look, action), quality);
  };

  const render = (): void => {
    balance.replaceChildren(...(wallet ? [breadCount(wallet.bread)] : [uiIcon('bread'), '…']));
    balance.setAttribute('aria-label', wallet ? `Masz ${slices(wallet.bread)} chleba` : 'Liczę Kromki chleba');
    drawMachine();
    // The place in the list stays where it was.
    const { scrollTop } = list;
    list.replaceChildren(
      ...SKIN_QUALITIES.flatMap((quality) => {
        const skins = SKINS.filter((skin) => skin.quality === quality);
        return [
          colour(create('h2', { className: 'mp-skins-quality' }, GROUP_NAMES[quality], create('small', {}, `${skins.filter(({ id }) => owns(id)).length} z ${skins.length}`)), quality),
          create('ul', { className: 'mp-skins-grid' }, ...skins.map(card)),
        ];
      }),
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
  return page('mp-shop', pageHead('Sklep', { label: 'Wróć', onClick: spec.onClose }, gap(), balance), create('div', { className: 'creator-body' }, machine, list));
}

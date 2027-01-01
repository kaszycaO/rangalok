/** Kolekcja: every Znalezisko and Broń of the Wyprawa, with all it does once she has had it (docs/Wyprawa-multiplayer.md). */
import { FIND_IDS, LOOT_IDS, lootOf, scaleHint, scaleText, WEAPON_FINDS, type FindDefinition, type LootId } from '../sim/expedition/finds';
import type { WeaponId } from '../sim/player';
import { QUALITIES, type Quality } from '../sim/upgrades';
import { create } from '../ui/dom';
import { choice } from '../ui/menu/kit';
import { lootIcon } from '../wyprawa/lootIcons';
import { QUALITY_COLORS } from './hud';
import { gap, page, pageHead } from './screens';

export interface CollectionSpec {
  /** What she has had; fails when it cannot be known. */
  load: () => Promise<readonly LootId[]>;
  onClose: () => void;
}

type Tab = 'finds' | 'weapons';
const TABS: Record<Tab, readonly LootId[]> = { finds: FIND_IDS, weapons: Object.keys(WEAPON_FINDS) as WeaponId[] };
const GROUPS: Record<Quality, string> = { common: 'Zwykłe', rare: 'Rzadkie', epic: 'Epickie', legendary: 'Legendarne' };
const ONE: Record<Quality, string> = { common: 'Zwykły', rare: 'Rzadki', epic: 'Epicki', legendary: 'Legendarny' };

export function collectionView(spec: CollectionSpec): HTMLElement {
  let found: ReadonlySet<LootId> | null = null;
  let failed = false;
  let tab: Tab = 'finds';
  let shown: LootId | null = null;

  const count = create('div', { className: 'mp-shop-balance', role: 'status' });
  const detail = create('div', { className: 'mp-card creator-preview mp-draw mp-collected' });
  const tabs = create('div', {});
  const list = create('div', { className: 'mp-skins' });
  const colour = <T extends HTMLElement>(node: T, quality: Quality): T => {
    node.style.setProperty('--quality', QUALITY_COLORS[quality]);
    return node;
  };

  const drawDetail = (): void => {
    if (shown === null) {
      const text = failed ? 'Nie udało się wczytać Kolekcji. Wróć i spróbuj jeszcze raz.' : 'Podnieś coś w Wyprawie, a tu przeczytasz, co dokładnie robi.';
      detail.replaceChildren(create('div', { className: 'mp-stage' }, create('span', { className: 'mp-draw-secret', ariaHidden: 'true' }, '?')), create('b', { className: 'mp-nick' }, 'Kolekcja'), create('p', { className: `creator-note${failed ? ' bad' : ''}`, role: 'status' }, text));
      return;
    }
    const { name, quality, text, team }: FindDefinition = lootOf(shown);
    const has = found?.has(shown) ?? false;
    const lines = has ? [text, scaleText(shown), scaleHint(shown)].filter((line) => line !== '') : ['Jeszcze nie znalezione. Podnieś to w Wyprawie, żeby odblokować opis.'];
    detail.replaceChildren(
      colour(create('div', { className: `mp-stage${has ? '' : ' unfound'}` }, lootIcon(shown, 8)), quality),
      create('b', { className: 'mp-nick' }, name),
      colour(create('span', { className: 'mp-collected-quality' }, [ONE[quality], ...(team ? ['tylko w drużynie'] : [])].join(' · ')), quality),
      create('div', { className: 'mp-collected-text', role: 'status' }, ...lines.map((line) => create('p', {}, line))),
    );
  };

  const cell = (id: LootId): HTMLElement => {
    const has = found?.has(id) ?? false;
    const { name, quality } = lootOf(id);
    const node = create('button', { type: 'button', className: `mp-emote mp-find${has ? ' mine' : ' locked'}${shown === id ? ' chosen' : ''}` }, lootIcon(id, 3), create('b', {}, name));
    node.setAttribute('aria-label', has ? name : `${name} – nieznalezione`);
    node.title = name;
    node.dataset['loot'] = id;
    node.addEventListener('click', () => {
      shown = id;
      render();
      list.querySelector<HTMLElement>(`[data-loot="${id}"]`)?.focus({ preventScroll: true });
    });
    return colour(node, quality);
  };

  const render = (): void => {
    tabs.replaceChildren(
      choice([{ id: 'finds', label: 'Znaleziska' }, { id: 'weapons', label: 'Broń' }] as const, tab, (id) => {
        tab = id;
        list.scrollTop = 0;
        render();
      }, { label: 'Co pokazać', className: 'mp-switch' }),
    );
    count.textContent = found ? `${found.size} z ${LOOT_IDS.length}` : '…';
    drawDetail();
    const { scrollTop } = list;
    list.replaceChildren(
      ...QUALITIES.flatMap((quality) => {
        const ids = TABS[tab].filter((id) => lootOf(id).quality === quality);
        if (ids.length === 0) return [];
        return [
          colour(create('h2', { className: 'mp-skins-quality' }, GROUPS[quality], create('small', {}, `${ids.filter((id) => found?.has(id)).length} z ${ids.length}`)), quality),
          create('div', { className: 'mp-emotes' }, ...ids.map(cell)),
        ];
      }),
    );
    list.scrollTop = scrollTop;
  };

  render();
  void spec.load().then(
    (ids) => void (found = new Set(ids)),
    () => void (failed = true),
  ).then(render);
  return page('mp-shop', pageHead('Kolekcja', { label: 'Wróć', onClick: spec.onClose }, tabs, gap(), count), create('div', { className: 'creator-body' }, detail, list));
}

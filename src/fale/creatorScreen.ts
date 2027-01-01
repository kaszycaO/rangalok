/** The creator of Postać gracza (docs/Fale-multiplayer.md §2.1): three projects, zones, the palette and its paletka; the Emotki of the wheel (§9). */
import { PALETTE } from '../paint/drawing';
import {
  colorsOf,
  DEFAULT_LOOK,
  DESIGNS,
  mixColors,
  randomLook,
  READY_IDS,
  readyOf,
  SHADES,
  ZONE_NAMES,
  ZONES,
  type Characters,
  type Look,
  type ReadyId,
  type Unlock,
  type Zone,
} from '../sim/looks';
import { DEFAULT_WHEEL, EMOTE_IDS, EMOTES, isExtraEmote, PINGS, playableWheel, type EmoteId, type ExtraEmoteId } from '../sim/signals';
import { create } from '../ui/dom';
import { button, choice, dialog, icon } from '../ui/menu/kit';
import { lookPreview } from './lookSheets';
import { SKIN_PRICES } from '../config/bread';
import { SKIN_QUALITIES, skinOf, SKINS, slices } from '../sim/skins';
import { QUALITY_COLORS } from './hud';
import { gap, page, pageHead } from './screens';
import { SKIN_QUALITY_NAMES } from './skinShop';
import { emoteIcon, uiIcon } from './ui';

export interface CreatorSpec {
  characters: Characters;
  unlocked: ReadonlySet<ReadyId>;
  /** False when it could not be saved. */
  onSave: (characters: Characters) => boolean;
  onClose: () => void;
  /** Emotki of her account beyond those of everybody (§20). */
  emotes: readonly ExtraEmoteId[];
  /** To the Sklep Multiplayer, where the Skin waits. */
  onShop: (id: ReadyId) => void;
  /** From the Sklep Multiplayer (§20): a Skin to try on at once, or the tab of the Emotki. */
  at?: ReadyId | 'emotes';
}

/** Her own Manekin, a ready character, or a Skin. */
type Tab = 'own' | 'ready' | 'skins';
const tabOf = (look: Look): Tab => (look.kind === 'manekin' ? 'own' : skinOf(look.id) ? 'skins' : 'ready');

/** How a ready character is got, and how she was once she is there. */
const unlockText = (unlock: Unlock): string =>
  unlock.kind === 'bread' ? (unlock.drawOnly ? 'Tylko z losowania w Sklepie Multiplayer' : `W Sklepie Multiplayer za ${slices(SKIN_PRICES[unlock.quality])} chleba albo z losowania`) : unlock.kind === 'shop' ? `W Sklepie za ${unlock.price} Pędzli` : unlock.kind === 'milestone' ? `Za przetrwanie Fali ${unlock.wave} w Falach` : unlock.kind === 'wyprawa' ? unlock.how : 'Poznaj tę postać w fabule';
const ownedText = (unlock: Unlock): string =>
  unlock.kind === 'bread' ? `${SKIN_QUALITY_NAMES[unlock.quality]} skin` : unlock.kind === 'shop' ? 'Masz tę postać ze Sklepu' : unlock.kind === 'story' ? 'Masz tę postać z Trybu fabularnego' : `Masz tę postać: ${unlockText(unlock).replace(/^Za/, 'za')}`;
/** One line under a small picture. */
const SHORT_NAMES: Partial<Record<ReadyId, string>> = { priest: 'O. Benoît', bazaarLomdi: 'Lomdi', trytytka: 'Wampirzyca', trytytkaBare: 'Trytytka', izabela: 'Izabela', collector: 'Poborca', commander: 'Komendant', marian: 'Marian', portier: 'Portier', sroda: 'Środa', indyk: 'Indyk', naruciak: 'Naruciak', eman: 'Eman', chalwa: 'Czarodziejka', gerard: 'Gerard', elza: 'Elza', gandolf: 'Gandolf', homar: 'Homar', janusz: 'Janusz', bufet: 'Bufet', bob: 'Bób', bzyk: 'Bzyk', tandyr: 'Tandyr', wegeta: 'Wegeta', ogrek: 'Ogrek' };
/** Without a keyboard the places of the wheel are numbered from one; with it, by their keys: the Pingi are before. */
const keyed = matchMedia('(any-pointer: fine)').matches;
const FIRST_KEY = keyed ? Object.keys(PINGS).length + 1 : 1;
const SECRET = 'Tej postaci jeszcze nie znasz.';

function swatch(color: string, label: string, onClick: () => void, chosen = false): HTMLButtonElement {
  const node = button(null, { label, onClick, className: `square creator-swatch${chosen ? ' chosen' : ''}` });
  node.style.setProperty('--swatch', color);
  node.setAttribute('aria-pressed', String(chosen));
  return node;
}

/** Postać over the whole page: she runs at the left; at the right the Manekin's zones and paints, or the ready characters. */
export function creatorView(spec: CreatorSpec): { view: HTMLElement; back: () => void } {
  const designs: Look[] = [...spec.characters.designs];
  let slot = spec.characters.chosen;
  let shades = [...spec.characters.shades];
  let zone: Zone = 'top';
  /** Paints on the mixing palette, each with its parts out of ten. */
  let mixing: { color: string; parts: number }[] = [];
  let message = '';
  /** Someone she has not got yet, tapped to see how to get her. */
  let peeked: ReadyId | null = null;
  /** What each project was in the other tab, so going back and forth loses nothing. */
  const other: Partial<Record<Tab, Look>>[] = [];

  /** Her Emotki, once she has changed them; the place in the wheel she fills, and one she has not got, tapped to see how to get it. */
  let wheel: EmoteId[] | null = null;
  let place = 0;
  let wanted: ExtraEmoteId | null = null;
  const wheelNow = (): EmoteId[] => wheel ?? playableWheel(spec.characters.wheel, spec.emotes);

  const look = (): Look => designs[slot] ?? DEFAULT_LOOK;
  if (spec.at && spec.at !== 'emotes') designs[slot] = { kind: 'ready', id: spec.at };
  let tab: Tab | 'emotes' = spec.at === 'emotes' ? 'emotes' : tabOf(look());
  const change = (next: Look): void => {
    designs[slot] = next;
    message = '';
    peeked = null;
    render();
  };
  const paint = (color: string): void => change({ kind: 'manekin', colors: { ...colorsOf(look()), [zone]: color } });

  /** The tab says what is played: her own Manekin, or a ready character once one is taken. */
  const turn = (to: Tab | 'emotes'): void => {
    if (to === tab) return;
    tab = to;
    wanted = null;
    if (to === 'emotes') {
      message = '';
      peeked = null;
      return render();
    }
    const current = look();
    const kept = (other[slot] ??= {});
    kept[tabOf(current)] = current;
    change(kept[to] ?? (to === 'own' ? { kind: 'manekin', colors: colorsOf(current) } : current));
  };

  const made = (): Characters => ({ ...spec.characters, designs, chosen: slot, shades, wheel: wheel ?? spec.characters.wheel });
  const store = (): boolean => {
    const now = made();
    const saved = spec.onSave(now);
    if (saved) kept = JSON.stringify(now);
    return saved;
  };
  /** As last saved, to know whether leaving would lose anything. */
  let kept = JSON.stringify({ ...spec.characters, designs: spec.characters.designs, chosen: spec.characters.chosen, shades: spec.characters.shades, wheel: spec.characters.wheel });
  /** Away from here: with changes not saved, she is asked first. */
  const leave = (go: () => void): void => {
    if (JSON.stringify(made()) === kept) return go();
    const window = dialog('Zapisać zmiany?', () => window.remove(), 'small creator-ask',
      create('p', { className: 'lead' }, 'Zmieniona postać, paletka albo koło Emotek nie są jeszcze zapisane.'),
      create('div', { className: 'ui-actions' },
        button('Wróć bez zapisu', { onClick: go }),
        button('Zapisz i wróć', {
          kind: 'main',
          onClick: () => {
            if (store()) return go();
            message = 'Nie udało się zapisać.';
            window.remove();
            render();
          },
        }),
      ),
    );
    view.append(window);
    for (const node of view.children) if (node !== window) (node as HTMLElement).inert = true;
    window.querySelector<HTMLElement>('.ui-main')?.focus({ preventScroll: true });
    const open = new MutationObserver(() => {
      if (window.isConnected) return;
      open.disconnect();
      for (const node of view.children) (node as HTMLElement).inert = false;
    });
    open.observe(view, { childList: true });
  };

  const save = button('Zapisz', {
    kind: 'main',
    className: 'creator-save',
    onClick: () => {
      const saved = store();
      peeked = null;
      wanted = null;
      message = saved ? (tab === 'emotes' ? 'Zapisane. Emotki są w kole.' : 'Zapisane. Tą postacią zagrasz.') : 'Nie udało się zapisać.';
      render();
    },
  });
  save.dataset['focus'] = '';
  const tabs = create('div', {});
  const slots = create('div', { className: 'creator-slots' });
  const preview = create('div', { className: 'mp-card creator-preview' });
  const panel = create('div', { className: 'creator-panel' });

  const ownPanel = (): HTMLElement[] => {
    const colors = colorsOf(look());
    const zones = create(
      'div',
      { className: 'creator-zones' },
      ...ZONES.map((id) => {
        const node = button(ZONE_NAMES[id], { onClick: () => ((zone = id), render()), className: `creator-zone${id === zone ? ' chosen' : ''}` });
        node.style.setProperty('--swatch', colors[id]);
        node.setAttribute('aria-pressed', String(id === zone));
        return node;
      }),
    );

    const palette = create(
      'div',
      { className: 'creator-palette' },
      create('span', { className: 'fale-caption' }, `KOLOR: ${ZONE_NAMES[zone].toUpperCase()}`),
      create('div', { className: 'creator-swatches' }, ...PALETTE.map(({ color, name }) => swatch(color, name, () => paint(color), colors[zone] === color))),
      ...(shades.length === 0
        ? []
        : [create('span', { className: 'fale-caption' }, `PALETKA · ${shades.length} Z ${SHADES}`), create('div', { className: 'creator-swatches' }, ...shades.map((color) => swatch(color, `Odcień ${color}`, () => paint(color), colors[zone] === color)))]),
    );

    // Two or three paints in steps of 10%, mixed like paint (§2.1).
    const mixed = mixing.length >= 2 ? mixColors(mixing.map(({ color }) => color), mixing.map(({ parts }) => parts)) : null;
    const total = mixing.reduce((sum, { parts }) => sum + parts, 0);
    const mixer = create(
      'div',
      { className: 'creator-mixer' },
      create('span', { className: 'fale-caption' }, 'WŁASNY ODCIEŃ · ZMIESZAJ 2 LUB 3 KOLORY'),
      create(
        'div',
        { className: 'creator-swatches' },
        ...PALETTE.map(({ color, name }) =>
          swatch(color, `Do mieszania: ${name}`, () => {
            if (mixing.some((paint) => paint.color === color)) mixing = mixing.filter((paint) => paint.color !== color);
            else if (mixing.length < 3) mixing = [...mixing, { color, parts: 5 }];
            render();
          }, mixing.some((paint) => paint.color === color)),
        ),
      ),
      ...mixing.map((paint, index) => {
        const range = create('input', { type: 'range', min: '1', max: '9', step: '1', value: String(paint.parts) });
        range.setAttribute('aria-label', `Udział koloru ${index + 1}`);
        range.addEventListener('change', () => {
          mixing = mixing.map((other, at) => (at === index ? { ...other, parts: Number(range.value) } : other));
          render();
        });
        const share = create('span', { className: 'small' }, `${Math.round((paint.parts / total) * 100)}%`);
        const row = create('label', { className: 'creator-part' }, create('i', { className: 'creator-dot' }), range, share);
        (row.firstChild as HTMLElement).style.background = paint.color;
        return row;
      }),
      create(
        'div',
        { className: 'creator-mix-result' },
        ...(mixed ? [create('i', { className: 'creator-dot big' })] : []),
        button('Na paletkę', {
          disabled: !mixed,
          onClick: () => {
            if (!mixed) return;
            shades = [...shades.filter((color) => color !== mixed), mixed].slice(-SHADES);
            mixing = [];
            paint(mixed);
          },
        }),
      ),
    );
    const dot = mixer.querySelector<HTMLElement>('.creator-dot.big');
    if (dot && mixed) dot.style.background = mixed;
    return [zones, palette, mixer];
  };

  const readyPanel = (): HTMLElement => {
    const current = look();
    // Skiny from the rare to the legendary, as in the Sklep.
    const ids = tab === 'skins' ? SKIN_QUALITIES.flatMap((quality) => SKINS.filter((skin) => skin.quality === quality).map(({ id }) => id)) : READY_IDS.filter((id) => !skinOf(id));
    const known = ids.filter((id) => spec.unlocked.has(id) || !readyOf(id).secret);
    const cell = (id: ReadyId, hidden: boolean): HTMLElement => {
      const { name } = readyOf(id);
      const open = spec.unlocked.has(id);
      const chosen = peeked === null ? current.kind === 'ready' && current.id === id : peeked === id;
      const node = create(
        'button',
        { type: 'button', className: `creator-character${open ? '' : ' locked'}${chosen ? ' chosen' : ''}` },
        ...(hidden ? [icon('lock', 26)] : [lookPreview({ kind: 'ready', id }, { scale: 3, still: true }), ...(open ? [] : [icon('lock', 16)])]),
        create('b', {}, hidden ? '???' : SHORT_NAMES[id] ?? name),
      );
      const skin = skinOf(id);
      if (skin) {
        node.classList.add('skin');
        node.style.setProperty('--quality', QUALITY_COLORS[skin.quality]);
      }
      node.setAttribute('aria-pressed', String(chosen));
      // It can be tapped, to read how to get her.
      node.setAttribute('aria-label', open ? name : `${hidden ? 'Tajemnicza postać' : name} – zablokowana`);
      node.addEventListener('click', () => {
        if (open) return change({ kind: 'ready', id });
        peeked = id;
        message = '';
        render();
      });
      return node;
    };
    return create('div', { className: 'creator-ready-grid' }, ...known.map((id) => cell(id, false)), ...ids.filter((id) => !known.includes(id)).map((id) => cell(id, true)));
  };

  const emotePanel = (): HTMLElement[] => {
    const chosen = wheelNow();
    const cell = (id: EmoteId, className: string, on: boolean, onClick: () => void, ...more: Element[]): HTMLButtonElement => {
      const node = create('button', { type: 'button', className: `mp-emote ${className}${on ? ' chosen' : ''}` }, uiIcon(emoteIcon(id), { scale: 4 }), create('b', {}, EMOTES[id]), ...more);
      node.addEventListener('click', onClick);
      return node;
    };
    const places = chosen.map((id, index) => {
      const node = cell(id, 'mine', index === place, () => {
        place = index;
        message = '';
        wanted = null;
        render();
      }, create('span', { className: 'mp-emote-key' }, String(FIRST_KEY + index)));
      node.setAttribute('role', 'radio');
      node.setAttribute('aria-checked', String(index === place));
      node.setAttribute('aria-label', `Miejsce ${FIRST_KEY + index}: ${EMOTES[id]}`);
      return node;
    });
    const row = create('div', { className: 'mp-emotes places' }, ...places);
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', 'Miejsca w kole');
    const cells = EMOTE_IDS.map((id) => {
      const open = !isExtraEmote(id) || spec.emotes.includes(id);
      const at = chosen.indexOf(id);
      const node = cell(id, open ? 'mine' : 'locked', wanted === id, () => {
        message = '';
        wanted = null;
        if (isExtraEmote(id) && !open) wanted = id;
        else {
          // Already in the wheel, it changes places with the one here.
          const next = [...chosen];
          if (at >= 0) next[at] = chosen[place]!;
          next[place] = id;
          wheel = next;
        }
        render();
      }, ...(open ? (at >= 0 ? [create('span', { className: 'mp-emote-key' }, String(FIRST_KEY + at))] : []) : [icon('lock', 16)]));
      node.setAttribute('aria-label', `${EMOTES[id]}${open ? (at >= 0 ? ` – w kole, miejsce ${FIRST_KEY + at}` : '') : ' – zablokowana'}`);
      return node;
    });
    return [
      create('span', { className: 'fale-caption' }, `TWOJE KOŁO · ${keyed ? 'KLAWISZE' : 'MIEJSCA'} ${FIRST_KEY}–${FIRST_KEY + DEFAULT_WHEEL.length - 1}`),
      row,
      create('span', { className: 'fale-caption' }, `EMOTKI · ${EMOTE_IDS.filter((id) => !isExtraEmote(id) || spec.emotes.includes(id)).length} Z ${EMOTE_IDS.length}`),
      create('div', { className: 'mp-emotes' }, ...cells),
    ];
  };

  /** Her Postać says the Emotka, as the others will see it. */
  const drawEmote = (): void => {
    const id = wanted ?? wheelNow()[place]!;
    preview.replaceChildren(
      create('div', { className: 'mp-stage' }, lookPreview(look(), { scale: 5 }), create('span', { className: 'mp-emote-bubble' }, uiIcon(emoteIcon(id), { scale: 3 }))),
      create('b', { className: 'mp-nick' }, EMOTES[id]),
      create('p', { className: `creator-note${wanted && !message ? ' locked' : ''}`, role: 'status' }, message || (wanted ? 'Tylko z losowania w Sklepie Multiplayer' : `${keyed ? 'Klawisz' : 'Miejsce'} ${FIRST_KEY + place}. Wybierz emotkę na to miejsce.`)),
    );
  };

  const drawPreview = (): void => {
    if (tab === 'emotes') return drawEmote();
    const current = look();
    const hidden = peeked !== null && Boolean(readyOf(peeked).secret);
    const shown = peeked === null ? current : ({ kind: 'ready', id: peeked } as const);
    const character = shown.kind === 'ready' ? readyOf(shown.id) : null;
    const note = message
      ? create('p', { className: 'creator-note', role: 'status' }, message)
      : peeked !== null
        ? create('p', { className: 'creator-note locked', role: 'status' }, hidden ? SECRET : unlockText(readyOf(peeked).unlock))
        : character || tab !== 'own'
          ? create('p', { className: 'creator-note' }, character ? ownedText(character.unlock) : tab === 'skins' ? 'Wybierz skin.' : 'Wybierz gotową postać.')
          : null;
    preview.replaceChildren(
      create('div', { className: `mp-stage${peeked === null ? '' : skinOf(peeked) ? ' locked wanted' : ' locked'}` }, hidden ? icon('lock', 48) : lookPreview(shown, { scale: 5 })),
      create('b', { className: 'mp-nick' }, hidden ? '???' : character ? character.name : `Projekt ${slot + 1}`),
      slots,
      ...(note ? [note] : []),
      ...(peeked !== null && skinOf(peeked) ? [button('Do Sklepu', { icon: 'shop', onClick: () => leave(() => spec.onShop(peeked!)) })] : []),
      ...(tab !== 'own' ? [] : [button('Losuj', { icon: 'reroll', onClick: () => change(randomLook([...PALETTE.map(({ color }) => color), ...shades])) })]),
    );
  };

  const render = (): void => {
    tabs.replaceChildren(choice([{ id: 'own', label: 'Własna' }, { id: 'ready', label: 'Gotowe' }, { id: 'skins', label: 'Skiny' }, { id: 'emotes', label: 'Emotki' }] as const, tab, turn, { label: 'Rodzaj postaci', className: 'mp-switch' }));
    slots.replaceChildren(
      create('span', {}, 'Projekt'),
      choice(
        Array.from({ length: DESIGNS }, (_, index) => ({ id: String(index), label: String(index + 1) })),
        String(slot),
        (id) => {
          slot = Number(id);
          while (designs.length <= slot) designs.push(DEFAULT_LOOK);
          if (tab !== 'emotes') tab = tabOf(look());
          message = '';
          peeked = null;
          render();
        },
        { role: 'radio', label: 'Projekt', className: 'mp-switch' },
      ),
    );
    drawPreview();
    // The place in the list stays where it was.
    const { scrollTop } = panel;
    panel.replaceChildren(...(tab === 'own' ? ownPanel() : tab === 'emotes' ? emotePanel() : [readyPanel()]));
    panel.scrollTop = scrollTop;
  };
  render();
  const view = page('mp-creator', pageHead('Postać', { label: 'Wróć', onClick: () => leave(spec.onClose) }, tabs, gap(), save), create('div', { className: 'creator-body' }, preview, panel));
  return {
    view,
    /** Escape: out of the question, or out of the creator. */
    back: () => {
      const asked = view.querySelector('.ui-shade');
      if (asked) asked.remove();
      else leave(spec.onClose);
    },
  };
}

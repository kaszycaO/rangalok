/** The creator of Postać gracza (docs/Fale-multiplayer.md §2.1): three projects, zones, the palette and its paletka. */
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
import { create } from '../ui/dom';
import { button, choice, dialog } from '../ui/menu/kit';
import { lookPreview } from './lookSheets';

export interface CreatorSpec {
  characters: Characters;
  unlocked: ReadonlySet<ReadyId>;
  /** False when it could not be saved. */
  onSave: (characters: Characters) => boolean;
  onClose: () => void;
}

const unlockText = (unlock: Unlock): string =>
  unlock.kind === 'shop' ? `W Sklepie za ${unlock.price} Pędzli` : unlock.kind === 'milestone' ? `Za przetrwanie Fali ${unlock.wave} w Falach` : unlock.kind === 'wyprawa' ? unlock.how : 'Poznaj tę postać w fabule';

function swatch(color: string, label: string, onClick: () => void, chosen = false): HTMLButtonElement {
  const node = button(null, { label, onClick, className: `square creator-swatch${chosen ? ' chosen' : ''}` });
  node.style.setProperty('--swatch', color);
  node.setAttribute('aria-pressed', String(chosen));
  return node;
}

/** Postać over the dimmed menu: the preview runs in the middle, the zones on the left, the paints on the right. */
export function creatorView(spec: CreatorSpec): HTMLElement {
  const designs: Look[] = [...spec.characters.designs];
  let slot = spec.characters.chosen;
  let shades = [...spec.characters.shades];
  let zone: Zone = 'top';
  /** Paints on the mixing palette, each with its parts out of ten. */
  let mixing: { color: string; parts: number }[] = [];
  let message = '';
  const root = create('div', { className: 'creator' });

  const look = (): Look => designs[slot] ?? DEFAULT_LOOK;
  const paint = (color: string): void => {
    const current = look();
    designs[slot] = { kind: 'manekin', colors: { ...colorsOf(current), [zone]: color } };
    message = '';
    render();
  };

  const render = (): void => {
    const current = look();
    const colors = colorsOf(current);
    const slots = choice(
      Array.from({ length: DESIGNS }, (_, index) => ({ id: String(index), label: `Projekt ${index + 1}` })),
      String(slot),
      (id) => {
        slot = Number(id);
        while (designs.length <= slot) designs.push(DEFAULT_LOOK);
        render();
      },
      { label: 'Projekty', className: 'creator-slots' },
    );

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
      create('span', { className: 'ui-label' }, 'Paleta'),
      create('div', { className: 'creator-swatches' }, ...PALETTE.map(({ color, name }) => swatch(color, name, () => paint(color), colors[zone] === color))),
      create('span', { className: 'ui-label' }, `Paletka · ${shades.length} z ${SHADES}`),
      create(
        'div',
        { className: 'creator-swatches' },
        ...(shades.length === 0 ? [create('p', { className: 'faint small' }, 'Wymieszaj własny odcień poniżej.')] : shades.map((color) => swatch(color, `Odcień ${color}`, () => paint(color), colors[zone] === color))),
      ),
    );

    // Two or three paints in steps of 10%, mixed like paint (§2.1).
    const mixed = mixing.length >= 2 ? mixColors(mixing.map(({ color }) => color), mixing.map(({ parts }) => parts)) : null;
    const total = mixing.reduce((sum, { parts }) => sum + parts, 0);
    const mixer = create(
      'div',
      { className: 'creator-mixer' },
      create('span', { className: 'ui-label' }, 'Mieszanie'),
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

    const ready = create(
      'div',
      { className: 'creator-ready' },
      create('span', { className: 'ui-label' }, 'Gotowe postacie'),
      create(
        'div',
        { className: 'creator-ready-grid' },
        ...READY_IDS.filter((id) => spec.unlocked.has(id) || !readyOf(id).secret).map((id) => {
          const character = readyOf(id);
          const open = spec.unlocked.has(id);
          const chosen = current.kind === 'ready' && current.id === id;
          const node = create(
            'button',
            { type: 'button', className: `creator-character${open ? '' : ' locked'}${chosen ? ' chosen' : ''}`, disabled: !open, title: open ? character.name : unlockText(character.unlock) },
            lookPreview({ kind: 'ready', id }, { scale: 2, still: true }),
            create('b', {}, character.name),
            ...(open ? [] : [create('small', {}, unlockText(character.unlock))]),
          );
          node.setAttribute('aria-pressed', String(chosen));
          node.addEventListener('click', () => {
            designs[slot] = { kind: 'ready', id };
            render();
          });
          return node;
        }),
      ),
    );

    const save = button('Zapisz', {
      kind: 'main',
      icon: 'check',
      onClick: () => {
        const saved = spec.onSave({ ...spec.characters, designs, chosen: slot, shades });
        message = saved ? 'Zapisane. Tą postacią zagrasz w Falach.' : 'Nie udało się zapisać.';
        render();
      },
    });
    save.dataset['focus'] = '';
    root.replaceChildren(
      slots,
      create(
        'div',
        { className: 'creator-body' },
        zones,
        create('div', { className: 'creator-stage' }, lookPreview(current, { scale: 4 }), ...(current.kind === 'ready' ? [create('b', {}, readyOf(current.id).name)] : [])),
        create('div', { className: 'creator-paints' }, palette, mixer),
      ),
      ready,
      ...(message ? [create('p', { className: 'fale-message', role: 'status' }, message)] : []),
      create(
        'div',
        { className: 'ui-actions' },
        button('Losuj', {
          onClick: () => {
            designs[slot] = randomLook([...PALETTE.map(({ color }) => color), ...shades]);
            render();
          },
        }),
        save,
      ),
    );
  };
  render();
  return dialog('Postać', spec.onClose, 'fale-creator', root);
}

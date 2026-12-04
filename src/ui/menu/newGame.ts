import type { Mode } from '../../core/save';
import { create } from '../dom';
import { button, dialog } from './kit';

const MODES: { mode: Mode; label: string; rule: string; note: string; back: number }[] = [
  { mode: 'easy', label: 'Łatwy', rule: 'Game over cofa do początku Poziomu.', note: 'Dobry na pierwsze przejście.', back: 1 },
  { mode: 'classic', label: 'Klasyczny', rule: 'Game over cofa do początku Rozdziału.', note: 'Jak w dawnych platformówkach.', back: 3 },
];

/** 1-2-✕-4-B: where a game over in the third level takes her back to. */
function scheme(back: number): HTMLElement {
  const squares = ['1', '2', '✕', '4', 'B'].map((text, index) => create('i', { className: index === 2 ? 'lost' : index < 2 ? 'past' : '' }, text));
  const arrow = create('b', { className: 'arrow' });
  arrow.style.setProperty('--from', String(2 - back + 1));
  arrow.style.setProperty('--span', String(back));
  const node = create('span', { className: 'scheme' }, ...squares, arrow);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

export interface NewGameSpec {
  /** Brushes of the game that would end; null when there is none. */
  brushes: number | null;
  onStart: (mode: Mode) => void;
  onClose: () => void;
}

/** Choosing the mode of a new game, and what it keeps and what begins anew. */
export function newGameView({ brushes, onStart, onClose }: NewGameSpec): HTMLElement {
  let chosen: Mode = 'easy';
  const start = button('', { kind: 'main', icon: 'next', iconAfter: true, onClick: () => onStart(chosen) });
  const cards = MODES.map(({ mode, label, rule, note, back }) => {
    const card = create(
      'button',
      { type: 'button', className: 'mode-card' },
      create('span', { className: 'mode-head' }, create('b', {}, label), create('span', { className: 'chip' }, 'WYBRANY')),
      scheme(back),
      create('span', { className: 'rule' }, rule),
      create('small', {}, note),
    );
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-label', label);
    card.addEventListener('click', () => choose(mode));
    return card;
  });
  const choose = (mode: Mode): void => {
    chosen = mode;
    cards.forEach((card, index) => card.setAttribute('aria-checked', String(MODES[index]!.mode === mode)));
    start.firstElementChild!.textContent = `Zacznij · ${MODES.find((one) => one.mode === mode)!.label}`;
  };
  choose('easy');
  const modes = create('div', { className: 'modes' }, ...cards);
  modes.setAttribute('role', 'radiogroup');
  modes.setAttribute('aria-label', 'Tryb');
  cards[0]!.dataset['focus'] = '';

  const lead = create('p', { className: 'lead' }, 'Wybierz Tryb. ', create('b', {}, 'Nie zmienisz go w trakcie gry.'));
  const stays = create('div', {}, create('b', { className: 'keep' }, 'ZOSTAJE'), create('span', {}, 'Pokój i Wystrój · Kronika · Malunki · Osiągnięcia'));
  const anew = create('div', {}, create('b', { className: 'lose' }, 'ZACZYNA SIĘ OD NOWA'), create('span', {}, `Zapis i postęp Rozdziałów · Pędzle: ${brushes ?? 0} → 0`));
  return dialog(
    'Nowa gra',
    onClose,
    'new-game',
    lead,
    modes,
    create('p', { className: 'note' }, 'W obu Trybach po Game over wracasz z trzema życiami, a zdobyte Pędzle zostają.'),
    create('div', { className: 'keeps' }, stays, ...(brushes === null ? [] : [anew])),
    create('div', { className: 'ui-actions' }, button('Anuluj', { onClick: onClose }), start),
  );
}

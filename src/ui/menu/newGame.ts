import type { Mode } from '../../core/save';
import { create } from '../dom';
import { button, dialog } from './kit';

export const MODE_LABELS: Record<Mode, string> = { easy: 'Łatwy', classic: 'Klasyczny', real: 'Rzeczywisty' };

const MODES: { mode: Mode; label: string; rule: string; note: string; back: number }[] = [
  { mode: 'easy', label: MODE_LABELS.easy, rule: 'Game over cofa do początku Poziomu.', note: 'Dobry na pierwsze przejście.', back: 1 },
  { mode: 'classic', label: MODE_LABELS.classic, rule: 'Game over cofa do początku Rozdziału.', note: 'Jak w dawnych platformówkach.', back: 3 },
  {
    mode: 'real',
    label: MODE_LABELS.real,
    rule: 'Jedno życie, Cebule go nie dają. Śmierć cofa do początku gry.',
    note: 'Pędzle zostają: kupisz za nie Wyposażenie, które pomaga.',
    back: 3,
  },
];
const LOCKED_NOTE = 'Ukończ pierwszy Rozdział, żeby odblokować.';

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
  /** Real mode opens after the first chapter. */
  realOpen: boolean;
  onStart: (mode: Mode) => void;
  onClose: () => void;
}

/** Choosing the mode of a new game, and what it keeps and what begins anew. */
export function newGameView({ brushes, realOpen, onStart, onClose }: NewGameSpec): HTMLElement {
  let chosen: Mode = 'easy';
  const start = button('', { kind: 'main', icon: 'next', iconAfter: true, onClick: () => onStart(chosen) });
  const cards = MODES.map(({ mode, label, rule, note, back }) => {
    const locked = mode === 'real' && !realOpen;
    const card = create(
      'button',
      { type: 'button', className: `mode-card${locked ? ' locked' : ''}` },
      create('span', { className: 'mode-head' }, create('b', {}, label), create('span', { className: 'chip' }, 'WYBRANY')),
      scheme(back),
      create('span', { className: 'rule' }, rule),
      create('small', {}, locked ? LOCKED_NOTE : note),
    );
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-label', locked ? `${label}, zablokowany` : label);
    if (locked) card.setAttribute('aria-disabled', 'true');
    else card.addEventListener('click', () => choose(mode));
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
    create('p', { className: 'note' }, 'W Łatwym i Klasycznym po Game over wracasz z trzema życiami. W każdym Trybie zdobyte Pędzle zostają.'),
    create('div', { className: 'keeps' }, stays, ...(brushes === null ? [] : [anew])),
    create('div', { className: 'ui-actions' }, button('Anuluj', { onClick: onClose }), start),
  );
}

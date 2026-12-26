/** The window of Klasy over the Poczekalnia (docs/Fale-multiplayer.md §17.5): what each gives and takes, and how to earn it. */
import { CLASS_IDS, CLASS_NAMES, DEFAULT_CLASS, FALE_ONLY, statsOf, UNLOCK_HINTS, type ClassId, type EarnedClass } from '../sim/classes';
import { create } from '../ui/dom';
import { dialog, icon } from '../ui/menu/kit';
import { classIcon } from './ui';

export interface ClassTrait {
  good: boolean;
  text: string;
}

const percent = (part: number): string => `${part > 0 ? '+' : '−'}${Math.round(Math.abs(part) * 100)}%`;
const seconds = (ms: number): string => `${String(ms / 1000).replace('.', ',')} s`;

/** What a Klasa changes against the Podstawowa, the gains first. */
export function classTraits(id: ClassId): ClassTrait[] {
  const stats = statsOf(id);
  const base = statsOf(DEFAULT_CLASS);
  const traits: ClassTrait[] = [];
  const add = (change: number, text: string): void => {
    if (change !== 0) traits.push({ good: change > 0, text });
  };
  add(stats.hearts - base.hearts, `Serca: ${stats.hearts} zamiast ${base.hearts}`);
  add(stats.reviveRate - base.reviveRate, `Tempo wskrzeszania ×${stats.reviveRate}`);
  add(stats.garlic - base.garlic, `Najwięcej Czosnków: ${stats.garlic} zamiast ${base.garlic}`);
  add(stats.run, `${percent(stats.run)} prędkości`);
  add(stats.jump, `${percent(stats.jump)} wysokości skoku`);
  add(stats.reach, `${percent(stats.reach)} zasięgu oddechu`);
  add(base.cooldown - stats.cooldown, `Oddech co ${seconds(stats.cooldown)} zamiast ${seconds(base.cooldown)}`);
  add(stats.meals - base.meals, `Posiłki w Przerwie: ${stats.meals} zamiast ${base.meals}`);
  add(-stats.drawPrice, `${percent(stats.drawPrice)} ceny losu u artysty`);
  add(-stats.cardPrice, `${percent(stats.cardPrice)} ceny kart u Sovereigna`);
  if (!stats.hulia) add(-1, 'Hulia nic ci nie sprzeda');
  return traits.sort((a, b) => Number(b.good) - Number(a.good));
}

export interface ClassSpec {
  chosen: ClassId;
  /** Klasy of her account; null while unknown. */
  earned: readonly EarnedClass[] | null;
  message: string | null;
  /** The Poczekalnia of a Wyprawa: Klasy only for Fale cannot be taken there. */
  expedition: boolean;
  onChoose: (id: ClassId) => void;
  onClose: () => void;
}

export function classView(spec: ClassSpec): HTMLElement {
  const cards = CLASS_IDS.map((id) => {
    const earned = id === DEFAULT_CLASS || spec.earned?.includes(id);
    const hint = !earned ? UNLOCK_HINTS[id] : spec.expedition && FALE_ONLY.includes(id) ? 'Tylko w Falach.' : null;
    const chosen = id === spec.chosen;
    const traits = classTraits(id);
    const card = create(
      'button',
      { type: 'button', className: `fale-class${hint ? ' locked' : ''}`, disabled: hint !== null },
      create('span', { className: 'fale-class-head' }, classIcon(id, { scale: 3 }), create('b', {}, CLASS_NAMES[id])),
      create(
        'span',
        { className: 'fale-class-traits' },
        ...(traits.length > 0 ? traits.map(({ good, text }) => create('span', { className: good ? 'good' : 'bad' }, text)) : [create('span', {}, 'Bez zalet i wad.')]),
      ),
      ...(hint ? [create('span', { className: 'fale-class-lock' }, icon('lock', 16), create('span', {}, hint))] : []),
      ...(chosen ? [create('span', { className: 'fale-class-chosen' }, icon('check', 16), 'Wybrana')] : []),
    );
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(chosen));
    card.dataset['id'] = id;
    if (chosen) card.dataset['focus'] = '';
    card.addEventListener('click', () => spec.onChoose(id));
    return card;
  });
  const list = create('div', { className: 'fale-classes' }, ...cards);
  list.setAttribute('role', 'radiogroup');
  list.setAttribute('aria-label', 'Klasa');
  return dialog(
    'Klasa',
    spec.onClose,
    'fale-class-window',
    create('p', { className: 'fale-hint' }, 'Na cały Mecz. Ulepszenia z Przerwy dodają się do Klasy.'),
    ...(spec.message ? [create('p', { className: 'fale-message', role: 'alert' }, spec.message)] : []),
    list,
  );
}

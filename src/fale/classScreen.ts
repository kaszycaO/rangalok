/** The window of Klasy over the Poczekalnia (docs/Fale-multiplayer.md §17.5): what each gives and takes, and how to earn it. */
import { RUN_CLASSES, type RunClassRules } from '../config/expedition';
import { TILE } from '../config/gameplay';
import { CLASS_IDS, classIn, CLASS_NAMES, DEFAULT_CLASS, EXPEDITION_ONLY, FALE_ONLY, statsOf, UNLOCK_HINTS, type ClassId, type EarnedClass } from '../sim/classes';
import { WEAPON_FINDS } from '../sim/expedition/finds';
import { create } from '../ui/dom';
import { button, dialog, icon } from '../ui/menu/kit';
import { classIcon } from './ui';

export interface ClassTrait {
  good: boolean;
  text: string;
}

const percent = (part: number): string => `${part > 0 ? '+' : '−'}${Math.round(Math.abs(part) * 100)}%`;
const seconds = (ms: number): string => `${String(ms / 1000).replace('.', ',')} s`;

type Add = (change: number, text: string) => void;

const gainsFirst = (fill: (add: Add) => void): ClassTrait[] => {
  const traits: ClassTrait[] = [];
  fill((change, text) => {
    if (change !== 0) traits.push({ good: change > 0, text });
  });
  return traits.sort((a, b) => Number(b.good) - Number(a.good));
};

/** What a Klasa changes in Fale against the Podstawowa, the gains first. */
export const classTraits = (id: ClassId): ClassTrait[] => gainsFirst((add) => {
  const stats = statsOf(id);
  const base = statsOf(DEFAULT_CLASS);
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
});

/** The same in a Wyprawa. */
export const runTraits = (id: ClassId): ClassTrait[] => gainsFirst((add) => {
  const stats = statsOf(id);
  const base = statsOf(DEFAULT_CLASS);
  const rules: RunClassRules = RUN_CLASSES[id];
  const [first, second] = rules.starts ?? ['breath', null];
  if (first !== 'breath') add(1, `Na start ${WEAPON_FINDS[first].name} zamiast oddechu`);
  if (second) add(1, `Na start dodatkowo ${second === 'random' ? 'losowa Broń' : WEAPON_FINDS[second].name}`);
  add(stats.hearts - base.hearts, `Serca: ${stats.hearts} zamiast ${base.hearts}`);
  add(stats.reviveRate - base.reviveRate, `Tempo wskrzeszania ×${stats.reviveRate}`);
  add(stats.run, `${percent(stats.run)} prędkości`);
  add(stats.jump, `${percent(stats.jump)} wysokości skoku`);
  const damage = (rules.damage ?? 1) - 1;
  add(damage, `Twoja Broń zadaje ${percent(damage)} obrażeń`);
  const garlic = 1 - (rules.garlicCooldown ?? 1);
  add(garlic, `Czosnkowa Broń odnawia się o ${Math.round(garlic * 100)}% krócej`);
  if (rules.reek) add(1, 'Czosnkowa Broń zostawia słabe Zaczadzenie');
  const plain = (rules.plain ?? 1) - 1;
  add(plain, `Każda inna Broń zadaje ${percent(plain)} obrażeń`);
  add(rules.reach ?? 0, `Twoja Broń ma ${percent(rules.reach ?? 0)} zasięgu`);
  if (rules.far) add(rules.far.damage - 1, `${percent(rules.far.damage - 1)} obrażeń wampirom ${rules.far.from / TILE} pola od ciebie i dalej`);
  add(rules.breathReach ?? 0, `${percent(rules.breathReach ?? 0)} zasięgu oddechu`);
  if (rules.luck) add(1, `${Math.round(rules.luck * 100)}% szans na lepszą jakość ze Skrzynki`);
  add(-(rules.chests ?? 0), `${percent(rules.chests ?? 0)} ceny Skrzynek`);
  add(-(rules.draw ?? 0), `${percent(rules.draw ?? 0)} ceny losu u artysty`);
  add(-(rules.cards ?? 0), `${percent(rules.cards ?? 0)} ceny kart u Sovereigna`);
});

export interface ClassSpec {
  chosen: ClassId;
  /** Klasy of her account; null while unknown. */
  earned: readonly EarnedClass[] | null;
  message: string | null;
  /** The Poczekalnia of a Wyprawa, not of Fale: each has a Klasa the other has not. */
  expedition: boolean;
  onChoose: (id: ClassId) => void;
  onClose: () => void;
}

export function classView(spec: ClassSpec): HTMLElement {
  // On a phone seven cards are too many at once: their names at the left, the one she looks at whole at the right.
  const one = matchMedia('(max-height: 500px)').matches;
  const detail = create('div', { className: 'fale-class-detail' });
  const cards = CLASS_IDS.map((id) => {
    const earned = id === DEFAULT_CLASS || spec.earned?.includes(id);
    const hint = !earned ? UNLOCK_HINTS[id] : classIn(id, spec.expedition) === id ? null : spec.expedition ? 'Tylko w Falach.' : 'Tylko w Wyprawie.';
    const chosen = id === spec.chosen;
    const traits = EXPEDITION_ONLY.includes(id) || (spec.expedition && !FALE_ONLY.includes(id)) ? runTraits(id) : classTraits(id);
    const card = create(
      'button',
      { type: 'button', className: `fale-class${hint ? ' locked' : ''}`, disabled: hint !== null && !one },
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
    if (one) {
      const row = create('button', { type: 'button', className: `fale-class-row${hint ? ' locked' : ''}` }, classIcon(id, { scale: 2 }), create('b', {}, CLASS_NAMES[id]), ...(hint ? [icon('lock', 16)] : chosen ? [icon('check', 16)] : []));
      row.setAttribute('role', 'radio');
      row.setAttribute('aria-checked', String(chosen));
      row.dataset['id'] = id;
      if (chosen) row.dataset['focus'] = '';
      const whole = create('div', { className: card.className }, ...card.childNodes, ...(hint || chosen ? [] : [button('Wybierz', { kind: 'main', label: `Wybierz: ${CLASS_NAMES[id]}`, onClick: () => spec.onChoose(id) })]));
      const look = (): void => {
        for (const other of row.parentElement?.children ?? []) other.classList.toggle('looked', other === row);
        detail.replaceChildren(whole);
      };
      row.addEventListener('click', look);
      if (chosen) {
        row.classList.add('looked');
        detail.replaceChildren(whole);
      }
      return row;
    }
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
    create('p', { className: 'fale-hint' }, spec.expedition ? 'Na całą Wyprawę. Znaleziska dodają się do Klasy.' : 'Na cały Mecz. Ulepszenia z Przerwy dodają się do Klasy.'),
    ...(spec.message ? [create('p', { className: 'fale-message', role: 'alert' }, spec.message)] : []),
    ...(one ? [create('div', { className: 'fale-class-one' }, list, detail)] : [list]),
  );
}

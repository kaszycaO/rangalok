import { formatTime, type LevelGoals, type LevelSummary, type NewRecords } from '../core/summary';
import { create } from './dom';

const GOAL_NAMES: Record<keyof LevelGoals, string> = { brushes: 'Pędzle', colors: 'Kolor', flawless: 'Bez poprawek' };
const GOALS = Object.keys(GOAL_NAMES) as (keyof LevelGoals)[];

/** A diya, lit or not: the checkpoint's own picture. */
export function diya(lit: boolean, small = false): HTMLElement {
  const lamp = create('span', { className: `diya${lit ? ' lit' : ''}${small ? ' small' : ''}`, role: 'img', ariaLabel: lit ? 'zapalona lampka' : 'zgaszona lampka' });
  lamp.style.backgroundImage = 'url(assets/sprites/checkpoint.png)';
  return lamp;
}

/** Three lamps of a level, e.g. on its card. */
export function lampRow(goals: LevelGoals, small = false): HTMLElement {
  const row = create('span', { className: 'lamps' }, ...GOALS.map((goal) => diya(goals[goal], small)));
  row.title = GOALS.map((goal) => `${GOAL_NAMES[goal]}: ${goals[goal] ? 'tak' : 'nie'}`).join(', ');
  return row;
}

const percent = ({ have, need }: { have: number; need: number }): number => (need === 0 ? 100 : Math.floor((100 * have) / need));

/** What the level brought, shown at its finish. */
export function summaryView(summary: LevelSummary, beaten: NewRecords | null): HTMLElement {
  const { goals, brushes, vampires, boss, deaths, time, finds } = summary;
  const details: Record<keyof LevelGoals, string> = {
    brushes: `${brushes.have} z ${brushes.need}`,
    colors: boss ? 'Bossowie pokonani' : vampires.need === 0 ? 'Bez wampirów' : `${percent(vampires)}% · wampiry ${vampires.have} z ${vampires.need}`,
    flawless: deaths === 0 ? 'Bez straty życia' : `Śmierci: ${deaths}`,
  };
  const lamps = create(
    'div',
    { className: 'summary-goals' },
    ...GOALS.map((goal) =>
      create('div', { className: `summary-goal${goals[goal] ? ' met' : ''}` }, diya(goals[goal]), create('b', {}, GOAL_NAMES[goal]), create('small', {}, details[goal])),
    ),
  );
  const timeRow = create('p', { className: 'summary-time' }, `Czas: ${formatTime(time)}`);
  if (beaten?.time) timeRow.append(create('em', {}, ' · Nowy rekord!'));
  const view = create('div', { className: 'summary' }, lamps);
  if (beaten?.lamps) view.append(create('p', { className: 'summary-record' }, 'Najwięcej lampek w tym Poziomie!'));
  view.append(timeRow);
  if (finds.length > 0) {
    view.append(
      create(
        'ul',
        { className: 'summary-finds' },
        ...finds.map(({ label, have, need }) => {
          const found = have >= need;
          const count = need > 1 ? ` ${have} z ${need}` : '';
          return create('li', { className: found ? 'found' : '' }, create('span', { className: 'mark' }, found ? '✓' : '?'), `${label}${count}`);
        }),
      ),
    );
  }
  return view;
}

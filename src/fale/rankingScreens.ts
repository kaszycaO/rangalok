/** The summary after a Mecz, the Ranking and the numbers of Fale in the Konto (docs/Fale-multiplayer.md §1.1, §14). */
import type { Send } from '../account/api';
import { achievement } from '../core/achievements';
import { FEAT_ACHIEVEMENT } from './rewards';
import { formatTime, RANKING_SIZE, type FaleStats, type MatchSummary, type RankingEntry, type RankingTable, type RankingView, type Standing } from '../sim/ranking';
import { create } from '../ui/dom';
import { button, choice, dialog } from '../ui/menu/kit';
import { DISTRICTS } from './screens';
import { PLAYER_COLORS } from './ui';

const TABLE_NAMES: Record<RankingTable, string> = { wave: 'Fala', points: 'Punkty' };

/** "1. miejsce" in the top 100, or how many teams it beats. */
function standingText(standing: Standing): string {
  if (standing.place !== null) return `${standing.place}. miejsce`;
  return `lepiej niż ${standing.betterThan}% drużyn`;
}

export interface SummarySpec {
  /** The match as the last snapshot showed it, before the server's summary comes. */
  wave: number;
  time: number;
  points: number;
  nicks: string[];
  summary: MatchSummary | null;
  you: number;
  /** Dodaj do znajomych (§1.1): resolves with what to say. */
  onFriend: (tag: string) => Promise<string>;
  onAgain: () => void;
  onMenu: () => void;
}

/** §1.1: what the team reached and where it stands, then everyone's numbers. */
export function summaryView(spec: SummarySpec): HTMLElement {
  const { summary } = spec;
  const lead = create('p', { className: 'lead' }, `Pokonane Fale: ${spec.wave} · Punkty: ${spec.points} · Czas: ${formatTime(spec.time)}`);
  const standings = !summary
    ? create('p', { className: 'faint small' }, 'Zapisuję wynik…')
    : summary.standings
      ? create(
          'div',
          { className: 'fale-standings' },
          ...(['wave', 'points'] as const).map((table) => create('div', {}, create('span', { className: 'ui-label' }, `Ranking · ${TABLE_NAMES[table]}`), create('b', {}, standingText(summary.standings![table])))),
        )
      : create('p', { className: 'faint small' }, 'Wyniku nie udało się zapisać w Rankingu.');
  const players = summary?.players ?? spec.nicks.map((nick) => ({ nick, kills: 0, revives: 0, downs: 0, earned: 0, best: null, left: null, tag: null, feats: [] }));
  const rows = players.map((player, index) => {
    const row = create(
      'li',
      { className: `fale-player${index === spec.you ? ' you' : ''}` },
      create('b', { className: 'fale-nick' }, player.nick),
      ...(summary
        ? [
            create('span', {}, `Zabójstwa ${player.kills}`),
            create('span', {}, `Wskrzeszenia ${player.revives}`),
            create('span', {}, `Powalenia ${player.downs}`),
            create('span', {}, `Pędzle ${player.earned}`),
            create('span', { className: 'fale-best' }, player.left !== null ? `Wyjście w Fali ${player.left}` : (player.best ?? 'bez Ulepszeń')),
            ...player.feats.map((feat) => create('span', { className: 'fale-feat', title: achievement(FEAT_ACHIEVEMENT[feat]).hint }, achievement(FEAT_ACHIEVEMENT[feat]).title)),
          ]
        : []),
    );
    if (summary && index !== spec.you && player.tag) {
      const tag = player.tag;
      const add = button('Dodaj do znajomych', {
        icon: 'friends',
        className: 'fale-friend',
        onClick: () => {
          add.disabled = true;
          void spec.onFriend(tag).then((text) => add.replaceWith(create('span', { className: 'faint small' }, text)));
        },
      });
      row.append(add);
    }
    row.style.setProperty('--player', PLAYER_COLORS[index] ?? PLAYER_COLORS[0]);
    return row;
  });
  const again = button('Zagraj ponownie', { kind: 'main', icon: 'next', iconAfter: true, onClick: spec.onAgain });
  again.dataset['focus'] = '';
  return dialog(
    'Koniec meczu',
    spec.onAgain,
    'fale-summary',
    lead,
    standings,
    create('ul', { className: 'fale-team' }, ...rows),
    create('div', { className: 'ui-actions' }, button('Menu', { onClick: spec.onMenu }), again),
  );
}

export interface RankingSpec {
  send: Send;
  /** Her nick, to mark her entries. */
  nick: string;
  onClose: () => void;
}

const entryRow = (entry: RankingEntry, nick: string, table: RankingTable): HTMLElement =>
  create(
    'li',
    { className: `fale-entry${entry.nicks.includes(nick) ? ' you' : ''}` },
    create('b', { className: 'fale-place-number' }, String(entry.place)),
    create('span', { className: 'fale-nicks' }, entry.nicks.join(', ')),
    create('span', { className: table === 'wave' ? 'main' : '' }, `Fala ${entry.wave}`),
    create('span', {}, formatTime(entry.time)),
    create('span', { className: table === 'points' ? 'main' : '' }, String(entry.points)),
  );

/** §14.1: a table for each Dzielnica, number of players and kind; the top 100 and her own best. */
export function rankingView(spec: RankingSpec): HTMLElement {
  let district = DISTRICTS[0]!.id;
  let players = 1;
  let table: RankingTable = 'wave';
  let asked = 0;
  const filters = create('div', { className: 'fale-ranking-filters' });
  const list = create('div', { className: 'fale-ranking-list' });
  list.setAttribute('aria-live', 'polite');

  const load = async (): Promise<void> => {
    const question = ++asked;
    list.replaceChildren(create('p', { className: 'faint' }, 'Wczytuję…'));
    let view: RankingView;
    try {
      view = await spec.send<RankingView>('GET', `fale/ranking?district=${district}&players=${players}&table=${table}`);
    } catch (error) {
      if (question === asked) list.replaceChildren(create('p', { className: 'fale-message', role: 'alert' }, error instanceof Error ? error.message : 'Coś poszło nie tak.'));
      return;
    }
    if (question !== asked) return;
    if (view.top.length === 0) {
      list.replaceChildren(create('p', { className: 'faint' }, 'Jeszcze nikt tu nie zagrał. Bądźcie pierwsi!'));
      return;
    }
    const mine = view.mine && view.mine.place > RANKING_SIZE ? [create('p', { className: 'ui-label' }, 'Twój najlepszy'), create('ol', { className: 'fale-entries' }, entryRow(view.mine, spec.nick, table))] : [];
    list.replaceChildren(create('ol', { className: 'fale-entries' }, ...view.top.map((entry) => entryRow(entry, spec.nick, table))), ...mine);
  };

  const render = (): void => {
    filters.replaceChildren(
      ...(DISTRICTS.length > 1 ? [choice(DISTRICTS.map(({ id, name }) => ({ id, label: name })), district, (id) => ((district = id), update()), { label: 'Dzielnica' })] : []),
      choice(
        (['1', '2', '3', '4'] as const).map((id) => ({ id, label: id === '1' ? '1 gracz' : `${id} graczy` })),
        String(players) as '1' | '2' | '3' | '4',
        (id) => ((players = Number(id)), update()),
        { label: 'Liczba graczy' },
      ),
      choice(
        (['wave', 'points'] as const).map((id) => ({ id, label: TABLE_NAMES[id] })),
        table,
        (id) => ((table = id), update()),
        { label: 'Tabela' },
      ),
    );
  };
  const update = (): void => {
    render();
    void load();
  };
  update();
  return dialog('Ranking', spec.onClose, 'fale-ranking', filters, list);
}

/** §14.2: the tab Fale of the Konto, as label and value pairs. */
export function faleStatsRows(stats: FaleStats): [string, string][] {
  const best = (['1', '2', '3', '4'] as const).map((players) => stats.best[players] ?? 0);
  return [
    ['Rozegrane mecze', String(stats.matches)],
    ['Najlepsza Fala', best.map((wave, index) => `${index + 1}: ${wave || '—'}`).join(' · ')],
    ['Zabójstwa', String(stats.kills)],
    ['Wskrzeszenia', String(stats.revives)],
    ['Powalenia', String(stats.downs)],
    ['Ulubione ulepszenie', stats.favourite ?? '—'],
  ];
}

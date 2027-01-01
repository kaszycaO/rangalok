/** The summary after a Mecz, the Ranking and the numbers of Fale in the Konto (docs/Fale-multiplayer.md §1.1, §14). */
import type { Send } from '../account/api';
import { achievement } from '../core/achievements';
import { FEAT_ACHIEVEMENT } from './rewards';
import { CLASS_NAMES, DEFAULT_CLASS, type ClassId } from '../sim/classes';
import { formatTime, RANKING_SIZE, SIEGE_WAVE, TEAM_SIZES, type TeamSize, type FaleStats, type MatchSummary, type PlayerSummary, type RankingEntry, type RankingTable, type RankingView, type Standing } from '../sim/ranking';
import type { RunEntry, RunRankingView, RunStats } from '../sim/expedition/records';
import { EXPEDITION_PLACE, type RunTable } from '../sim/expedition/result';
import type { Tie } from '../sim/friends';
import { create } from '../ui/dom';
import { button, choice, icon } from '../ui/menu/kit';
import { DISTRICTS, gap, modeSwitch, emptyView, page, pageHead, type TopLine } from './screens';
import { lookPreview } from './lookSheets';
import { classMark, grouped, PLAYER_COLORS, playerNumber, uiIcon } from './ui';
import { READY_IDS, readyOf } from '../sim/looks';
import { slices } from '../sim/skins';
import type { Look } from '../sim/looks';
import { LOBBY_SIZE } from '../sim/protocol';


export interface SummarySpec {
  /** The match as the last snapshot showed it, before the server's summary comes. */
  wave: number;
  time: number;
  points: number;
  nicks: string[];
  looks: readonly (Look | null)[];
  /** Their Klasy; empty when the match ended before it was seen. */
  classes: readonly ClassId[];
  district: string;
  summary: MatchSummary | null;
  you: number;
  /** Dodaj do znajomych (§1.1): resolves with what to say. */
  onFriend: (tag: string) => Promise<string>;
  /** Who is a friend already, or asked; null when it cannot be known. */
  ties: Promise<((tag: string) => Tie) | null>;
  onAgain: () => void;
  onMenu: () => void;
}

/** "#38" in the top 100, else how many teams it beats. */
export const shortStanding = (standing: Standing): string => (standing.place !== null ? `#${standing.place}` : `lepiej niż ${standing.betterThan}%`);

/** "Ania#2210" → "#2210". */
const tagNumber = (tag: string | null): string => (tag && tag.includes('#') ? tag.slice(tag.indexOf('#')) : '');

/** One title for each player, from what she did most in the team; none alone. */
export function awardsOf(players: readonly Pick<PlayerSummary, 'revives' | 'kills' | 'earned'>[]): (string | null)[] {
  const awards: (string | null)[] = players.map(() => null);
  if (players.length < 2) return awards;
  const titles: [keyof Pick<PlayerSummary, 'revives' | 'kills' | 'earned'>, string][] = [
    ['revives', 'ANIOŁ STRÓŻ'],
    ['kills', 'NAJWIĘCEJ ZABÓJSTW'],
    ['earned', 'NAJWIĘCEJ PĘDZLI'],
  ];
  for (const [key, title] of titles) {
    const most = Math.max(...players.map((player) => player[key]));
    if (most <= 0) continue;
    const best = players.findIndex((player, index) => player[key] === most && awards[index] === null);
    if (best >= 0 && players.filter((player) => player[key] === most).length === 1) awards[best] = title;
  }
  return awards;
}

/** NOWE NAGRODY: Klasy new to her, Osiągnięcia proven in this match and the Kamienie milowe it has reached (§15). */
function rewardsPlate(wave: number, mine: PlayerSummary | undefined): HTMLElement {
  const items: HTMLElement[] = [];
  for (const id of READY_IDS) {
    const unlock = readyOf(id).unlock;
    if (unlock.kind !== 'milestone' || unlock.wave > wave || unlock.after !== undefined) continue;
    items.push(rewardItem('milestone', `KAMIEŃ MILOWY · FALA ${unlock.wave}`, `Postać: ${readyOf(id).name}`));
  }
  if (wave >= SIEGE_WAVE) items.push(rewardItem('milestone', `OBLĘŻENIE · FALA ${SIEGE_WAVE}`, 'Obraz Oblężenia do Pokoju'));
  for (const id of mine?.classes ?? []) items.push(rewardItem('feat', 'NOWA KLASA', CLASS_NAMES[id], 'Wybierzesz ją w Poczekalni.'));
  for (const feat of mine?.feats ?? []) {
    const { title, hint } = achievement(FEAT_ACHIEVEMENT[feat]);
    items.push(rewardItem('feat', 'OSIĄGNIĘCIE', title, hint));
  }
  const next = READY_IDS.map((id) => readyOf(id).unlock).flatMap((unlock) => (unlock.kind === 'milestone' && unlock.wave > wave ? [unlock.wave] : []));
  if (items.length === 0) {
    items.push(create('p', { className: 'fale-reward-none' }, next.length > 0 ? `Następny Kamień milowy: Fala ${Math.min(...next)}.` : 'Tym razem bez nowych nagród.'));
  }
  return create(
    'div',
    { className: 'fale-rewards fale-plate' },
    create('span', { className: 'fale-caption' }, 'NAGRODY Z MECZU'),
    ...breadReward(mine),
    ...items,
    create('span', { className: 'fale-reward-note' }, 'Pędzle meczu przepadają. Nagrody zostają na koncie, a te już zdobyte nie wracają drugi raz.'),
  );
}

/** Kromki chleba of this match (§20); nothing until the server has saved it. */
export const breadReward = (mine: { bread: number } | undefined): HTMLElement[] => (mine && mine.bread > 0 ? [rewardItem('bread', 'KROMKI CHLEBA', `+${slices(mine.bread)}`, 'Na skiny w Sklepie Multiplayer.')] : []);

export function rewardItem(kind: 'milestone' | 'feat' | 'bread', caption: string, title: string, hint?: string): HTMLElement {
  return create(
    'div',
    { className: `fale-reward ${kind}` },
    uiIcon(kind === 'milestone' ? 'gem' : kind === 'bread' ? 'bread' : 'check', { scale: 3 }),
    create('span', {}, create('small', {}, caption), create('b', {}, title), ...(hint ? [create('span', {}, hint)] : [])),
  );
}

export interface EndCard {
  index: number;
  nick: string;
  classId: ClassId;
  look: Look | null;
  award: string | null;
  stats: readonly (readonly [name: string, value: string])[];
  /** The server's numbers have come. */
  saved: boolean;
  tag: string | null;
  /** She left before the end. */
  left: boolean;
  you: boolean;
  onFriend: (tag: string) => Promise<string>;
  /** Who is a friend already, or asked; null when it cannot be known. */
  ties: Promise<((tag: string) => Tie) | null>;
  /** Under her numbers. */
  extra?: Node[];
}

/** One player in the summary of a Mecz or of a Wyprawa. */
export function endCard(spec: EndCard): HTMLElement {
  const { index, classId, tag } = spec;
  const head = create(
    'div',
    { className: 'fale-end-head' },
    playerNumber(index),
    ...classMark(classId),
    create('b', {}, spec.nick),
    create('span', { className: 'fale-place-tag' }, tagNumber(tag)),
    ...(spec.award ? [create('span', { className: 'fale-award' }, spec.award)] : []),
  );
  const stage = create('div', { className: 'fale-end-stage' }, create('span', { className: 'fale-floor' }), ...(spec.look ? [lookPreview(spec.look, { scale: 3, classId })] : []));
  const list = create('dl', { className: 'fale-end-stats' }, ...spec.stats.flatMap(([name, value]) => [create('dt', {}, name), create('dd', {}, spec.saved ? value : '…')]));
  let foot: HTMLElement;
  if (spec.you) foot = create('span', { className: 'fale-end-you' }, 'To ty');
  else if (spec.saved && tag) {
    const slot = create('div', { className: 'fale-end-tie' });
    const say = (text: string): void => slot.replaceChildren(create('span', { className: 'fale-end-you' }, text));
    void spec.ties.then((tieOf) => {
      const tie = tieOf?.(tag) ?? 'none';
      if (tie === 'friend') return say('Jesteście znajomymi');
      if (tie === 'sent') return say('Zaproszenie wysłane');
      const add = button(tie === 'asking' ? 'Przyjmij zaproszenie' : '+ Dodaj do znajomych', {
        className: 'fale-friend',
        onClick: () => {
          add.disabled = true;
          void spec.onFriend(tag).then(say);
        },
      });
      slot.replaceChildren(add);
    });
    foot = slot;
  } else foot = create('span', { className: 'fale-end-you' }, spec.left ? 'Poza meczem' : '');
  const card = create('div', { className: `fale-end-card fale-plate${spec.you ? ' you' : ''}` }, head, stage, list, ...(spec.extra ?? []), create('div', { className: 'fale-end-foot' }, foot));
  card.style.setProperty('--player', PLAYER_COLORS[index] ?? PLAYER_COLORS[0]);
  return card;
}

/** §1.1: what the team reached and where it stands, then everyone's numbers, as on the canvas. */
export function summaryView(spec: SummarySpec): HTMLElement {
  const { summary } = spec;
  const players: readonly PlayerSummary[] = summary?.players ?? spec.nicks.map((nick) => ({ nick, kills: 0, revives: 0, downs: 0, earned: 0, best: null, left: null, tag: null, feats: [], classes: [], bread: 0 }));
  const count = summary?.crew ?? players.length;
  const title = create(
    'div',
    { className: 'fale-end-title' },
    create('span', { className: 'fale-end-kicker' }, 'KONIEC MECZU · DZIELNICA ZGASŁA'),
    create('h1', { id: 'screen-title', className: 'fale-end-wave' }, `Fala ${spec.wave}`),
    create('span', { className: 'fale-end-meta' }, `${spec.district} · ${count === 1 ? 'solo' : `${count} graczy`} · czas ${formatTime(spec.time)}`),
  );
  const points = create(
    'div',
    { className: 'fale-end-plate fale-plate' },
    uiIcon('gem', { scale: 3 }),
    create('span', {}, create('span', { className: 'fale-caption' }, 'PUNKTY DRUŻYNY'), create('b', { className: 'big' }, grouped(spec.points))),
  );
  const standings = summary?.standings;
  const ranking = create(
    'div',
    { className: 'fale-end-plate fale-plate fale-standings' },
    icon('trophy', 30),
    create(
      'span',
      {},
      create('span', { className: 'fale-caption' }, `RANKING · ${count === 1 ? 'SOLO' : `${count} GRACZY`}`),
      !summary
        ? create('span', { className: 'faint' }, 'Zapisuję wynik…')
        : standings
          ? create('b', {}, `Fale ${shortStanding(standings.wave)} · Punkty ${shortStanding(standings.points)}`)
          : create('span', { className: 'faint' }, 'Wyniku nie udało się zapisać w Rankingu.'),
    ),
  );
  const awards = awardsOf(players);
  const cards = players.flatMap((player, index) =>
    player.waited ? [] : endCard({
      index,
      nick: player.nick,
      classId: spec.classes[index] ?? DEFAULT_CLASS,
      look: spec.looks[index] ?? null,
      award: awards[index] ?? null,
      stats: [
        ['Zabójstwa', String(player.kills)],
        ['Wskrzeszenia', String(player.revives)],
        ['Powalenia', String(player.downs)],
        ['Pędzle zdobyte', String(player.earned)],
        player.left !== null ? ['Wyjście', `w Fali ${player.left}`] : ['Najlepsze', player.best ?? 'bez Ulepszeń'],
      ],
      saved: summary !== null,
      tag: player.tag,
      left: player.left !== null,
      you: index === spec.you,
      onFriend: spec.onFriend,
      ties: spec.ties,
    }),
  );
  const again = button(count === 1 ? 'Zagraj ponownie' : 'Zagraj ponownie · ten sam skład', { kind: 'main', icon: 'next', iconAfter: true, onClick: spec.onAgain, label: 'Zagraj ponownie' });
  again.dataset['focus'] = '';
  const view = create(
    'section',
    { className: 'fale-end-screen' },
    create(
      'div',
      { className: 'fale-end-scroll' },
      create('header', { className: 'fale-end-top' }, title, points, ranking),
      create('div', { className: `fale-end-grid players-${Math.min(cards.length, LOBBY_SIZE)}` }, ...cards, rewardsPlate(spec.wave, players[spec.you])),
    ),
    create('div', { className: 'fale-end-actions' }, button('Menu', { onClick: spec.onMenu }), again),
  );
  view.setAttribute('aria-labelledby', 'screen-title');
  return view;
}

export interface RankingSpec {
  send: Send;
  /** Her nick, to mark her entries. */
  nick: string;
  /** The mode she has open, and the Dzielnica of her last Poczekalnia. */
  wyprawa: boolean;
  district: string;
  onClose: () => void;
}

/** A column of the Ranking: one with a table is a way to order it. */
interface Column<Entry, Table> {
  name: string;
  table?: Table;
  value: (entry: Entry) => string;
}
interface AnyEntry {
  place: number;
  nicks: string[];
}
const FALE_COLUMNS: readonly Column<RankingEntry, RankingTable>[] = [
  { name: 'Fala', table: 'wave', value: ({ wave }) => String(wave) },
  { name: 'Czas', value: ({ time }) => formatTime(time) },
  { name: 'Punkty', table: 'points', value: ({ points }) => grouped(points) },
];
/** Najszybciej do Izabeli orders by the time, Najdalsza podróż by the Krainy. */
const RUN_COLUMNS: readonly Column<RunEntry, RunTable>[] = [
  { name: 'Krainy', table: 'farthest', value: ({ completed }) => String(completed) },
  { name: 'Czas', table: 'fastest', value: ({ time }) => formatTime(time) },
  { name: 'Wampiry', value: ({ beaten }) => grouped(beaten) },
];

function rankingTable<Entry extends AnyEntry, Table extends string>(columns: readonly Column<Entry, Table>[], table: Table, entries: readonly Entry[], mine: Entry | null, nick: string, onTable: (table: Table) => void): HTMLElement {
  const heads = columns.map((column) => {
    const node = create('th', { scope: 'col' });
    const wanted = column.table;
    if (wanted === undefined) {
      node.append(column.name);
      return node;
    }
    const chosen = wanted === table;
    const order = create('button', { type: 'button', title: chosen ? '' : `Ustaw według: ${column.name}` }, column.name, ...(chosen ? [create('span', { ariaHidden: 'true' }, ' ▼')] : []));
    order.addEventListener('click', () => onTable(wanted));
    node.setAttribute('aria-sort', !chosen ? 'none' : wanted === 'fastest' ? 'ascending' : 'descending');
    node.append(order);
    return node;
  });
  const row = (entry: Entry, className = ''): HTMLElement => {
    const you = entry.nicks.includes(nick);
    return create(
      'tr',
      { className: `fale-entry${you ? ' you' : ''}${className}` },
      create('td', { className: 'gold' }, String(entry.place)),
      create('th', { scope: 'row' }, entry.nicks.join(', '), ...(you ? [create('span', { className: 'fale-you' }, entry.nicks.length === 1 ? ' · to ty' : ' · z tobą')] : [])),
      ...columns.map((column) => create('td', { className: column.table === table ? 'gold' : '' }, column.value(entry))),
    );
  };
  return create(
    'table',
    { className: 'fale-entries' },
    create('thead', {}, create('tr', {}, create('th', { scope: 'col' }, 'Nr'), create('th', { scope: 'col' }, 'Drużyna'), ...heads)),
    create('tbody', {}, ...entries.map((entry) => row(entry))),
    // Beyond the top: hers stays in sight at the bottom.
    ...(mine ? [create('tfoot', {}, row(mine))] : []),
  );
}

/** The address of a table of the Ranking in the API. */
const faleTable = (district: string, players: number, table: RankingTable): string => `fale/ranking?district=${district}&players=${players}&table=${table}`;
const runTableOf = (players: number, table: RunTable): string => `wyprawa/ranking?players=${players}&table=${table}`;

/** The best six alone, for the screen with the modes. */
export async function topLines(send: Send, wyprawa: boolean, district: string, nick: string): Promise<TopLine[]> {
  const line = ({ place, nicks }: AnyEntry, result: string): TopLine => ({ place, name: nicks.join(', '), result, you: nicks.includes(nick) });
  if (wyprawa) return (await send<RunRankingView>('GET', runTableOf(1, 'farthest'))).top.slice(0, 6).map((entry) => line(entry, `Krainy: ${entry.completed}`));
  return (await send<RankingView>('GET', faleTable(district, 1, 'wave'))).top.slice(0, 6).map((entry) => line(entry, `Fala ${entry.wave}`));
}

/** Her own best in one place with so many players, in words. */
export async function ownBest(send: Send, district: string, players: number): Promise<string | null> {
  if (district !== EXPEDITION_PLACE) {
    const { mine } = await send<RankingView>('GET', faleTable(district, players, 'wave'));
    return mine && `Fala ${mine.wave}`;
  }
  const { mine } = await send<RunRankingView>('GET', runTableOf(players, 'farthest'));
  return mine && `Krainy: ${mine.completed}`;
}

/** §14.1: a table for each Dzielnica and number of players, in the order of a column; the top 100 and her own best. */
export function rankingView(spec: RankingSpec): HTMLElement {
  let { wyprawa, district } = spec;
  let runTable: RunTable = 'farthest';
  let table: RankingTable = 'wave';
  let players: TeamSize = '1';
  let asked = 0;
  const list = create('div', { className: 'fale-ranking-list' });
  list.setAttribute('aria-live', 'polite');
  const modes = create('div', { className: 'fale-ranking-modes' });
  const filters = create('div', { className: 'fale-ranking-filters' });

  const load = async (): Promise<void> => {
    const question = ++asked;
    let shown: HTMLElement;
    try {
      const empty = (text: string): HTMLElement => emptyView('crown', text, 'Zagraj', spec.onClose);
      const own = <Entry extends AnyEntry>(mine: Entry | null): Entry | null => (mine && mine.place > RANKING_SIZE ? mine : null);
      if (wyprawa) {
        const view = await spec.send<RunRankingView>('GET', runTableOf(Number(players), runTable));
        shown = rankingTable(RUN_COLUMNS, view.table, view.top, own(view.mine), spec.nick, (id) => ((runTable = id), update()));
        if (view.top.length === 0) shown = create('div', {}, shown, empty(runTable === 'fastest' ? 'Rani Izabeli nikt tu jeszcze nie pokonał. Bądźcie pierwsi!' : 'Jeszcze nikt tu nie zagrał. Bądźcie pierwsi!'));
      } else {
        const view = await spec.send<RankingView>('GET', faleTable(district, Number(players), table));
        shown = rankingTable(FALE_COLUMNS, view.table, view.top, own(view.mine), spec.nick, (id) => ((table = id), update()));
        if (view.top.length === 0) shown = create('div', {}, shown, empty('Jeszcze nikt tu nie zagrał. Bądźcie pierwsi!'));
      }
    } catch (error) {
      shown = create('p', { className: 'fale-message', role: 'alert' }, error instanceof Error ? error.message : 'Coś poszło nie tak.');
    }
    if (question !== asked) return;
    list.classList.remove('loading');
    list.replaceChildren(shown);
    list.scrollTop = 0;
  };

  const render = (): void => {
    modes.replaceChildren(modeSwitch(wyprawa, (run) => ((wyprawa = run), update())));
    // The same Dzielnice twice: a list beside the table, and one field where there is no room for it.
    const field = create('select', {}, ...DISTRICTS.map(({ id, name }) => create('option', { value: id, selected: id === district }, name)));
    field.setAttribute('aria-label', 'Dzielnica');
    field.addEventListener('change', () => ((district = field.value), update()));
    filters.replaceChildren(
      ...(wyprawa
        ? []
        : [
            create('span', { className: 'fale-caption wide' }, 'DZIELNICA'),
            create('div', { className: 'wide' }, choice(DISTRICTS.map(({ id, name }) => ({ id, label: name })), district, (id) => ((district = id), update()), { role: 'radio', label: 'Dzielnica', className: 'fale-ranking-districts' })),
            create('div', { className: 'mp-select narrow' }, field, icon('chevron', 16)),
          ]),
      create('span', { className: 'fale-caption wide' }, 'LICZBA GRACZY'),
      create('span', { className: 'narrow fale-ranking-count' }, 'Graczy'),
      choice(TEAM_SIZES.map((id) => ({ id, label: id })), players, (id) => ((players = id), update()), { role: 'radio', label: 'Liczba graczy', className: 'mp-switch' }),
    );
  };
  const update = (): void => {
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset['id'] : undefined;
    render();
    if (focused) [...filters.querySelectorAll<HTMLElement>('[data-id]'), ...modes.querySelectorAll<HTMLElement>('[data-id]')].find((node) => node.dataset['id'] === focused && node.offsetParent)?.focus();
    list.classList.add('loading');
    void load();
  };
  list.append(create('p', { className: 'faint' }, 'Wczytuję…'));
  update();
  return page('mp-ranking', pageHead('Ranking', { label: 'Wróć', onClick: spec.onClose }, gap(), modes), filters, list);
}

/** §14.2: the tab Fale of the Konto, as label and value pairs. */
export function faleStatsRows(stats: FaleStats): [string, string][] {
  const best = TEAM_SIZES.map((players) => stats.best[players] ?? 0);
  return [
    ['Rozegrane mecze', String(stats.matches)],
    ['Najlepsza Fala', best.map((wave, index) => `${index + 1}: ${wave || '—'}`).join(' · ')],
    ['Zabójstwa', String(stats.kills)],
    ['Wskrzeszenia', String(stats.revives)],
    ['Powalenia', String(stats.downs)],
    ['Ulubione ulepszenie', stats.favourite ?? '—'],
  ];
}

/** The same for the Wyprawa, under those of Fale. */
export function runStatsRows(stats: RunStats): [string, string][] {
  return [
    ['Wyprawy', String(stats.runs)],
    ['Najdalej: ukończone Krainy', stats.farthest > 0 ? String(stats.farthest) : '—'],
    ['Pokonana Rani Izabela', `${stats.wins}×`],
    ['Najszybciej do Izabeli', stats.fastest === null ? '—' : formatTime(stats.fastest)],
    ['Zabójstwa w Wyprawach', String(stats.kills)],
    ['Wskrzeszenia w Wyprawach', String(stats.revives)],
    ['Powalenia w Wyprawach', String(stats.downs)],
  ];
}

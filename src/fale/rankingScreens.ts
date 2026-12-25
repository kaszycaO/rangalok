/** The summary after a Mecz, the Ranking and the numbers of Fale in the Konto (docs/Fale-multiplayer.md §1.1, §14). */
import type { Send } from '../account/api';
import { achievement } from '../core/achievements';
import { FEAT_ACHIEVEMENT } from './rewards';
import { CLASS_NAMES, DEFAULT_CLASS, type ClassId } from '../sim/classes';
import { formatTime, RANKING_SIZE, SIEGE_WAVE, type FaleStats, type MatchSummary, type PlayerSummary, type RankingEntry, type RankingTable, type RankingView, type Standing } from '../sim/ranking';
import type { RunEntry, RunRankingView, RunStats } from '../sim/expedition/records';
import { RUN_TABLES, type RunTable } from '../sim/expedition/result';
import type { Tie } from '../sim/friends';
import { create } from '../ui/dom';
import { button, choice, dialog, icon } from '../ui/menu/kit';
import { DISTRICTS } from './screens';
import { lookPreview } from './lookSheets';
import { classMark, grouped, PLAYER_COLORS, playerNumber, uiIcon } from './ui';
import { READY_IDS, readyOf } from '../sim/looks';
import type { Look } from '../sim/looks';

const TABLE_NAMES: Record<RankingTable, string> = { wave: 'Fala', points: 'Punkty' };
const RUN_TABLE_NAMES: Record<RunTable, string> = { fastest: 'Najszybciej do Izabeli', farthest: 'Najdalsza podróż' };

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
    ...items,
    create('span', { className: 'fale-reward-note' }, 'Pędzle meczu przepadają. Nagrody zostają na koncie, a te już zdobyte nie wracają drugi raz.'),
  );
}

export function rewardItem(kind: 'milestone' | 'feat', caption: string, title: string, hint?: string): HTMLElement {
  return create(
    'div',
    { className: `fale-reward ${kind}` },
    uiIcon(kind === 'milestone' ? 'gem' : 'check', { scale: 3 }),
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
  const players = summary?.players ?? spec.nicks.map((nick) => ({ nick, kills: 0, revives: 0, downs: 0, earned: 0, best: null, left: null, tag: null, feats: [], classes: [] }));
  const count = players.length;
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
  const cards = players.map((player, index) =>
    endCard({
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
    create('header', { className: 'fale-end-top' }, title, points, ranking),
    create('div', { className: `fale-end-grid players-${count}` }, ...cards, rewardsPlate(spec.wave, players[spec.you])),
    create('div', { className: 'fale-end-actions' }, button('Menu', { onClick: spec.onMenu }), again),
  );
  view.setAttribute('aria-labelledby', 'screen-title');
  return view;
}

export interface RankingSpec {
  send: Send;
  /** Her nick, to mark her entries. */
  nick: string;
  /** The mode she has open. */
  wyprawa: boolean;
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

const runRow = (entry: RunEntry, nick: string, table: RunTable): HTMLElement =>
  create(
    'li',
    { className: `fale-entry${entry.nicks.includes(nick) ? ' you' : ''}` },
    create('b', { className: 'fale-place-number' }, String(entry.place)),
    create('span', { className: 'fale-nicks' }, entry.nicks.join(', ')),
    create('span', { className: table === 'farthest' ? 'main' : '' }, `Krainy ${entry.completed}`),
    create('span', { className: table === 'fastest' ? 'main' : '' }, formatTime(entry.time)),
    create('span', { title: 'Pokonane wampiry' }, `${entry.beaten} wamp.`),
  );

/** §14.1: a table for each Dzielnica, number of players and kind; the top 100 and her own best. */
export function rankingView(spec: RankingSpec): HTMLElement {
  let wyprawa = spec.wyprawa;
  let runTable: RunTable = 'fastest';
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
    let rows: HTMLElement[];
    let mine: HTMLElement | null = null;
    try {
      if (wyprawa) {
        const view = await spec.send<RunRankingView>('GET', `wyprawa/ranking?players=${players}&table=${runTable}`);
        rows = view.top.map((entry) => runRow(entry, spec.nick, view.table));
        if (view.mine && view.mine.place > RANKING_SIZE) mine = runRow(view.mine, spec.nick, view.table);
      } else {
        const view = await spec.send<RankingView>('GET', `fale/ranking?district=${district}&players=${players}&table=${table}`);
        rows = view.top.map((entry) => entryRow(entry, spec.nick, view.table));
        if (view.mine && view.mine.place > RANKING_SIZE) mine = entryRow(view.mine, spec.nick, view.table);
      }
    } catch (error) {
      if (question === asked) list.replaceChildren(create('p', { className: 'fale-message', role: 'alert' }, error instanceof Error ? error.message : 'Coś poszło nie tak.'));
      return;
    }
    if (question !== asked) return;
    if (rows.length === 0) {
      list.replaceChildren(create('p', { className: 'faint' }, wyprawa && runTable === 'fastest' ? 'Rani Izabeli nikt tu jeszcze nie pokonał. Bądźcie pierwsi!' : 'Jeszcze nikt tu nie zagrał. Bądźcie pierwsi!'));
      return;
    }
    list.replaceChildren(create('ol', { className: 'fale-entries' }, ...rows), ...(mine ? [create('p', { className: 'ui-label' }, 'Twój najlepszy'), create('ol', { className: 'fale-entries' }, mine)] : []));
  };

  const render = (): void => {
    filters.replaceChildren(
      choice([{ id: 'fale', label: 'Fale' }, { id: 'wyprawa', label: 'Wyprawa' }] as const, wyprawa ? 'wyprawa' : 'fale', (id) => ((wyprawa = id === 'wyprawa'), update()), { label: 'Tryb' }),
      ...(!wyprawa && DISTRICTS.length > 1 ? [choice(DISTRICTS.map(({ id, name }) => ({ id, label: name })), district, (id) => ((district = id), update()), { label: 'Dzielnica' })] : []),
      choice(
        (['1', '2', '3', '4'] as const).map((id) => ({ id, label: id === '1' ? '1 gracz' : `${id} graczy` })),
        String(players) as '1' | '2' | '3' | '4',
        (id) => ((players = Number(id)), update()),
        { label: 'Liczba graczy' },
      ),
      wyprawa
        ? choice(RUN_TABLES.map((id) => ({ id, label: RUN_TABLE_NAMES[id] })), runTable, (id) => ((runTable = id), update()), { label: 'Tabela' })
        : choice((['wave', 'points'] as const).map((id) => ({ id, label: TABLE_NAMES[id] })), table, (id) => ((table = id), update()), { label: 'Tabela' }),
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

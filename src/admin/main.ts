import { EXPEDITION_PLACE } from '../sim/expedition/result';
import '@fontsource/jersey-10/latin.css';
import '@fontsource/jersey-10/latin-ext.css';
import './admin.css';
import { ApiError, createApi, type State } from '../account/api';
import { newGame, parseSave, type Mode } from '../core/save';
import { create } from '../ui/dom';
import { LABELS } from '../editor/labels';
import { BOSS_NAMES } from '../fale/ui';
import { chapterLevelIds, type ChapterList } from '../level/types';
import { balanceReport, type BalanceData } from '../sim/balance';
import { CLASS_IDS, CLASS_NAMES } from '../sim/classes';
import type { Presence } from '../sim/friends';
import { lootOf, type LootId } from '../sim/expedition/finds';
import { PAIRS_FROM, tallyReport, type SetReport, type Stopped, type TallyData } from '../sim/expedition/tally';
import { WARDEN_NAMES } from '../sim/expedition/wardens';
import type { DealtBy, RunHitSource } from '../sim/expedition/state';
import type { HitSource } from '../sim/match';
import { STATUS_STALE, type MatchStatus, type SeatStatus, type ServerView } from '../sim/serverStatus';

interface Overview {
  accounts: { id: number; nick: string; admin: number; blocked: number; storyLocked: number; createdAt: number; seenAt: number | null; revision: number; presence: Presence | null }[];
  invites: { code: string; note: string; admin: number; storyLocked: number; createdAt: number; usedAt: number | null; nick: string | null }[];
  logins: { nick: string; at: number }[];
  scenarios: { id: number; name: string; updatedAt: number }[];
}

const TABS = [
  ['serwer', 'Serwer'],
  ['balans', 'Balans Fal'],
  ['wyprawy', 'Balans Wypraw'],
  ['konta', 'Konta'],
  ['zaproszenia', 'Zaproszenia'],
  ['scenariusze', 'Scenariusze'],
  ['logowania', 'Logowania'],
] as const;
type Tab = (typeof TABS)[number][0];

/** The Serwer tab asks again this often while it is open. */
const LIVE_EVERY = 3000;
const MODES: Record<string, string> = { easy: 'Łatwy', classic: 'Klasyczny', real: 'Rzeczywisty' };
const PHASES: Record<MatchStatus['phase'], string> = { countdown: 'Odliczanie', break: 'Przerwa', wave: 'Fala', over: 'Koniec', play: 'Wyprawa' };

const send = createApi('../api/');
const panel = document.getElementById('panel')!;
const message = create('div', { id: 'message' });
message.setAttribute('role', 'status');
const tabList = create('nav', { className: 'tabs' });
tabList.setAttribute('role', 'tablist');
tabList.setAttribute('aria-label', 'Sekcje panelu');
const content = create('section', { className: 'content' });
content.setAttribute('role', 'tabpanel');

let overview: Overview | null = null;
let server: ServerView | null = null;
let serverError: string | null = null;
let balance: BalanceData | null = null;
let balanceError: string | null = null;
let tallies: TallyData | null = null;
let talliesError: string | null = null;
const tallyFilter: { version: string | null; players: string } = { version: null, players: '' };
/** What the Balans tab counts; an empty one is all. The version is null until she picks one: then the newest played. */
const balanceFilter: { version: string | null; players: string; district: string } = { version: null, players: '', district: '' };
let levels: string[] = [];
const chapterOf = new Map<string, string>();
const districtNames = new Map<string, string>([[EXPEDITION_PLACE, 'Wyprawa']]);
let live = true;
/** A state open in the editor: nothing refreshes under it. */
let editing = false;

const tabOf = (hash: string): Tab => TABS.find(([id]) => `#${id}` === hash)?.[0] ?? 'serwer';
let tab: Tab = tabOf(location.hash);

// ── Small pieces ────────────────────────────────────────────────────────────

const when = (at: number | null): string => (at === null ? '–' : new Date(at).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }));
const clock = (at: number): string => new Date(at).toLocaleTimeString('pl-PL');

/** 45 s, 12 min 05 s, 3 h 20 min, 2 d 4 h. */
function span(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const [d, h, m, s] = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`;
  return `${s} s`;
}
const megabytes = (bytes: number): string => `${Math.round(bytes / 1024 / 1024)} MB`;

function say(text: string, error = false): void {
  message.textContent = text;
  message.className = error ? 'error' : '';
}

const failure = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const button = (label: string, onSelect: () => Promise<void> | void, kind: '' | 'danger' | 'ghost' = ''): HTMLButtonElement => {
  const node = create('button', { type: 'button', className: kind }, label);
  node.addEventListener('click', () => {
    void (async () => {
      node.disabled = true;
      try {
        await onSelect();
      } catch (error) {
        say(failure(error), true);
      }
      node.disabled = false;
    })();
  });
  return node;
};

type Cell = string | Node;
const table = (head: string[], rows: Cell[][], empty = 'Nic tu nie ma.'): HTMLElement =>
  rows.length === 0
    ? create('p', { className: 'empty' }, empty)
    : create(
        'div',
        { className: 'scroll' },
        create(
          'table',
          {},
          create('thead', {}, create('tr', {}, ...head.map((text) => create('th', {}, text)))),
          create('tbody', {}, ...rows.map((cells) => create('tr', {}, ...cells.map((cell, index) => {
            const node = create('td', {}, cell);
            // On a phone a row is a card, and each cell says what it is.
            if (head[index]) node.dataset['label'] = head[index];
            return node;
          })))),
        ),
      );
const row = (...nodes: Cell[]): HTMLElement => create('div', { className: 'row' }, ...nodes);
const card = (title: string | null, ...nodes: Cell[]): HTMLElement =>
  create('div', { className: 'card' }, ...(title === null ? [] : [create('h3', {}, title)]), ...nodes);
const pill = (text: string, tone: 'green' | 'pink' | 'yellow' | 'grey' | 'plum' = 'grey'): HTMLElement => create('span', { className: `pill ${tone}` }, text);
const field = (label: string, control: HTMLElement): HTMLElement => create('label', { className: 'field' }, create('span', {}, label), control);
const picker = (options: [string, string][]): HTMLSelectElement => create('select', {}, ...options.map(([value, label]) => create('option', { value }, label)));
const heading = (title: string, ...extra: Cell[]): HTMLElement => create('div', { className: 'heading' }, create('h2', {}, title), ...extra);

const presencePill = (presence: Presence | null): HTMLElement =>
  presence === 'game' ? pill('w grze', 'green') : presence === 'menu' ? pill('w menu', 'yellow') : pill('offline');

const levelName = (id: string | null): string => (id === null ? '?' : chapterOf.has(id) ? `${id} · ${chapterOf.get(id)}` : id);
const districtName = (id: string): string => districtNames.get(id) ?? id;

/** Names of the Dzielnice, from the game's own files, once each. */
const learnDistricts = (ids: string[]): Promise<void> => learnNames('districts', districtNames, ids);

/** What the files of the game call these. */
async function learnNames(folder: 'districts' | 'lands', names: Map<string, string>, ids: string[]): Promise<void> {
  const unknown = [...new Set(ids)].filter((id) => !names.has(id));
  await Promise.all(
    unknown.map(async (id) => {
      names.set(id, id);
      try {
        const { name } = (await (await fetch(`../${folder}/${encodeURIComponent(id)}.json`)).json()) as { name?: string };
        if (name) names.set(id, name);
      } catch {
        // The id will do.
      }
    }),
  );
}

// ── States and scenarios ────────────────────────────────────────────────────

const loadScenario = async (id: number): Promise<State> => (await send<{ state: State }>('GET', `admin/scenarios/${id}`)).state;

/** Checks what the game would otherwise quietly refuse. */
function parseState(text: string): State {
  let state: unknown;
  try {
    state = JSON.parse(text);
  } catch {
    throw new Error('To nie jest poprawny JSON.');
  }
  if (typeof state !== 'object' || state === null || Array.isArray(state)) throw new Error('Stan musi być obiektem.');
  const { save } = state as State;
  if (save !== undefined && save !== null && !parseSave(JSON.stringify(save))) throw new Error('Pole „save” nie jest poprawnym Zapisem gry.');
  return state as State;
}

/** Lets edit a state by hand, in place of the tab. */
function editState(title: string, state: State, actions: (read: () => State) => HTMLButtonElement[]): void {
  editing = true;
  const area = create('textarea', { value: JSON.stringify(state, null, 2), spellcheck: false });
  area.setAttribute('aria-label', 'Stan w JSON');
  content.replaceChildren(
    heading(title),
    card(null, area, row(...actions(() => parseState(area.value)), button('Wróć', () => {
      editing = false;
      return refresh();
    }, 'ghost'))),
  );
}

async function saveScenario(state: State): Promise<void> {
  const name = prompt('Nazwa scenariusza (istniejący o tej nazwie zostanie zastąpiony):')?.trim();
  if (!name) return;
  await send('POST', 'admin/scenarios', { name, state });
  say(`Zapisano scenariusz „${name}”.`);
}

// ── Serwer ──────────────────────────────────────────────────────────────────

const stat = (label: string, value: number | string, note: string, tone = ''): HTMLElement =>
  create('div', { className: `stat ${tone}` }, create('span', { className: 'label' }, label), create('strong', {}, String(value)), create('span', { className: 'note' }, note));

const facts = (items: [string, Cell][]): HTMLElement => create('dl', { className: 'facts' }, ...items.flatMap(([term, value]) => [create('dt', {}, term), create('dd', {}, value)]));

function seatState({ state, connected, left }: SeatStatus, expedition: boolean): HTMLElement {
  if (left !== null) return pill(expedition ? `opuściła po ${left} Krainach` : `opuściła w Fali ${left}`);
  if (!connected) return pill('rozłączona', 'pink');
  if (state === 'downed') return pill('powalona', 'yellow');
  if (state === 'out') return pill('wyłączona', 'pink');
  return pill('w grze', 'green');
}

function matchCard(match: MatchStatus, now: number): HTMLElement {
  const phaseTone = match.phase === 'wave' || match.phase === 'play' ? 'pink' : match.phase === 'break' ? 'green' : 'yellow';
  return create(
    'article',
    { className: 'card match' },
    create(
      'header',
      {},
      create('div', {}, create('h3', {}, districtName(match.district)), create('span', { className: 'muted' }, `Kod `, create('code', {}, match.code), ` · ${match.public ? 'publiczna' : 'prywatna'} · od ${span(now - match.startedAt)}`)),
      create('div', { className: 'badges' }, pill(match.phase === 'wave' ? `Fala ${match.wave}` : match.land && match.phase === 'play' ? `Kraina ${match.wave}: ${match.land}` : PHASES[match.phase], phaseTone), pill(match.land ? `${match.points} wampirów` : `${match.points} pkt`, 'plum'), pill(span(match.time))),
    ),
    table(
      ['Gracz', 'Stan', 'Serca', 'Pędzle', 'Zabójstwa', 'Powalenia', 'Ping'],
      match.players.map((seat): Cell[] => [
        seat.nick,
        seatState(seat, match.land !== undefined),
        create('span', { className: 'hearts' }, '♥'.repeat(Math.floor(seat.hearts)), seat.hearts % 1 > 0 ? '½' : '', create('span', { className: 'lost' }, '♥'.repeat(Math.max(0, seat.maxHearts - Math.ceil(seat.hearts))))),
        String(seat.brushes),
        String(seat.kills),
        String(seat.downs),
        seat.connected && seat.left === null && seat.ping > 0 ? `${seat.ping} ms` : '–',
      ]),
    ),
  );
}

function serverTab(): HTMLElement[] {
  const refreshRow = (): HTMLElement => {
    const toggle = create('input', { type: 'checkbox', checked: live });
    toggle.addEventListener('change', () => {
      live = toggle.checked;
    });
    return create(
      'div',
      { className: 'live' },
      create('span', { className: `dot ${live ? 'on' : ''}` }),
      server ? `Stan z ${clock(server.now)}` : 'Brak danych',
      create('label', {}, toggle, ` na żywo (co ${LIVE_EVERY / 1000} s)`),
      button('Odśwież', () => loadServer().then(render), 'ghost'),
    );
  };
  if (!server) return [heading('Stan serwera', refreshRow()), card(null, create('p', { className: 'empty' }, serverError ?? 'Ładuję…'))];

  const { now, api, match, online } = server;
  const age = match === null ? null : now - match.at;
  const silent = age !== null && age > STATUS_STALE;
  const status = match !== null && !silent ? match.status : null;
  const matches = status?.matches ?? [];
  const lobbies = status?.lobbies ?? [];
  const inMatch = new Map(matches.flatMap((game) => game.players.filter(({ left }) => left === null).map(({ nick }): [string, MatchStatus] => [nick, game])));
  const inLobby = new Map(lobbies.flatMap((lobby) => lobby.members.map(({ nick }): [string, string] => [nick, lobby.code])));
  const story = online.filter(({ presence, nick }) => presence === 'game' && !inMatch.has(nick));
  const playing = matches.reduce((sum, game) => sum + game.players.filter(({ left }) => left === null).length, 0);
  const waiting = lobbies.reduce((sum, lobby) => sum + lobby.members.length, 0);

  const matchHealth =
    match === null
      ? pill('zatrzymany', 'grey')
      : silent
        ? pill(`brak sygnału od ${span(age!)}`, 'pink')
        : pill('działa', 'green');

  return [
    heading('Stan serwera', refreshRow()),
    create(
      'div',
      { className: 'stats' },
      stat('Mecze', matches.length, playing === 1 ? '1 gracz' : `${playing} graczy`, matches.length > 0 ? 'hot' : ''),
      stat('Poczekalnie', lobbies.length, `${waiting} czeka`),
      stat('W fabule', story.length, 'gra w Rozdziały'),
      stat('Online', online.length, `${online.filter(({ presence }) => presence === 'menu').length} w menu`),
    ),
    create(
      'div',
      { className: 'grid two' },
      card('API', facts([['Stan', pill('działa', 'green')], ['Działa od', span(now - api.startedAt)], ['Pamięć', megabytes(api.memory)], ['Node', api.node]])),
      card(
        'Serwer meczów',
        facts([
          ['Stan', matchHealth],
          ['Działa od', match ? span(now - match.status.startedAt) : '–'],
          ['Pamięć', match ? megabytes(match.status.memory) : '–'],
          ['Połączenia', match ? String(match.status.connections) : '–'],
        ]),
      ),
    ),
    heading('Mecze Fal w toku'),
    ...(matches.length > 0 ? matches.map((game) => matchCard(game, now)) : [card(null, create('p', { className: 'empty' }, silent || match === null ? 'Serwer meczów nie odpowiada.' : 'Żaden mecz się nie toczy.'))]),
    heading('Poczekalnie'),
    card(
      null,
      table(
        ['Kod', 'Dzielnica', 'Rodzaj', 'Gracze', 'Start'],
        lobbies.map((lobby): Cell[] => [
          create('code', {}, lobby.code),
          districtName(lobby.district),
          lobby.public ? pill('publiczna', 'yellow') : pill('prywatna'),
          create('span', { className: 'people' }, ...lobby.members.map(({ nick, ready }, index) => pill(`${index === 0 ? '★ ' : ''}${nick}${ready ? ' ✓' : ''}`, ready ? 'green' : 'grey'))),
          lobby.startsIn === null ? '–' : `za ${span(lobby.startsIn)}`,
        ]),
        'Nikt nie czeka w Poczekalni.',
      ),
    ),
    heading('Gracze online'),
    card(
      null,
      table(
        ['Gracz', 'Gdzie', 'Ostatni sygnał'],
        online.map(({ nick, presence, at, levelId, mode }): Cell[] => {
          const game = inMatch.get(nick);
          const lobby = inLobby.get(nick);
          const where = game
            ? create('span', {}, pill('Fale', 'pink'), ` ${districtName(game.district)} · `, create('code', {}, game.code))
            : presence === 'game'
              ? create('span', {}, pill('Fabuła', 'plum'), ` ${levelName(levelId)}${mode ? ` · ${MODES[mode] ?? mode}` : ''}`)
              : create('span', {}, pill('Menu', 'yellow'), lobby ? ` w Poczekalni ` : '', ...(lobby ? [create('code', {}, lobby)] : []));
          return [nick, where, `${span(now - at)} temu`];
        }),
        'Nikt nie jest teraz w grze.',
      ),
    ),
  ];
}

// ── Konta ───────────────────────────────────────────────────────────────────

let filter = '';

function accountsTab({ accounts, scenarios }: Overview): HTMLElement[] {
  const search = create('input', { type: 'search', placeholder: 'Szukaj nicku', value: filter });
  search.setAttribute('aria-label', 'Szukaj nicku');
  const body = create('div');
  const fill = (): void => {
    const shown = accounts.filter(({ nick }) => nick.toLowerCase().includes(filter.toLowerCase()));
    body.replaceChildren(table(['Nick', 'Status', 'Założone', 'Ostatnio', ''], shown.map(accountRow), 'Brak kont o takim nicku.'));
  };
  search.addEventListener('input', () => {
    filter = search.value;
    fill();
  });
  const accountRow = ({ id, nick, admin, blocked, storyLocked, seenAt, createdAt, presence }: Overview['accounts'][number]): Cell[] => {
    const scenario = picker([['', 'Wczytaj scenariusz…'], ...scenarios.map((item): [string, string] => [String(item.id), item.name])]);
    scenario.setAttribute('aria-label', `Scenariusz dla ${nick}`);
    scenario.addEventListener('change', () => {
      const name = scenario.selectedOptions[0]!.text;
      const chosen = Number(scenario.value);
      scenario.value = '';
      if (!confirm(`Zastąpić stan konta „${nick}” scenariuszem „${name}”?`)) return;
      void (async () => {
        try {
          await send('PUT', `admin/accounts/${id}/state`, { state: await loadScenario(chosen) });
          say(`Wczytano „${name}” na konto „${nick}”. Otwarta gra pobierze go w menu albo po odświeżeniu.`);
        } catch (error) {
          say(failure(error), true);
        }
      })();
    });
    // What is done rarely waits in one list, so that the row fits.
    const rare: Record<string, () => Promise<void>> = {
      password: async () => {
        if (!confirm(`Ustawić nowe hasło dla „${nick}”? Obecne przestanie działać.`)) return;
        const { password } = await send<{ password: string }>('POST', `admin/accounts/${id}/password`, {});
        say(`Nowe hasło „${nick}”: ${password}`);
      },
      story: async () => {
        await send('POST', `admin/accounts/${id}/story`, { locked: !storyLocked });
        await refresh();
        say(storyLocked ? `„${nick}” ma znowu fabułę.` : `„${nick}” ma teraz tylko Multiplayer. Zapis fabuły zostaje na koncie.`);
      },
      blocked: async () => {
        if (!blocked && !confirm(`Zablokować konto „${nick}”?`)) return;
        await send('POST', `admin/accounts/${id}/blocked`, { blocked: !blocked });
        await refresh();
      },
    };
    const more = picker([['', 'Więcej…'], ['password', 'Nowe hasło'], ['story', storyLocked ? 'Odblokuj fabułę' : 'Zablokuj fabułę'], ['blocked', blocked ? 'Odblokuj konto' : 'Zablokuj konto']]);
    more.setAttribute('aria-label', `Więcej dla ${nick}`);
    more.addEventListener('change', () => {
      const act = rare[more.value];
      more.value = '';
      void act?.().catch((error: unknown) => say(failure(error), true));
    });
    return [
      create('span', { className: 'nick' }, create('strong', {}, nick), ...(admin ? [pill('admin', 'plum')] : []), ...(blocked ? [pill('zablokowane', 'pink')] : []), ...(storyLocked ? [pill('tylko multi', 'yellow')] : [])),
      presencePill(presence),
      when(createdAt),
      when(seenAt),
      create(
        'div',
        { className: 'actions' },
        button('Stan', async () => {
          const { state } = await send<{ state: State }>('GET', `admin/accounts/${id}/state`);
          editState(`Stan konta „${nick}”`, state, (read) => [
            button('Zapisz na koncie', async () => {
              const next = read();
              if (!confirm(`Zastąpić stan konta „${nick}”?`)) return;
              await send('PUT', `admin/accounts/${id}/state`, { state: next });
              say('Zapisano.');
              editing = false;
              await refresh();
            }),
            button('Zapisz jako scenariusz', () => saveScenario(read()), 'ghost'),
          ]);
        }, 'ghost'),
        scenario,
        more,
      ),
    ];
  };
  fill();
  const online = accounts.filter(({ presence }) => presence !== null).length;
  return [heading('Konta', create('span', { className: 'muted' }, `${accounts.length} kont · ${online} online`), search), card(null, body)];
}

// ── Zaproszenia ─────────────────────────────────────────────────────────────

function invitesTab({ invites }: Overview): HTMLElement[] {
  const note = create('input', { placeholder: 'Dla kogo', maxLength: 100 });
  const admin = create('input', { type: 'checkbox' });
  const multiOnly = create('input', { type: 'checkbox' });
  const rows = invites.map(({ code, note: text, admin: forAdmin, storyLocked, usedAt, nick, createdAt }): Cell[] => [
    create('code', {}, code),
    create('span', { className: 'nick' }, text || '–', ...(forAdmin ? [pill('admin', 'plum')] : []), ...(storyLocked ? [pill('tylko multi', 'yellow')] : [])),
    when(createdAt),
    usedAt === null ? pill('czeka', 'yellow') : create('span', {}, pill('użyty', 'green'), ` ${nick ?? 'usunięte konto'}, ${when(usedAt)}`),
    usedAt !== null ? '' : button('Cofnij', async () => {
      await send('DELETE', `admin/invites/${encodeURIComponent(code)}`);
      await refresh();
    }, 'danger'),
  ]);
  const open = invites.filter(({ usedAt }) => usedAt === null).length;
  return [
    heading('Zaproszenia', create('span', { className: 'muted' }, `${open} czeka na użycie`)),
    card(
      'Nowe zaproszenie',
      row(note, create('label', { className: 'check' }, admin, ' konto admina'), create('label', { className: 'check' }, multiOnly, ' tylko multiplayer'), button('Utwórz kod', async () => {
        const { code } = await send<{ code: string }>('POST', 'admin/invites', { note: note.value, admin: admin.checked, storyLocked: multiOnly.checked });
        say(`Kod: ${code}`);
        await refresh();
      })),
    ),
    card(null, table(['Kod', 'Dla kogo', 'Utworzony', 'Użyty', ''], rows, 'Nie ma jeszcze zaproszeń.')),
  ];
}

// ── Scenariusze ─────────────────────────────────────────────────────────────

function scenariosTab({ scenarios }: Overview): HTMLElement[] {
  const level = picker(levels.map((id) => [id, levelName(id)]));
  const mode = picker([['easy', 'Łatwy'], ['classic', 'Klasyczny'], ['real', 'Rzeczywisty']]);
  const lives = create('input', { type: 'number', min: '1', value: '3' });
  const brushes = create('input', { type: 'number', min: '0', value: '0' });
  return [
    heading('Scenariusze', create('span', { className: 'muted' }, 'Gotowe stany do wczytania na konto')),
    card(
      'Nowy scenariusz',
      row(field('Poziom', level), field('Tryb', mode), field('Życia', lives), field('Pędzle', brushes), button('Nowy', () => {
        const save = newGame(mode.value as Mode, level.value);
        save.lives = Math.max(1, Math.floor(Number(lives.value)) || 1);
        save.brushes = Math.max(0, Math.floor(Number(brushes.value)) || 0);
        save.completed = levels.slice(0, levels.indexOf(level.value));
        editState('Nowy scenariusz', { save }, (read) => [button('Zapisz', () => saveScenario(read()))]);
      })),
    ),
    card(
      null,
      table(['Nazwa', 'Zmieniony', ''], scenarios.map(({ id, name, updatedAt }): Cell[] => [
        create('strong', {}, name),
        when(updatedAt),
        create(
          'div',
          { className: 'actions' },
          button('Edytuj', async () => {
            editState(`Scenariusz „${name}”`, await loadScenario(id), (read) => [
              button('Zapisz', async () => {
                await send('POST', 'admin/scenarios', { name, state: read() });
                say('Zapisano.');
              }),
              button('Zapisz jako…', () => saveScenario(read()), 'ghost'),
            ]);
          }, 'ghost'),
          button('Usuń', async () => {
            if (!confirm(`Usunąć scenariusz „${name}”?`)) return;
            await send('DELETE', `admin/scenarios/${id}`);
            await refresh();
          }, 'danger'),
        ),
      ]), 'Nie ma jeszcze scenariuszy. Utwórz pierwszy powyżej.'),
    ),
  ];
}

// ── Balans ──────────────────────────────────────────────────────────────────

const SOURCE_NAMES: Record<HitSource, string> = {
  vampling: LABELS.vampling,
  batling: LABELS.batling,
  vampire: LABELS.vampire,
  guardVampire: LABELS.guardVampire,
  clerkVampire: LABELS.clerkVampire,
  waterVampire: LABELS.waterVampire,
  hedgeVampire: LABELS.hedgeVampire,
  lightVampire: LABELS.lightVampire,
  specialVampire: LABELS.specialVampire,
  mother: LABELS.vampireMother,
  ...BOSS_NAMES,
  trytytkaMasked: `${BOSS_NAMES.trytytkaMasked} (przed Falą 20)`,
  trytytka: `${BOSS_NAMES.trytytka} (od Fali 20)`,
  folder: 'Teczka Urzędnika',
  turpentine: LABELS.turpentine,
};

/** Small ones more exactly: 0,25 and 2,1. */
function decimal(value: number): string {
  const digits = value > 0 && value < 1 ? 2 : 1;
  return value.toLocaleString('pl-PL', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
const day = (at: number): string => new Date(at).toLocaleDateString('pl-PL');

function download(name: string, text: string): void {
  const link = create('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** The Mecze of Fale without a word of who played them (docs/Fale-multiplayer.md §18). */
function balanceTab(): HTMLElement[] {
  if (balanceError) return [heading('Balans Fal'), card(null, create('p', { className: 'empty' }, balanceError))];
  if (!balance) return [heading('Balans Fal'), card(null, create('p', { className: 'empty' }, 'Wczytuję…'))];
  const data = balance;
  const title = heading(
    'Balans Fal',
    create('span', { className: 'muted' }, 'Bez nicków i kont'),
    button('Pobierz JSON', () => download(`balans-fal-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1)), 'ghost'),
  );
  if (data.matches.length === 0) return [title, card(null, create('p', { className: 'empty' }, 'Nie ma jeszcze danych. Pojawią się po pierwszym Meczu, w którym zaczęła się Fala.'))];

  const played = data.versions.map((version) => ({ ...version, count: data.matches.filter((match) => match.version === version.id).length })).filter(({ count }) => count > 0);
  const version = balanceFilter.version ?? played[0]?.id ?? '';
  const filterPicker = (key: 'version' | 'players' | 'district', options: [string, string][], value: string): HTMLSelectElement => {
    const node = picker(options);
    node.value = value;
    node.addEventListener('change', () => {
      balanceFilter[key] = node.value;
      render();
    });
    return node;
  };
  const filters = card(
    null,
    row(
      field('Wersja liczb w grze', filterPicker('version', [...played.map(({ id, since, count }): [string, string] => [id, `od ${day(since)} · ${id} (mecze: ${count})`]), ['', 'wszystkie wersje']], version)),
      field('Gracze', filterPicker('players', [['', 'dowolnie'], ['1', 'solo'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6']], balanceFilter.players)),
      field('Dzielnica', filterPicker('district', [['', 'wszystkie'], ...[...new Set(data.matches.map(({ district }) => district))].map((id): [string, string] => [id, districtName(id)])], balanceFilter.district)),
    ),
  );

  const matches = data.matches.filter(
    (match) => (version === '' || match.version === version) && (balanceFilter.players === '' || match.players.length === Number(balanceFilter.players)) && (balanceFilter.district === '' || match.district === balanceFilter.district),
  );
  const report = balanceReport(matches);
  const classes = CLASS_IDS.filter((id) => report.classes.some(({ classId }) => classId === id));
  return [
    title,
    filters,
    heading('Klasy', create('span', { className: 'muted' }, `Mecze: ${report.matches}${stoppedNote(report.stopped)} · trafienia, powalenia i dalsze: średnio na jedną Falę gracza`)),
    card(null, table(
      ['Klasa', 'Gry', 'Średnia Fala', 'Trafienia', 'Powalenia', 'Zabójstwa', 'Wskrzeszenia', 'Oddechy', 'Celność oddechu', 'Pędzle'],
      report.classes.map((one) => [
        create('strong', {}, CLASS_NAMES[one.classId]), one.left === 0 ? String(one.players) : `${one.players} (wyszło: ${one.left})`, one.wave === null ? '–' : decimal(one.wave), decimal(one.hits), decimal(one.downs), decimal(one.kills),
        decimal(one.revives), decimal(one.breaths), one.accuracy === null ? '–' : `${Math.round(100 * one.accuracy)}%`, decimal(one.earned),
      ]),
      'Brak Meczów z takimi filtrami.',
    )),
    heading('Kto trafia graczy', create('span', { className: 'muted' }, 'Kolumny Klas: trafienia na jedną Falę gracza')),
    card(null, table(
      ['Przeciwnik', 'Trafienia', 'Powalenia', ...classes.map((id) => CLASS_NAMES[id])],
      report.sources.map(({ by, hits, downs, classes: rates }) => [create('strong', {}, SOURCE_NAMES[by] ?? by), String(hits), String(downs), ...classes.map((id) => decimal(rates[id] ?? 0))]),
      'Nikt jeszcze nikogo nie trafił.',
    )),
    heading('Bossowie', create('span', { className: 'muted' }, 'Zapisywani od 31.12.2026')),
    card(null, table(
      ['Kto', 'Walki', 'Pokonany', 'Walka trwa (s)', 'Powalenia na walkę'],
      report.bosses.map(({ boss, fights, won, seconds, downs }) => [create('strong', {}, SOURCE_NAMES[boss]), String(fights), won === 0 ? '–' : `${won} (${Math.round((100 * won) / fights)}%)`, seconds === null ? '–' : decimal(seconds), decimal(downs)]),
      'Nie ma jeszcze zapisanych walk.',
    )),
    heading('Fale', create('span', { className: 'muted' }, 'Gdzie kończą się Mecze')),
    card(null, table(
      ['Fala', 'Doszło Meczów', 'Tu się skończyło', 'Trafienia na gracza', 'Powalenia na gracza'],
      report.waves.map(({ wave, reached, ended, hits, downs }) => [create('strong', {}, String(wave)), String(reached), ended === 0 ? '–' : `${ended} (${Math.round((100 * ended) / reached)}%)`, decimal(hits), decimal(downs)]),
      'Brak Meczów z takimi filtrami.',
    )),
  ];
}

/** Mecze that did not come to their end count in no table. */
const stoppedNote = ({ error, restart }: Record<Stopped, number>): string => (error + restart === 0 ? '' : ` · przerwane, poza tabelami: ${error + restart} (błąd gry: ${error}, restart serwera: ${restart})`);

const RUN_SOURCE_NAMES: Partial<Record<RunHitSource, string>> = { ...SOURCE_NAMES, ...WARDEN_NAMES, folder: 'Teczka Urzędnika', fall: 'Dziura', stain: 'Wybuchowy: plama' };

const DEALT_NAMES: Partial<Record<DealtBy, string>> = { stomp: 'Kołki w butach', ghost: 'Duch Dadi', reek: 'Zaczadzenie', bleed: 'Krwawienie', burn: 'Podpalenie' };
/** Fewer fights compared than this say nothing yet. */
const ENOUGH = 10;
const PAIRS_SHOWN = 30;

/** Things held in fights, each next to those without it. */
function setTable(sets: readonly SetReport[]): HTMLElement {
  const both = (one: SetReport, text: (rates: NonNullable<SetReport['with']>) => string): string => (one.with && one.without ? `${text(one.with)} / ${text(one.without)}` : '–');
  return table(
    ['Przedmiot', 'Walki', 'Porównane', 'Pokonany Strażnik: z / bez', 'Trafienia: z / bez', 'Powalenia: z / bez', 'Obrażenia: z / bez'],
    sets.map((one) => [
      create('strong', {}, one.things.map((id) => lootOf(id).name).join(' + ')),
      String(one.fights),
      one.compared < ENOUGH ? `${one.compared} (za mało)` : String(one.compared),
      both(one, ({ won }) => `${Math.round(100 * won)}%`),
      both(one, ({ hits }) => decimal(hits)),
      both(one, ({ downs }) => decimal(downs)),
      both(one, ({ dealt }) => String(Math.round(dealt))),
    ]),
    'Nie ma jeszcze zapisanych zestawów.',
  );
}

/** The same for Wyprawy (docs/Wyprawa-multiplayer.md). */
function talliesTab(): HTMLElement[] {
  if (talliesError) return [heading('Balans Wypraw'), card(null, create('p', { className: 'empty' }, talliesError))];
  if (!tallies) return [heading('Balans Wypraw'), card(null, create('p', { className: 'empty' }, 'Wczytuję…'))];
  const data = tallies;
  const title = heading(
    'Balans Wypraw',
    create('span', { className: 'muted' }, 'Bez nicków i kont'),
    button('Pobierz JSON', () => download(`balans-wypraw-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1)), 'ghost'),
  );
  if (data.runs.length === 0) return [title, card(null, create('p', { className: 'empty' }, 'Nie ma jeszcze danych. Pojawią się po pierwszej Wyprawie.'))];

  const played = data.versions.map((version) => ({ ...version, count: data.runs.filter((run) => run.version === version.id).length })).filter(({ count }) => count > 0);
  const version = tallyFilter.version ?? played[0]?.id ?? '';
  const filterPicker = (key: 'version' | 'players', options: [string, string][], value: string): HTMLSelectElement => {
    const node = picker(options);
    node.value = value;
    node.addEventListener('change', () => {
      tallyFilter[key] = node.value;
      render();
    });
    return node;
  };
  const report = tallyReport(data.runs.filter((run) => (version === '' || run.version === version) && (tallyFilter.players === '' || run.players.length === Number(tallyFilter.players))));
  const part = (count: number, of: number): string => (count === 0 || of === 0 ? '–' : `${count} (${Math.round((100 * count) / of)}%)`);
  return [
    title,
    card(null, row(
      field('Wersja liczb w grze', filterPicker('version', [...played.map(({ id, since, count }): [string, string] => [id, `od ${day(since)} · ${id} (Wyprawy: ${count})`]), ['', 'wszystkie wersje']], version)),
      field('Gracze', filterPicker('players', [['', 'dowolnie'], ['1', 'solo'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6']], tallyFilter.players)),
    )),
    heading('Razem', create('span', { className: 'muted' }, `Wyprawy: ${report.runs}${stoppedNote(report.stopped)}`)),
    card(null, table(
      ['Wyprawy', 'Pokonana Izabela', 'Średnio minut', 'Średnio Krain', 'Średnio pokonanych wampirów'],
      [[create('strong', {}, String(report.runs)), part(report.wins, report.runs), decimal(report.minutes), decimal(report.completed), decimal(report.beaten)]],
      'Brak Wypraw z takimi filtrami.',
    )),
    heading('Krainy', create('span', { className: 'muted' }, 'Gdzie giną gracze i gdzie kończą się Wyprawy')),
    card(null, table(
      ['Kraina', 'Wejścia', 'Powalenia', 'Tu się skończyło'],
      report.lands.map(({ land, entered, ended, downs }) => [create('strong', {}, landNames.get(land) ?? land), String(entered), String(downs), part(ended, entered)]),
      'Brak Wypraw z takimi filtrami.',
    )),
    heading('Od czego giną'),
    card(null, table(
      ['Przeciwnik', 'Trafienia', 'Powalenia'],
      report.sources.map(({ by, hits, downs }) => [create('strong', {}, RUN_SOURCE_NAMES[by] ?? by), String(hits), String(downs)]),
      'Nikt jeszcze nikogo nie trafił.',
    )),
    heading('Walki ze Strażnikami', create('span', { className: 'muted' }, 'Kiedy budzą Posąg, z czym idą i jak to się kończy; zapisywane od 25.12.2026')),
    card(null, table(
      ['Kto', 'Walki', 'Pokonany', 'Posąg po (min w Krainie)', 'Przedmioty na gracza', 'Walka trwa (s)', 'Powalenia na walkę', 'Tu się skończyło', 'Życie Strażnika po przegranej'],
      report.fights.map((one) => [
        create('strong', {}, one.wardens.split('+').map((id) => WARDEN_NAMES[id as keyof typeof WARDEN_NAMES] ?? id).join(' + ')),
        String(one.fights),
        part(one.won, one.fights),
        decimal(one.after),
        decimal(one.held),
        one.won === 0 ? '–' : decimal(one.seconds),
        decimal(one.downs),
        part(one.ended, one.fights),
        one.lifeLeft === null ? '–' : `${Math.round(100 * one.lifeLeft)}%`,
      ]),
      'Nie ma jeszcze zapisanych walk.',
    )),
    heading('Przedmioty w walce ze Strażnikiem', create('span', { className: 'muted' }, `Gracz, który to miał, obok gracza bez tego: po tylu samo Krainach i w tak samo licznej drużynie. Poniżej ${ENOUGH} porównań to przypadek. Od 31.12.2026`)),
    card(null, setTable(report.things)),
    heading('Pary przedmiotów', create('span', { className: 'muted' }, `Oba naraz, najmniej ${PAIRS_FROM} walki; „bez” to gracze, którym brakowało choć jednego. ${PAIRS_SHOWN} najczęstszych, reszta w JSON`)),
    card(null, setTable(report.pairs.slice(0, PAIRS_SHOWN))),
    heading('Skąd obrażenia', create('span', { className: 'muted' }, 'Życie zabrane wampirom, od 31.12.2026')),
    card(null, table(
      ['Czym', 'Część wszystkich', 'Gracze', 'Na gracza, który tego używał'],
      report.dealt.map(({ by, part: share, players, perPlayer }) => [create('strong', {}, DEALT_NAMES[by] ?? lootOf(by as LootId).name), `${Math.round(100 * share)}%`, String(players), String(Math.round(perPlayer))]),
      'Nie ma jeszcze zapisanych obrażeń.',
    )),
    heading('Co biorą', create('span', { className: 'muted' }, 'Znaleziska i Broń podniesione z ziemi albo kupione')),
    card(null, table(
      ['Przedmiot', 'Razem', 'Na Wyprawę'],
      report.loot.map(({ loot, taken, perRun }) => [create('strong', {}, lootOf(loot).name), String(taken), decimal(perRun)]),
      'Nikt jeszcze nic nie podniósł.',
    )),
    heading('Klasy', create('span', { className: 'muted' }, 'Średnio na gracza w Wyprawie')),
    card(null, table(
      ['Klasa', 'Gry', 'Krainy', 'Zabójstwa', 'Powalenia', 'Wskrzeszenia'],
      report.classes.map((one) => [create('strong', {}, CLASS_NAMES[one.classId]), String(one.players), decimal(one.completed), decimal(one.kills), decimal(one.downs), decimal(one.revives)]),
      'Brak Wypraw z takimi filtrami.',
    )),
  ];
}

const landNames = new Map<string, string>();

async function loadTallies(): Promise<void> {
  try {
    tallies = await send<TallyData>('GET', 'admin/wyprawy');
    talliesError = null;
    await learnNames('lands', landNames, tallies.runs.flatMap(({ path }) => path.map(({ land }) => land)));
  } catch (error) {
    talliesError = `Nie udało się pobrać danych: ${failure(error)}`;
  }
}

async function loadBalance(): Promise<void> {
  try {
    balance = await send<BalanceData>('GET', 'admin/balance');
    balanceError = null;
    await learnDistricts(balance.matches.map(({ district }) => district));
  } catch (error) {
    balanceError = `Nie udało się pobrać danych: ${failure(error)}`;
  }
}

// ── Logowania ───────────────────────────────────────────────────────────────

const loginsTab = ({ logins }: Overview): HTMLElement[] => [
  heading('Ostatnie logowania', create('span', { className: 'muted' }, '50 ostatnich')),
  card(null, table(['Nick', 'Kiedy'], logins.map(({ nick, at }) => [create('strong', {}, nick), when(at)]), 'Nikt się jeszcze nie logował.')),
];

// ── The page ────────────────────────────────────────────────────────────────

function counts(): Partial<Record<Tab, number>> {
  const matches = server?.match && server.now - server.match.at <= STATUS_STALE ? server.match.status.matches.length : 0;
  return {
    serwer: matches,
    konta: overview?.accounts.length ?? 0,
    zaproszenia: overview?.invites.filter(({ usedAt }) => usedAt === null).length ?? 0,
    scenariusze: overview?.scenarios.length ?? 0,
  };
}

function renderTabs(): void {
  const badges = counts();
  tabList.replaceChildren(
    ...TABS.map(([id, label]) => {
      const node = create('button', { type: 'button', id: `tab-${id}`, className: 'tab', tabIndex: id === tab ? 0 : -1 }, label);
      node.setAttribute('role', 'tab');
      node.setAttribute('aria-selected', String(id === tab));
      node.setAttribute('aria-controls', 'tab-content');
      const badge = badges[id];
      if (badge) node.append(create('span', { className: `badge ${id === 'serwer' ? 'live' : ''}` }, String(badge)));
      node.addEventListener('click', () => choose(id));
      node.addEventListener('keydown', (event) => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (step === 0) return;
        const index = (TABS.findIndex(([each]) => each === tab) + step + TABS.length) % TABS.length;
        choose(TABS[index]![0]);
        document.getElementById(`tab-${tab}`)?.focus();
      });
      return node;
    }),
  );
}

function render(): void {
  if (!overview) return;
  renderTabs();
  if (editing) return;
  content.setAttribute('aria-labelledby', `tab-${tab}`);
  document.body.dataset['tab'] = tab;
  const views: Record<Tab, () => HTMLElement[]> = {
    serwer: serverTab,
    balans: balanceTab,
    wyprawy: talliesTab,
    konta: () => accountsTab(overview!),
    zaproszenia: () => invitesTab(overview!),
    scenariusze: () => scenariosTab(overview!),
    logowania: () => loginsTab(overview!),
  };
  content.replaceChildren(...views[tab]());
}

function choose(next: Tab): void {
  editing = false;
  tab = next;
  history.replaceState(null, '', `#${tab}`);
  render();
  if (tab === 'serwer') void loadServer().then(render);
  if (tab === 'balans') void loadBalance().then(render);
  if (tab === 'wyprawy') void loadTallies().then(render);
}

async function loadServer(): Promise<void> {
  try {
    server = await send<ServerView>('GET', 'admin/server');
    serverError = null;
    const status = server.match?.status;
    await learnDistricts([...(status?.matches ?? []), ...(status?.lobbies ?? [])].map(({ district }) => district));
  } catch (error) {
    serverError = `Nie udało się pobrać stanu serwera: ${failure(error)}`;
  }
}

async function refresh(): Promise<void> {
  const [next] = await Promise.all([send<Overview>('GET', 'admin/overview'), loadServer(), ...(tab === 'balans' ? [loadBalance()] : []), ...(tab === 'wyprawy' ? [loadTallies()] : [])]);
  overview = next;
  if (levels.length === 0) {
    const { chapters } = (await (await fetch('../levels/chapters.json')).json()) as ChapterList;
    for (const chapter of chapters) for (const id of chapterLevelIds(chapter)) chapterOf.set(id, chapter.name);
    levels = chapters.flatMap(chapterLevelIds);
  }
  render();
}

function frame(): void {
  content.id = 'tab-content';
  const links = create('nav', { className: 'links' }, create('a', { href: '../' }, 'Gra'), create('a', { href: '../editor/' }, 'Edytor'));
  panel.replaceChildren(
    create(
      'header',
      { className: 'top' },
      create('div', { className: 'bar' }, create('h1', {}, create('span', { className: 'mark' }, 'R'), 'Panel Rangaloka'), links),
      tabList,
    ),
    create('main', {}, message, content),
  );
}

frame();
window.addEventListener('hashchange', () => {
  if (tabOf(location.hash) !== tab) choose(tabOf(location.hash));
});
setInterval(() => {
  if (!live || editing || tab !== 'serwer' || document.visibilityState !== 'visible' || !overview) return;
  void loadServer().then(render);
}, LIVE_EVERY);

refresh().catch((error: unknown) => {
  const refused = error instanceof ApiError && (error.code === 'signed-out' || error.code === 'not-admin');
  say(refused ? 'Panel jest tylko dla admina.' : String(error), true);
  if (refused) content.replaceChildren(row(create('a', { href: '../' }, 'Zaloguj się w grze')));
});

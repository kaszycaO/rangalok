import './admin.css';
import { ApiError, createApi, type State } from '../account/api';
import { newGame, parseSave, type Mode } from '../core/save';
import { create } from '../ui/dom';
import type { ChapterList } from '../level/types';

interface Overview {
  accounts: { id: number; nick: string; admin: number; blocked: number; createdAt: number; seenAt: number | null; revision: number }[];
  invites: { code: string; note: string; admin: number; createdAt: number; usedAt: number | null; nick: string | null }[];
  logins: { nick: string; at: number }[];
  scenarios: { id: number; name: string; updatedAt: number }[];
}

const send = createApi('../api/');
const panel = document.getElementById('panel')!;
const message = create('div', { id: 'message' });
message.setAttribute('role', 'status');
const content = create('div');
panel.append(message, content);

const when = (at: number | null): string => (at === null ? '–' : new Date(at).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }));

function say(text: string, error = false): void {
  message.textContent = text;
  message.className = error ? 'error' : '';
}

const button = (label: string, onSelect: () => Promise<void> | void, danger = false): HTMLButtonElement => {
  const node = create('button', { type: 'button', className: danger ? 'danger' : '' }, label);
  node.addEventListener('click', () => {
    void (async () => {
      node.disabled = true;
      try {
        await onSelect();
      } catch (error) {
        say(error instanceof Error ? error.message : String(error), true);
      }
      node.disabled = false;
    })();
  });
  return node;
};

type Cell = string | Node;
const table = (head: string[], rows: Cell[][]): HTMLElement =>
  create(
    'div',
    { className: 'scroll' },
    create(
      'table',
      {},
      create('thead', {}, create('tr', {}, ...head.map((text) => create('th', {}, text)))),
      create('tbody', {}, ...rows.map((cells) => create('tr', {}, ...cells.map((cell) => create('td', {}, cell))))),
    ),
  );
const section = (title: string, ...nodes: Node[]): HTMLElement => create('section', {}, create('h2', {}, title), ...nodes);
const row = (...nodes: Cell[]): HTMLElement => create('div', { className: 'row' }, ...nodes);
const picker = (options: [string, string][]): HTMLSelectElement => create('select', {}, ...options.map(([value, label]) => create('option', { value }, label)));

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

/** Lets edit a state by hand. */
function editState(title: string, state: State, actions: (read: () => State) => HTMLButtonElement[]): void {
  const area = create('textarea', { value: JSON.stringify(state, null, 2), spellcheck: false });
  content.replaceChildren(section(title, area, row(...actions(() => parseState(area.value)), button('Wróć', refresh))));
}

function accountsSection({ accounts, scenarios }: Overview): HTMLElement {
  const rows = accounts.map(({ id, nick, admin, blocked, seenAt, createdAt }): Cell[] => {
    const scenario = picker([['', 'Wczytaj scenariusz…'], ...scenarios.map((item): [string, string] => [String(item.id), item.name])]);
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
          say(error instanceof Error ? error.message : String(error), true);
        }
      })();
    });
    return [
      `${nick}${admin ? ' (admin)' : ''}${blocked ? ' – zablokowane' : ''}`,
      when(createdAt),
      when(seenAt),
      row(
        button('Stan', async () => {
          const { state } = await send<{ state: State }>('GET', `admin/accounts/${id}/state`);
          editState(`Stan konta „${nick}”`, state, (read) => [
            button('Zapisz na koncie', async () => {
              const next = read();
              if (!confirm(`Zastąpić stan konta „${nick}”?`)) return;
              await send('PUT', `admin/accounts/${id}/state`, { state: next });
              say('Zapisano.');
              await refresh();
            }),
            button('Zapisz jako scenariusz', () => saveScenario(read())),
          ]);
        }),
        scenario,
        button('Nowe hasło', async () => {
          if (!confirm(`Ustawić nowe hasło dla „${nick}”? Obecne przestanie działać.`)) return;
          const { password } = await send<{ password: string }>('POST', `admin/accounts/${id}/password`, {});
          say(`Nowe hasło „${nick}”: ${password}`);
        }),
        button(blocked ? 'Odblokuj' : 'Zablokuj', async () => {
          await send('POST', `admin/accounts/${id}/blocked`, { blocked: !blocked });
          await refresh();
        }, !blocked),
      ),
    ];
  });
  return section('Konta', table(['Nick', 'Założone', 'Ostatnio', ''], rows));
}

function invitesSection({ invites }: Overview): HTMLElement {
  const note = create('input', { placeholder: 'Dla kogo', maxLength: 100 });
  const admin = create('input', { type: 'checkbox' });
  const rows = invites.map(({ code, note: text, admin: forAdmin, usedAt, nick, createdAt }): Cell[] => [
    create('code', {}, code),
    `${text}${forAdmin ? ' (admin)' : ''}`,
    when(createdAt),
    usedAt === null ? 'czeka' : `${nick ?? 'usunięte konto'}, ${when(usedAt)}`,
    usedAt !== null ? '' : button('Cofnij', async () => {
      await send('DELETE', `admin/invites/${encodeURIComponent(code)}`);
      await refresh();
    }, true),
  ]);
  return section(
    'Zaproszenia',
    row(note, create('label', {}, admin, ' admin'), button('Utwórz kod', async () => {
      const { code } = await send<{ code: string }>('POST', 'admin/invites', { note: note.value, admin: admin.checked });
      say(`Kod: ${code}`);
      await refresh();
    })),
    table(['Kod', 'Dla kogo', 'Utworzony', 'Użyty', ''], rows),
  );
}

async function saveScenario(state: State): Promise<void> {
  const name = prompt('Nazwa scenariusza (istniejący o tej nazwie zostanie zastąpiony):')?.trim();
  if (!name) return;
  await send('POST', 'admin/scenarios', { name, state });
  say(`Zapisano scenariusz „${name}”.`);
}

function scenariosSection({ scenarios }: Overview, levels: string[]): HTMLElement {
  const level = picker(levels.map((id) => [id, id]));
  const mode = picker([['easy', 'Łatwy'], ['classic', 'Klasyczny'], ['real', 'Rzeczywisty']]);
  const lives = create('input', { type: 'number', min: '1', value: '3' });
  const brushes = create('input', { type: 'number', min: '0', value: '0' });
  return section(
    'Scenariusze',
    row('Poziom', level, 'Tryb', mode, 'Życia', lives, 'Pędzle', brushes, button('Nowy', () => {
      const save = newGame(mode.value as Mode, level.value);
      save.lives = Math.max(1, Math.floor(Number(lives.value)) || 1);
      save.brushes = Math.max(0, Math.floor(Number(brushes.value)) || 0);
      save.completed = levels.slice(0, levels.indexOf(level.value));
      editState('Nowy scenariusz', { save }, (read) => [button('Zapisz', () => saveScenario(read()))]);
    })),
    table(['Nazwa', 'Zmieniony', ''], scenarios.map(({ id, name, updatedAt }): Cell[] => [
      name,
      when(updatedAt),
      row(
        button('Edytuj', async () => {
          editState(`Scenariusz „${name}”`, await loadScenario(id), (read) => [
            button('Zapisz', async () => {
              await send('POST', 'admin/scenarios', { name, state: read() });
              say('Zapisano.');
            }),
            button('Zapisz jako…', () => saveScenario(read())),
          ]);
        }),
        button('Usuń', async () => {
          if (!confirm(`Usunąć scenariusz „${name}”?`)) return;
          await send('DELETE', `admin/scenarios/${id}`);
          await refresh();
        }, true),
      ),
    ])),
  );
}

async function refresh(): Promise<void> {
  const overview = await send<Overview>('GET', 'admin/overview');
  const { chapters } = (await (await fetch('../levels/chapters.json')).json()) as ChapterList;
  const levels = chapters.flatMap(({ prologue, levels: ids }) => [...(prologue === undefined ? [] : [prologue]), ...ids]);
  content.replaceChildren(
    create('h1', {}, 'Panel Rangaloka'),
    row(create('a', { href: '../' }, 'Gra'), create('a', { href: '../editor/' }, 'Edytor')),
    accountsSection(overview),
    invitesSection(overview),
    scenariosSection(overview, levels),
    section('Ostatnie logowania', table(['Nick', 'Kiedy'], overview.logins.map(({ nick, at }) => [nick, when(at)]))),
  );
}

refresh().catch((error: unknown) => {
  const refused = error instanceof ApiError && (error.code === 'signed-out' || error.code === 'not-admin');
  say(refused ? 'Panel jest tylko dla admina.' : String(error), true);
  if (refused) content.replaceChildren(row(create('a', { href: '../' }, 'Zaloguj się w grze')));
});

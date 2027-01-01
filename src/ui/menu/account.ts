import { create } from '../dom';
import { uiIcon, type UiIcon } from '../../fale/ui';
import { button, choice, dialog, icon } from './kit';

export interface AchievementEntry {
  title: string;
  /** The picture of its group. */
  icon: UiIcon;
  hint: string;
  earned: boolean;
  /** Hidden until earned. */
  secret: boolean;
  /** For those counted, e.g. books read. */
  progress?: { have: number; need: number };
}

export interface AccountSpec {
  nick: string;
  /** The picture of Lomdi. */
  avatar: string;
  /** Whether the game is safe on the server, or a message after an action. */
  status: { text: string; good: boolean };
  stats: [string, string][];
  achievements: AchievementEntry[];
  /** The numbers of Fale (§14.2), asked from the server when their tab opens. */
  faleStats: () => Promise<[string, string][]>;
  onPassword: () => void;
  onAdmin: (() => void) | null;
  onLogout: () => void;
  onClose: () => void;
}

type Filter = 'all' | 'earned' | 'todo';
type Tab = 'awards' | 'fale';

/** The colours of badges, by their place: earned ones are not all the same. */
const BADGES = ['#FF4F6D', '#FF8FB1', '#8FE0B0', '#FDB51E', '#4DA3FF', '#C9C3D6', '#11B6B3', '#FFC233'];

/** The account on the left, the achievements on the right. Without the e-mail address: the account has none to show. */
export function accountView(spec: AccountSpec): HTMLElement {
  let filter: Filter = 'all';
  const avatar = create('div', { className: 'avatar' }, create('img', { src: spec.avatar, alt: '' }));
  const status = create('p', { className: `sync ${spec.status.good ? 'good' : 'bad'}` }, ...(spec.status.good ? [icon('check', 16)] : []), spec.status.text);
  status.setAttribute('role', 'status');
  const side = create(
    'aside',
    { className: 'account-side' },
    create('div', { className: 'account-info' },
    create('div', { className: 'who' }, avatar, create('p', { className: 'nick' }, spec.nick)),
    status,
    create('div', { className: 'stats' }, ...spec.stats.map(([label, value]) => create('div', {}, create('span', {}, label), create('strong', {}, value)))),
    create('p', { className: 'faint small' }, 'Pokój, Kronika, Malunki i Osiągnięcia należą do konta i zostają po nowej grze.'),
    ),
    create(
      'div',
      { className: 'account-actions' },
      button('Zmień hasło', { onClick: spec.onPassword }),
      ...(spec.onAdmin ? [button('Panel admina', { onClick: spec.onAdmin })] : []),
      button('Wyloguj', { icon: 'logout', onClick: spec.onLogout }),
    ),
  );

  const grid = create('div', { className: 'awards-grid' });
  const filters = create('div');
  const render = (): void => {
    const shown = spec.achievements.map((entry, index) => ({ entry, index })).filter(({ entry }) => filter === 'all' || entry.earned === (filter === 'earned'));
    grid.replaceChildren(
      ...shown.map(({ entry, index }) => {
        const hidden = entry.secret && !entry.earned;
        const badge = create('i', { className: 'badge' }, uiIcon(hidden ? 'lock' : entry.icon, { scale: 3 }));
        if (entry.earned) badge.style.background = BADGES[index % BADGES.length]!;
        const text = create('div', {}, create('b', {}, hidden ? '???' : entry.title), create('span', {}, hidden ? 'Ukryte osiągnięcie.' : entry.hint));
        if (!entry.earned && !hidden && entry.progress) {
          const { have, need } = entry.progress;
          const bar = create('i', { className: 'fill' });
          bar.style.width = `${Math.round((Math.min(have, need) / need) * 100)}%`;
          text.append(create('span', { className: 'bar' }, create('span', { className: 'track' }, bar), create('small', {}, `${have} / ${need}`)));
        }
        return create('div', { className: `award-card${entry.earned ? ' earned' : ''}` }, badge, text);
      }),
    );
    if (shown.length === 0) grid.append(create('p', { className: 'faint' }, filter === 'earned' ? 'Jeszcze żadnego.' : 'Wszystkie zdobyte!'));
    filters.replaceChildren(
      choice(
        [
          { id: 'all', label: 'Wszystkie' },
          { id: 'earned', label: 'Zdobyte' },
          { id: 'todo', label: 'Do zdobycia' },
        ],
        filter,
        (id) => {
          filter = id;
          render();
          filters.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
        },
        { label: 'Filtr osiągnięć', className: 'filters' },
      ),
    );
  };
  render();
  const earned = spec.achievements.filter(({ earned }) => earned).length;
  let tab: Tab = 'awards';
  const tabs = create('div');
  const head = create('div', { className: 'awards-head' });
  const body = create('div', { className: 'account-tab' });
  const fale = create('div', { className: 'stats fale-stats' });
  const showFale = async (): Promise<void> => {
    fale.replaceChildren(create('p', { className: 'faint' }, 'Wczytuję…'));
    try {
      const rows = await spec.faleStats();
      fale.replaceChildren(...rows.map(([label, value]) => create('div', {}, create('span', {}, label), create('strong', {}, value))));
    } catch (error) {
      fale.replaceChildren(create('p', { className: 'faint' }, error instanceof Error ? error.message : 'Coś poszło nie tak.'));
    }
  };
  const renderTab = (): void => {
    tabs.replaceChildren(
      choice(
        [
          { id: 'awards', label: `Osiągnięcia · ${earned} z ${spec.achievements.length}` },
          { id: 'fale', label: 'Multiplayer' },
        ],
        tab,
        (id) => {
          tab = id;
          renderTab();
          if (id === 'fale') void showFale();
          tabs.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
        },
        { label: 'Konto', className: 'account-tabs' },
      ),
    );
    head.replaceChildren(tabs, ...(tab === 'awards' ? [filters] : []));
    body.replaceChildren(tab === 'awards' ? grid : fale);
  };
  renderTab();
  const awards = create('section', { className: 'account-awards' }, head, body);
  return dialog('Konto', spec.onClose, 'account-window', create('div', { className: 'account-body' }, side, awards));
}

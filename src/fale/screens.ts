import { LOBBY_SIZE, showCode, type LobbyView } from '../sim/protocol';
import { create } from '../ui/dom';
import { button, choice, dialog, icon, toggle } from '../ui/menu/kit';
import { readyOf, type Look } from '../sim/looks';
import { lookPreview } from './lookSheets';
import { PLAYER_COLORS, uiIcon } from './ui';

/** Dzielnice to choose from; Fale start with one (§0). */
export const DISTRICTS: readonly { id: string; name: string }[] = [{ id: 'bazar', name: 'Bazar' }];
export const districtName = (id: string): string => DISTRICTS.find((district) => district.id === id)?.name ?? id;

export interface HomeSpec {
  /** What went wrong last, e.g. a wrong code. */
  message: string | null;
  /** The Dzielnica a new Poczekalnia starts with. */
  district: { name: string; zones: Promise<readonly string[]> };
  /** Her best Fala on the account; null while unknown or never played. */
  record: Promise<number | null>;
  look: Look;
  /** The number of her project, from 0. */
  lookIndex: number;
  /** Friends online now; null when it cannot be known. */
  online: Promise<number | null>;
  onCreate: () => void;
  onJoin: (code: string) => void;
  onQuick: () => void;
  onRanking: (() => void) | null;
  onCharacter: (() => void) | null;
  onFriends: (() => void) | null;
  onClose: () => void;
}

/** Letters a code may have: no 0, O, 1, I or L (§12.1). */
const CODE_LETTERS = /[^A-HJKMNP-Z2-9]/g;
const CODE_LENGTH = 6;

/** Six cells over one real input: typing, pasting "K7Q-3MX" and the keyboard of a phone all work. */
function codeField(onJoin: (code: string) => void, compact: boolean): { field: HTMLElement; join: HTMLButtonElement } {
  const input = create('input', { type: 'text', className: 'fale-code-input', maxLength: 8, autocomplete: 'off', spellcheck: false, id: 'fale-code' });
  input.setAttribute('aria-label', 'Kod Poczekalni');
  input.setAttribute('aria-describedby', 'fale-code-hint');
  input.autocapitalize = 'characters';
  const cells = Array.from({ length: CODE_LENGTH }, () => create('span', { className: 'fale-code-cell' }));
  const join = button('Dołącz', { kind: 'main', disabled: true, onClick: () => send() });
  const value = (): string => input.value.toUpperCase().replace(CODE_LETTERS, '').slice(0, CODE_LENGTH);
  const paint = (): void => {
    const code = value();
    cells.forEach((cell, index) => {
      cell.textContent = code[index] ?? '';
      cell.classList.toggle('filled', index < code.length);
      cell.classList.toggle('caret', index === code.length && document.activeElement === input);
    });
    join.disabled = code.length !== CODE_LENGTH;
  };
  const send = (): void => {
    if (value().length === CODE_LENGTH) onJoin(value());
  };
  input.addEventListener('input', () => {
    const code = value();
    if (input.value !== code) input.value = code;
    paint();
  });
  input.addEventListener('focus', paint);
  input.addEventListener('blur', paint);
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') send();
  });
  paint();
  const boxes = create('div', { className: 'fale-code-cells' }, ...cells.slice(0, 3), create('span', { className: 'fale-code-dash', ariaHidden: 'true' }), ...cells.slice(3), input);
  const field = create(
    'div',
    { className: 'fale-code-box' },
    create('label', { htmlFor: 'fale-code', className: 'fale-caption' }, compact ? 'KOD OD ZNAJOMYCH' : 'MASZ KOD OD ZNAJOMYCH?'),
    create('div', { className: 'fale-code-line' }, boxes, join),
    create('span', { id: 'fale-code-hint', className: 'fale-hint' }, '6 znaków, bez 0, O, 1, I i L – nie da się ich pomylić.'),
  );
  return { field, join };
}

/** The picture of the Dzielnica: its stalls (only Bazar so far). */
function districtArt(): HTMLElement {
  const art = create('div', { className: 'fale-district-art' }, create('span', { className: 'fale-caption' }, 'DZIELNICA'));
  // Inline, so the address is read from the page and not from the built stylesheet's folder.
  art.style.backgroundImage = 'url(assets/backgrounds/bazar-stalls.png)';
  return art;
}

/** Fale in the menu: make a Poczekalnia, join one by its code, or find a public one (§12.1). */
export function homeView(spec: HomeSpec): HTMLElement {
  const record = create('b', {}, '—');
  const zones = create('span', { className: 'fale-hint' });
  void spec.district.zones.then((names) => (zones.textContent = `${names.length} ${names.length === 1 ? 'Strefa' : names.length < 5 ? 'Strefy' : 'Stref'} · ${names.join(', ')}`));
  void spec.record.then((wave) => (record.textContent = wave ? `Fala ${wave}` : '—'));
  const district = create(
    'div',
    { className: 'fale-card fale-district' },
    districtArt(),
    create(
      'div',
      { className: 'fale-card-row' },
      create('div', { className: 'fale-card-text' }, create('b', { className: 'fale-card-name' }, spec.district.name), zones),
      create('div', { className: 'fale-record' }, uiIcon('gem'), create('span', {}, create('small', {}, 'TWÓJ REKORD'), record)),
    ),
  );
  const character = create(
    'div',
    { className: 'fale-card fale-card-row fale-me' },
    create('div', { className: 'fale-stage' }, lookPreview(spec.look, { scale: 2 })),
    create(
      'div',
      { className: 'fale-card-text' },
      create('span', { className: 'fale-caption' }, 'POSTAĆ'),
      create('b', { className: 'fale-card-name' }, `Projekt ${spec.lookIndex + 1}`),
      create('span', { className: 'fale-hint' }, spec.look.kind === 'ready' ? readyOf(spec.look.id).name : 'Manekin · 7 stref koloru'),
    ),
    button('Zmień', { label: 'Postać: zmień', disabled: !spec.onCharacter, ...(spec.onCharacter ? { onClick: spec.onCharacter } : {}) }),
  );

  const create_ = create(
    'button',
    { type: 'button', className: 'ui-main fale-big' },
    create('span', { className: 'fale-big-icon' }, uiIcon('crown', { scale: 3 })),
    create('span', { className: 'fale-big-text' }, create('b', {}, 'Utwórz Poczekalnię'), create('small', {}, 'Dostaniesz kod dla znajomych. Ty wybierasz Dzielnicę.')),
    icon('next', 26),
  );
  create_.setAttribute('aria-label', 'Utwórz');
  create_.addEventListener('click', spec.onCreate);
  create_.dataset['focus'] = '';
  const quick = create(
    'button',
    { type: 'button', className: 'ui-dark fale-big quick' },
    create('span', { className: 'fale-big-icon' }, icon('bolt', 24)),
    create('span', { className: 'fale-big-text' }, create('b', {}, 'Szybka gra'), create('small', {}, 'Dołącz do publicznej drużyny, która zaraz rusza.')),
    icon('next', 20),
  );
  quick.setAttribute('aria-label', 'Szybka gra');
  quick.addEventListener('click', spec.onQuick);

  const { field } = codeField(spec.onJoin, false);
  const online = create('span', { className: 'fale-online', hidden: true });
  void spec.online.then((count) => {
    if (count === null) return;
    online.textContent = `${count} online`;
    online.hidden = false;
  });
  const friends = button('Znajomi', { icon: 'friends', className: 'fale-friends', disabled: !spec.onFriends, ...(spec.onFriends ? { onClick: spec.onFriends } : {}) });
  friends.append(online);
  const ranking = button('Ranking', { icon: 'trophy', className: 'fale-ranking-button', disabled: !spec.onRanking, ...(spec.onRanking ? { onClick: spec.onRanking } : {}) });

  const head = create(
    'header',
    { className: 'fale-head' },
    create(
      'div',
      { className: 'fale-head-text' },
      create('div', { className: 'fale-head-title' }, create('h1', { id: 'screen-title', className: 'ui-title' }, 'Fale'), create('span', { className: 'fale-badge' }, '1–4 GRACZY · ONLINE')),
      create('p', { className: 'lead' }, 'Przetrwajcie razem coraz trudniejsze Fale wampirów. Ile dacie radę?'),
    ),
    button(null, { icon: 'close', label: 'Zamknij', onClick: spec.onClose, className: 'ui-close' }),
  );
  const section = create(
    'section',
    { className: 'ui-dialog fale-home' },
    head,
    create(
      'div',
      { className: 'fale-home-grid' },
      create('div', { className: 'fale-column' }, district, character),
      create(
        'div',
        { className: 'fale-column' },
        create_,
        quick,
        field,
        ...(spec.message ? [create('p', { className: 'fale-message', role: 'alert' }, spec.message)] : []),
        create('div', { className: 'fale-pair' }, ranking, friends),
      ),
    ),
  );
  section.setAttribute('role', 'dialog');
  section.setAttribute('aria-labelledby', 'screen-title');
  return create('div', { className: 'ui-shade' }, section);
}

export interface LobbySpec {
  lobby: LobbyView;
  message: string | null;
  onReady: (ready: boolean) => void;
  onStart: () => void;
  onKick: (player: number) => void;
  onPublic: (open: boolean) => void;
  onDistrict: (id: string) => void;
  onInvite: (() => void) | null;
  /** Her projects of Postać, to pick the one she plays (§2.1). */
  designs: readonly Look[];
  chosen: number;
  onLook: (index: number) => void;
  onLeave: () => void;
}

/** Four places with the players, the code to share, and the host's settings (§12.1). */
export function lobbyView(spec: LobbySpec): HTMLElement {
  const { lobby } = spec;
  const host = lobby.you === lobby.host;
  const me = lobby.members[lobby.you];
  const places = Array.from({ length: LOBBY_SIZE }, (_, index) => {
    const member = lobby.members[index];
    const place = create('li', { className: `fale-place${member ? '' : ' empty'}` });
    place.style.setProperty('--player', PLAYER_COLORS[index]!);
    if (!member) {
      place.append(create('span', { className: 'fale-nick' }, 'Wolne miejsce'));
      return place;
    }
    place.append(
      lookPreview(member.look, { scale: 2 }),
      create('span', { className: 'fale-nick' }, member.nick),
      create('b', { className: `fale-ready${member.ready || index === lobby.host ? ' on' : ''}` }, index === lobby.host ? 'Host' : member.ready ? 'Gotowy' : 'Czeka'),
    );
    if (host && index !== lobby.you) place.append(button(null, { icon: 'close', label: `Wyrzuć ${member.nick}`, className: 'square fale-kick', onClick: () => spec.onKick(index) }));
    return place;
  });

  const settings = create(
    'div',
    { className: 'fale-settings' },
    create('span', { className: 'ui-label' }, 'Dzielnica'),
    host
      ? choice(DISTRICTS.map(({ id, name }) => ({ id, label: name })), lobby.district, spec.onDistrict, { role: 'radio', label: 'Dzielnica' })
      : create('b', {}, districtName(lobby.district)),
    create('span', { className: 'ui-label' }, 'Publiczna'),
    host ? toggle('Publiczna', lobby.public, spec.onPublic) : create('b', {}, lobby.public ? 'Tak' : 'Nie'),
  );

  if (spec.designs.length > 1 && me && !lobby.playing) {
    settings.append(
      create('span', { className: 'ui-label' }, 'Postać'),
      choice(spec.designs.map((_, index) => ({ id: String(index), label: `Projekt ${index + 1}` })), String(spec.chosen), (id) => spec.onLook(Number(id)), { role: 'radio', label: 'Postać' }),
    );
  }

  const others = lobby.members.filter((_, index) => index !== lobby.host);
  const allReady = others.every(({ ready }) => ready);
  const actions = create('div', { className: 'ui-actions' }, button('Opuść', { icon: 'back', onClick: spec.onLeave }));
  if (spec.onInvite) actions.append(button('Zaproś', { onClick: spec.onInvite }));
  if (host) {
    const start = button(allReady ? 'Start' : 'Czekam na gotowość', { kind: 'main', icon: 'next', iconAfter: true, disabled: !allReady, onClick: spec.onStart });
    start.dataset['focus'] = '';
    actions.append(start);
  } else if (me) {
    const ready = button(me.ready ? 'Nie gotowy' : 'Gotowe', { kind: me.ready ? 'dark' : 'main', icon: 'check', onClick: () => spec.onReady(!me.ready) });
    ready.dataset['focus'] = '';
    actions.append(ready);
  }

  const code = create('button', { type: 'button', className: 'fale-code', title: 'Skopiuj kod' }, showCode(lobby.code));
  code.addEventListener('click', () => void navigator.clipboard?.writeText(showCode(lobby.code)).catch(() => undefined));
  const startsIn = lobby.startsIn === null ? [] : [create('p', { className: 'fale-starts' }, `Start za ${Math.ceil(lobby.startsIn / 1000)} s`)];
  return dialog(
    lobby.public ? 'Poczekalnia publiczna' : 'Poczekalnia',
    spec.onLeave,
    'fale-lobby',
    create('div', { className: 'fale-code-row' }, create('span', { className: 'ui-label' }, 'Kod'), code, ...startsIn),
    create('ol', { className: 'fale-places' }, ...places),
    settings,
    ...(spec.message ? [create('p', { className: 'fale-message', role: 'alert' }, spec.message)] : []),
    actions,
  );
}

/** Words for what the server refused. */
export const LOBBY_ERRORS: Record<string, string> = {
  'no-lobby': 'Nie ma Poczekalni z takim kodem.',
  full: 'Ta Poczekalnia jest pełna.',
  started: 'Ta drużyna już gra. Dołączyć można tylko przed startem.',
  'not-host': 'Tylko host może to zrobić.',
  'not-ready': 'Nie wszyscy są gotowi.',
  'no-district': 'Nie ma takiej Dzielnicy.',
  'bad-message': 'Serwer nie zrozumiał gry. Odśwież stronę.',
  'no-look': 'Tej postaci nie masz jeszcze na koncie.',
};

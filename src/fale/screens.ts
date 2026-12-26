import { LOBBY_SIZE, showCode, type LobbyView } from '../sim/protocol';
import { EXPEDITION_PLACE } from '../sim/expedition/result';
import { create } from '../ui/dom';
import { button, choice, icon } from '../ui/menu/kit';
import { CLASS_NAMES } from '../sim/classes';
import { readyOf, type Look } from '../sim/looks';
import { lookPreview } from './lookSheets';
import { classIcon, PLAYER_COLORS, playerNumber, uiIcon } from './ui';

/** Dzielnice to choose from; Fale start with one (§0). */
export const DISTRICTS: readonly { id: string; name: string; picture?: string }[] = [
  { id: 'bazar', name: 'Bazar' },
  { id: 'dybuk', name: 'Dybuk' },
  { id: 'haweli', name: 'Haweli', picture: 'bazar-roofs' },
];
/** Everything a Poczekalnia may play: the Dzielnice of Fale, and a Wyprawa. */
const PLACES: readonly { id: string; label: string }[] = [...DISTRICTS.map(({ id, name }) => ({ id, label: name })), { id: EXPEDITION_PLACE, label: 'Wyprawa' }];
const placeTitle = (id: string): string => (id === EXPEDITION_PLACE ? 'Wyprawa' : `Fale · ${districtName(id)}`);
export const districtName = (id: string): string => id === EXPEDITION_PLACE ? 'Wyprawa' : DISTRICTS.find((district) => district.id === id)?.name ?? id;

export interface HomeSpec {
  /** What went wrong last, e.g. a wrong code. */
  message: string | null;
  /** Wyprawa is chosen, not Fale. */
  run: boolean;
  onMode: (run: boolean) => void;
  /** The Dzielnica a new Poczekalnia starts with, and the one a quick match looks for. */
  district: { id: string; name: string; zones: Promise<readonly string[]> };
  /** She picks another Dzielnica; offered only when there is more than one. */
  onDistrict: (id: string) => void;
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

/** The picture over a card, with a word in its corner. */
function districtArt(caption: string, picture: string): HTMLElement {
  const art = create('div', { className: 'fale-district-art' }, create('span', { className: 'fale-caption' }, caption));
  // Inline, so the address is read from the page and not from the built stylesheet's folder.
  art.style.backgroundImage = `url(assets/backgrounds/${picture}.png)`;
  return art;
}

/** In place of the Dzielnica: what a Wyprawa is. */
const runCard = (): HTMLElement =>
  create(
    'div',
    { className: 'fale-card fale-district' },
    districtArt('PODRÓŻ', 'tron-hall'),
    create('div', { className: 'fale-card-row' }, create('div', { className: 'fale-card-text' }, create('b', { className: 'fale-card-name' }, 'Cztery Krainy i Rani Izabela'), create('span', { className: 'fale-hint' }, 'Skrzynki, Znaleziska i Strażnik w każdej Krainie. Im dłużej idziecie, tym trudniej.'))),
  );

/** Fale in the menu: make a Poczekalnia, join one by its code, or find a public one (§12.1). */
export function homeView(spec: HomeSpec): HTMLElement {
  const record = create('b', {}, '—');
  const zones = create('span', { className: 'fale-hint' });
  void spec.district.zones.then((names) => (zones.textContent = `${names.length} ${names.length === 1 ? 'Strefa' : names.length < 5 ? 'Strefy' : 'Stref'} · ${names.join(', ')}`));
  void spec.record.then((wave) => (record.textContent = wave ? `Fala ${wave}` : '—'));
  const district = spec.run ? runCard() : create(
    'div',
    { className: 'fale-card fale-district' },
    districtArt('DZIELNICA', DISTRICTS.find(({ id }) => id === spec.district.id)?.picture ?? 'bazar-stalls'),
    create(
      'div',
      { className: 'fale-card-row' },
      create('div', { className: 'fale-card-text' }, create('b', { className: 'fale-card-name' }, spec.district.name), zones),
      create('div', { className: 'fale-record' }, uiIcon('gem'), create('span', {}, create('small', {}, 'TWÓJ REKORD'), record)),
    ),
  );
  if (DISTRICTS.length > 1 && !spec.run) {
    district.append(choice(DISTRICTS.map(({ id, name }) => ({ id, label: name })), spec.district.id, spec.onDistrict, { role: 'radio', label: 'Dzielnica' }));
  }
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
    create('span', { className: 'fale-big-text' }, create('b', {}, 'Utwórz Poczekalnię'), create('small', {}, spec.run ? 'Dostaniesz kod dla znajomych. Solo też można.' : 'Dostaniesz kod dla znajomych. Ty wybierasz Dzielnicę.')),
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
      create('div', { className: 'fale-head-title' }, create('h1', { id: 'screen-title', className: 'ui-title' }, spec.run ? 'Wyprawa' : 'Fale'), create('span', { className: 'fale-badge' }, '1–6 GRACZY · ONLINE')),
      create('p', { className: 'lead' }, spec.run ? 'Idźcie przez Krainy, zbierajcie Znaleziska i pokonajcie Rani Izabelę.' : 'Przetrwajcie razem coraz trudniejsze Fale wampirów. Ile dacie radę?'),
    ),
    choice(
      [
        { id: 'fale', label: 'Fale' },
        { id: 'wyprawa', label: 'Wyprawa' },
      ],
      spec.run ? 'wyprawa' : 'fale',
      (id) => spec.onMode(id === 'wyprawa'),
      { role: 'radio', label: 'Tryb gry', className: 'fale-modes' },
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
  /** Opens the window of Klasy (§17.5). */
  onClass: () => void;
  onLeave: () => void;
}

/** Three bars of signal, from the round trip. */
function signal(ms: number | null): HTMLElement {
  const bars = ms === null ? 0 : ms < 80 ? 3 : ms < 160 ? 2 : 1;
  const node = create('span', { className: 'fale-signal-bars', title: ms === null ? 'Ping nieznany' : `${ms} ms` });
  for (let bar = 0; bar < 3; bar++) node.append(create('span', { className: bar < bars ? 'on' : '' }));
  return node;
}

/** Six places with the players, the code to share, and the host's settings (§12.1). */
export function lobbyView(spec: LobbySpec): HTMLElement {
  const { lobby } = spec;
  const host = lobby.you === lobby.host;
  const me = lobby.members[lobby.you];
  const others = lobby.members.filter((_, index) => index !== lobby.host);
  const waiting = others.filter(({ ready }) => !ready);
  const allReady = waiting.length === 0;
  const designs = spec.designs.length;

  const places = Array.from({ length: LOBBY_SIZE }, (_, index) => {
    const member = lobby.members[index];
    const place = create('li', { className: `fale-place${member ? '' : ' empty'}` });
    place.style.setProperty('--player', PLAYER_COLORS[index]!);
    if (!member) {
      place.append(
        create('span', { className: 'fale-number free' }, String(index + 1)),
        create('b', {}, 'Wolne miejsce'),
        create('span', { className: 'fale-hint' }, lobby.public ? 'Ktoś z Szybkiej gry może tu dołączyć.' : 'Wyślij kod albo zaproś kogoś z listy znajomych.'),
        ...(spec.onInvite && !lobby.public ? [button('Zaproś znajomego', { onClick: spec.onInvite })] : []),
      );
      return place;
    }
    const you = index === lobby.you;
    if (you) place.classList.add('you');
    const head = create('div', { className: 'fale-place-head' }, playerNumber(index, 'l'), create('b', { className: 'fale-nick' }, member.nick));
    if (member.tag) head.append(create('span', { className: 'fale-place-tag' }, member.tag.slice(member.tag.indexOf('#'))));
    if (index === lobby.host) head.append(uiIcon('crown', { alt: 'Host', className: 'fale-host' }));
    else if (host && !you) head.append(button(null, { icon: 'close', label: `Wyrzuć ${member.nick}`, className: 'fale-kick', onClick: () => spec.onKick(index) }));

    const stage = create('div', { className: 'fale-place-stage' }, create('span', { className: 'fale-floor' }), lookPreview(member.look, { scale: 3, classId: member.classId }));
    if (you && designs > 1 && !lobby.playing) {
      const turn = (step: number): void => spec.onLook((spec.chosen + step + designs) % designs);
      stage.append(
        create('span', { className: 'fale-place-note' }, `Projekt ${spec.chosen + 1} z ${designs}`),
        button(null, { icon: 'back', label: 'Poprzedni projekt postaci', className: 'fale-turn prev', onClick: () => turn(-1) }),
        button(null, { icon: 'next', label: 'Następny projekt postaci', className: 'fale-turn next', onClick: () => turn(1) }),
      );
    } else if (!you) {
      stage.append(create('span', { className: 'fale-place-note left' }, member.ms === null ? '' : `${member.ms} ms`), signal(member.ms));
    }

    const foot = create('div', { className: 'fale-place-foot' });
    const className = CLASS_NAMES[member.classId];
    if (you && !lobby.playing) {
      const change = create('button', { type: 'button', className: 'ui-dark fale-place-class', title: className }, classIcon(member.classId), create('span', {}, className), create('small', {}, 'Klasa'), icon('next', 16));
      change.setAttribute('aria-label', `Klasa: ${className}, zmień`);
      change.addEventListener('click', spec.onClass);
      foot.append(change);
    } else {
      foot.append(create('div', { className: 'fale-place-class', title: className }, classIcon(member.classId), create('span', {}, className)));
    }
    if (index === lobby.host) {
      foot.append(create('div', { className: 'fale-status host', title: 'Host' }, uiIcon('crown'), create('span', {}, 'HOST')));
    } else if (you) {
      const ready = button(member.ready ? 'Gotowe' : 'Gotowe', { kind: member.ready ? 'dark' : 'main', className: `fale-ready-button${member.ready ? ' on' : ''}`, onClick: () => spec.onReady(!member.ready) });
      if (member.ready) ready.prepend(uiIcon('check'));
      ready.setAttribute('aria-pressed', String(member.ready));
      ready.dataset['focus'] = '';
      foot.append(ready);
    } else {
      const status = member.ready ? 'Gotowe' : 'Wybiera postać…';
      foot.append(create('div', { className: `fale-status${member.ready ? ' on' : ''}`, title: status }, uiIcon(member.ready ? 'check' : 'hourglass'), create('span', {}, member.ready ? 'GOTOWE' : status)));
    }
    place.append(head, stage, foot);
    return place;
  });

  const copy = button('Kopiuj', { icon: 'copy', label: 'Kopiuj kod' });
  copy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(showCode(lobby.code)).then(() => {
      copy.querySelector('span')!.textContent = 'Skopiowano';
    }, () => undefined);
  });
  const codePanel = create(
    'div',
    { className: 'fale-code-panel' },
    create('span', { className: 'fale-code-text' }, create('small', {}, 'KOD'), create('b', { className: 'fale-code' }, showCode(lobby.code))),
    copy,
    ...(spec.onInvite ? [button('Zaproś', { kind: 'main', icon: 'friends', onClick: spec.onInvite })] : []),
  );
  const title = create(
    'div',
    { className: 'fale-lobby-title' },
    create('h1', { id: 'screen-title', className: 'ui-title' }, lobby.public ? 'Poczekalnia publiczna' : 'Poczekalnia'),
    create('span', {}, `${placeTitle(lobby.district)} · ${lobby.members.length} z ${LOBBY_SIZE} miejsc`),
  );
  const header = create('header', { className: 'fale-lobby-head' }, button('Wyjdź', { icon: 'back', onClick: spec.onLeave }), title, codePanel);

  const settings = create('div', { className: 'fale-host-settings' }, create('span', { className: 'fale-caption' }, host ? 'USTAWIENIA HOSTA' : 'USTAWIENIA'));
  if (host) {
    settings.append(
      choice(PLACES, lobby.district, spec.onDistrict, { role: 'radio', label: 'Gdzie gracie' }),
      choice(
        [
          { id: 'private', label: 'Prywatna' },
          { id: 'public', label: 'Publiczna' },
        ],
        lobby.public ? 'public' : 'private',
        (id) => spec.onPublic(id === 'public'),
        { role: 'radio', label: 'Widoczność', className: 'fale-visibility' },
      ),
    );
  } else {
    settings.append(create('span', { className: 'fale-setting' }, 'Gracie: ', create('b', {}, placeTitle(lobby.district))), create('span', { className: 'fale-setting' }, create('b', {}, lobby.public ? 'Publiczna' : 'Prywatna')));
  }

  const names = waiting.map(({ nick }) => nick).join(', ');
  const wait =
    lobby.startsIn !== null
      ? `Start za ${Math.ceil(lobby.startsIn / 1000)} s`
      : host
        ? lobby.members.length === 1
          ? 'Możesz zagrać solo albo poczekać na drużynę.'
          : allReady
            ? 'Wszyscy gotowi. Ruszamy, kiedy chcesz.'
            : `Czekamy na: ${names}`
        : me?.ready
          ? allReady
            ? 'Wszyscy gotowi. Host zaraz startuje.'
            : `Czekamy na: ${names}`
          : 'Kliknij Gotowe, kiedy wybierzesz postać.';
  const footer = create('footer', { className: 'fale-lobby-foot' }, settings, create('p', { className: 'fale-wait', role: 'status' }, wait));
  if (host) {
    const start = button(allReady ? `Start · ${lobby.members.length} ${lobby.members.length === 1 ? 'gracz' : 'graczy'}` : 'Start', {
      kind: 'main',
      icon: 'next',
      iconAfter: true,
      className: 'fale-start',
      disabled: !allReady,
      onClick: spec.onStart,
    });
    start.dataset['focus'] = '';
    footer.append(start);
  }

  const screen = create(
    'div',
    { className: 'fale-lobby-screen' },
    header,
    create('ol', { className: 'fale-places' }, ...places),
    ...(spec.message ? [create('p', { className: 'fale-message', role: 'alert' }, spec.message)] : []),
    footer,
  );
  screen.style.backgroundImage = 'linear-gradient(rgb(22 10 20 / 0.62), rgb(22 10 20 / 0.62)), url(assets/backgrounds/bazar-stalls.png)';
  return screen;
}

/** Words for what the server refused. */
export const LOBBY_ERRORS: Record<string, string> = {
  'no-lobby': 'Nie ma Poczekalni z takim kodem.',
  full: 'Ta Poczekalnia jest pełna.',
  started: 'Ta drużyna już gra. Dołączyć można tylko przed startem.',
  'not-host': 'Tylko host może to zrobić.',
  'not-ready': 'Nie wszyscy są gotowi.',
  'no-district': 'Serwer nie ma tej mapy.',
  'bad-message': 'Serwer nie zrozumiał gry. Odśwież stronę.',
  'server-error': 'Coś poszło nie tak na serwerze. Spróbuj jeszcze raz.',
  'no-look': 'Tej postaci nie masz jeszcze na koncie.',
  'no-class': 'Tej Klasy nie masz jeszcze na koncie.',
};

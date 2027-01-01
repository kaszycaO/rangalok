import { LOBBY_SIZE, showCode, type LobbyView, type PublicGame } from '../sim/protocol';
import { EXPEDITION_PLACE } from '../sim/expedition/result';
import { create } from '../ui/dom';
import { askOver, button, choice, copyButton, dialog, icon } from '../ui/menu/kit';
import { CLASS_NAMES, type ClassId } from '../sim/classes';
import type { Look, ReadyId } from '../sim/looks';
import { lookPreview } from './lookSheets';
import { slices } from '../sim/skins';
import { classIcon, grouped, PLAYER_COLORS, playerNumber, uiIcon, type UiIcon } from './ui';

/** Dzielnice to choose from; Fale start with one (§0). Each has a picture, public/districts/<id>.png (tools/level-render.mjs). */
export const DISTRICTS: readonly { id: string; name: string; about: string }[] = [
  { id: 'bazar', name: 'Bazar', about: 'Kramy, zaułki i dachy targu. Otwarta przestrzeń, dobra na pierwszy mecz.' },
  { id: 'dybuk', name: 'Dybuk', about: 'Kamienica z barem i ogrodem, a pod nią zejście do katakumb.' },
  { id: 'haweli', name: 'Haweli', about: 'Stara rezydencja w przekroju: dziewięć pokoi i przejścia, które zataczają pętle.' },
  { id: 'studnia', name: 'Studnia schodkowa', about: 'Tarasy schodzą aż na dno studni, a w jej ścianach kryją się komnaty.' },
  { id: 'dworzec', name: 'Dworzec', about: 'Nocny pociąg przy peronie. Biegniecie przez wagony albo po ich dachach.' },
];
const placeTitle = (id: string): string => (id === EXPEDITION_PLACE ? 'Wyprawa' : `Fale · ${districtName(id)}`);
export const districtName = (id: string): string => id === EXPEDITION_PLACE ? 'Wyprawa' : DISTRICTS.find((district) => district.id === id)?.name ?? id;
/**
 * Set as an element's own backgroundImage, never through a CSS variable: the browser reads a variable's address from
 * the folder of the built stylesheet, and the picture is not there.
 */
const pictureOf = (id: string): string => `url(${id === EXPEDITION_PLACE ? 'assets/modes/wyprawa.png' : `districts/${id}.png`})`;

/** The bar on top of the screens of Multiplayer: the way back, the name, then the rest at the right. */
export function pageHead(title: string, back: { label: string; onClick: () => void }, ...rest: Node[]): HTMLElement {
  return create(
    'header',
    { className: 'mp-head' },
    button(null, { icon: 'back', label: back.label, onClick: back.onClick, className: 'mp-back' }),
    create('h1', { id: 'screen-title', className: 'ui-title' }, title),
    ...rest,
  );
}

/** A screen of Multiplayer over the whole page. */
export function page(className: string, ...content: Node[]): HTMLElement {
  const node = create('section', { className: `mp-page ${className}` }, ...content);
  node.setAttribute('aria-labelledby', 'screen-title');
  return node;
}

/** How many Kromki chleba, with the icon. */
export const breadCount = (count: number): HTMLElement => create('span', { className: 'mp-bread', title: 'Kromki chleba' }, uiIcon('bread'), create('b', {}, grouped(count)));

export const gap = (): HTMLElement => create('span', { className: 'mp-gap', ariaHidden: 'true' });

/** Fale or a Wyprawa, as one switch. */
export const modeSwitch = (run: boolean, onMode: (run: boolean) => void): HTMLElement =>
  choice(
    [
      { id: 'fale', label: 'Fale' },
      { id: 'wyprawa', label: 'Wyprawa' },
    ],
    run ? 'wyprawa' : 'fale',
    (id) => onMode(id === 'wyprawa'),
    { role: 'radio', label: 'Tryb gry', className: 'mp-switch' },
  );

/** A line of the short Ranking beside the modes. */
export interface TopLine {
  place: number;
  name: string;
  result: string;
  you: boolean;
}

export interface HomeSpec {
  /** What went wrong last, e.g. a wrong code. */
  message: string | null;
  /** Wyprawa is chosen, not Fale. */
  run: boolean;
  onMode: (run: boolean) => void;
  nick: string;
  /** Her best Fala on the account; null while unknown or never played. */
  record: Promise<number | null>;
  look: Look;
  classId: ClassId;
  /** Friends online now; null when it cannot be known. */
  online: Promise<number | null>;
  /** Her Kromki chleba (§20); null when it cannot be known. */
  bread: Promise<number | null>;
  onShop: () => void;
  onCollection: () => void;
  /** The best of the chosen mode, for a wide screen; null when it cannot be known. */
  top: { title: string; lines: Promise<TopLine[] | null> };
  onCreate: () => void;
  onJoin: (code: string) => void;
  onQuick: () => void;
  /** The list of public games (§12.3). */
  onGames: () => void;
  onRanking: () => void;
  onCharacter: () => void;
  onFriends: () => void;
  onClose: () => void;
}

/** A phone in landscape, as in the styles. */
const smallScreen = (): boolean => matchMedia('(max-height: 500px)').matches;

/** Letters a code may have: no 0, O, 1, I or L (§12.1). */
const CODE_LETTERS = /[^A-HJKMNP-Z2-9]/g;
const CODE_LENGTH = 6;

/** Six cells over one real input: typing, pasting "K7Q-3MX" and the keyboard of a phone all work. */
function codeField(onJoin: (code: string) => void, id = 'fale-code'): HTMLElement {
  const input = create('input', { type: 'text', className: 'fale-code-input', maxLength: 8, autocomplete: 'off', spellcheck: false, id, title: '6 znaków, bez 0, O, 1, I i L' });
  input.setAttribute('aria-label', 'Kod Poczekalni');
  input.autocapitalize = 'characters';
  const cells = Array.from({ length: CODE_LENGTH }, () => create('span', { className: 'fale-code-cell' }));
  const join = button('Dołącz', { disabled: true, className: 'fale-join', onClick: () => send() });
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
    // Escape still closes the window it is in.
    if (event.key !== 'Escape') event.stopPropagation();
    if (event.key === 'Enter') send();
  });
  paint();
  return create(
    'div',
    { className: 'fale-code-line' },
    create('label', { htmlFor: id }, 'Masz kod', create('span', { className: 'wide' }, ' od znajomych'), '?'),
    create('div', { className: 'fale-code-cells' }, ...cells.slice(0, 3), create('span', { className: 'fale-code-dash', ariaHidden: 'true' }), ...cells.slice(3), input),
    join,
  );
}

/** A mode to choose: its picture with two of its people, and what it is about in two sentences. */
function modeTile(name: string, about: string, picture: string, people: readonly ReadyId[], chosen: boolean, onChoose: () => void): HTMLButtonElement {
  const art = create('span', { className: 'mp-tile-art' }, create('span', { className: 'mp-tile-picture' }), create('span', { className: 'mp-tile-people' }, ...people.map((id) => lookPreview({ kind: 'ready', id }, { scale: 4, still: true }))));
  (art.firstElementChild as HTMLElement).style.backgroundImage = picture;
  if (chosen) art.append(create('span', { className: 'mp-chosen' }, 'Wybrane'));
  const tile = create(
    'button',
    { type: 'button', className: 'mp-tile' },
    art,
    create(
      'span',
      { className: 'mp-tile-text' },
      create('span', { className: 'mp-tile-name' }, create('b', {}, name), create('small', {}, `1–${LOBBY_SIZE} graczy`)),
      create('span', { className: 'mp-tile-about' }, about),
    ),
  );
  tile.setAttribute('role', 'radio');
  tile.setAttribute('aria-checked', String(chosen));
  tile.addEventListener('click', onChoose);
  return tile;
}

/** Multiplayer in the menu: who she is, which mode, then a Poczekalnia of her own, one by its code, or a public one (§12.1). */
export function homeView(spec: HomeSpec): HTMLElement {
  const record = create('dd', { className: 'gold' }, '—');
  void spec.record.then((best) => (record.textContent = best ? String(best) : '—'));
  const me = create(
    'div',
    { className: 'mp-card mp-me' },
    create('div', { className: 'mp-stage' }, lookPreview(spec.look, { scale: 5, classId: spec.classId })),
    create('b', { className: 'mp-nick' }, spec.nick),
    create('dl', { className: 'mp-facts' }, create('div', {}, create('dt', {}, spec.run ? 'Ukończone Krainy' : 'Najlepsza Fala'), record), create('div', {}, create('dt', {}, 'Klasa'), create('dd', {}, CLASS_NAMES[spec.classId]))),
    button('Zmień postać', { onClick: spec.onCharacter }),
  );

  const modes = create(
    'div',
    { className: 'mp-tiles' },
    modeTile('Fale', 'Brońcie Dzielnicy przed kolejnymi Falami wampirów. W Przerwach kupujecie Ulepszenia.', 'url(assets/modes/fale.png)', ['bazaarLomdi', 'safed'], !spec.run, () => spec.onMode(false)),
    modeTile('Wyprawa', 'Cztery Krainy, a na końcu Rani Izabela. Zbieracie Znaleziska; im dłużej idziecie, tym trudniej.', pictureOf(EXPEDITION_PLACE), ['artist', 'commander'], spec.run, () => spec.onMode(true)),
  );
  modes.setAttribute('role', 'radiogroup');
  modes.setAttribute('aria-label', 'Tryb gry');

  const lines = create('ol', { className: 'mp-top-lines' });
  void spec.top.lines.then((top) => {
    if (top === null || top.length === 0) lines.replaceWith(create('p', { className: 'faint' }, top === null ? 'Nie udało się wczytać Rankingu.' : 'Jeszcze nikt tu nie zagrał. Bądź pierwszą osobą!'));
    else lines.append(...top.map(({ place, name, result, you }) => create('li', { className: you ? 'you' : '' }, create('span', { className: 'gold' }, String(place)), create('span', { className: 'mp-top-name' }, name), create('span', { className: 'gold' }, result))));
  });
  const top = create(
    'aside',
    { className: 'mp-card mp-top' },
    create('h2', {}, icon('trophy', 24), 'Ranking'),
    create('span', { className: 'fale-caption' }, spec.top.title),
    lines,
    button('Cały ranking', { onClick: spec.onRanking }),
  );

  const friends = button('Znajomi', { icon: 'friends', className: 'fale-friends', onClick: spec.onFriends });
  void spec.online.then((count) => {
    if (count !== null) friends.querySelector('span')!.textContent = `Znajomi · ${count} online`;
  });
  const shop = button('Sklep', { icon: 'shop', className: 'mp-shop-button', onClick: spec.onShop });
  void spec.bread.then((count) => {
    if (count === null) return;
    shop.append(breadCount(count));
    shop.setAttribute('aria-label', `Sklep, masz ${slices(count)} chleba`);
  });
  const start = button('Utwórz Poczekalnię', { kind: 'main', className: 'mp-create', onClick: spec.onCreate });
  start.dataset['focus'] = '';
  // A phone has no room for six cells: they come in a window.
  const byCode = button('Mam kod', {
    className: 'mp-by-code',
    onClick: () =>
      askOver(home, 'Mam kod', 'small mp-code-window', (close) => [
        create('p', { className: 'lead' }, 'Wpisz sześć znaków, które wysłał ci ktoś z Poczekalni.'),
        codeField((code) => {
          close();
          spec.onJoin(code);
        }, 'fale-code-asked'),
      ]),
  });
  const home: HTMLElement = page(
    'mp-home',
    pageHead('Multiplayer', { label: 'Wróć', onClick: spec.onClose }, gap(), shop, button('Kolekcja', { icon: 'book', className: 'mp-collection-button', onClick: spec.onCollection }), button('Ranking', { icon: 'trophy', className: 'fale-ranking-button', onClick: spec.onRanking }), friends),
    create('div', { className: 'mp-home-body' }, me, modes, top),
    ...(spec.message ? [create('p', { className: 'fale-message', role: 'alert' }, spec.message)] : []),
    create('footer', { className: 'mp-foot' }, ...(smallScreen() ? [byCode] : [codeField(spec.onJoin)]), gap(), button('Lista gier', { className: 'mp-list', onClick: spec.onGames }), button('Szybka gra', { className: 'mp-quick', onClick: spec.onQuick }), start),
  );
  return home;
}

/** An empty list: a picture, what is missing, and what she can do about it. */
export const emptyView = (picture: UiIcon, text: string, label: string, onClick: () => void): HTMLElement =>
  create('div', { className: 'mp-empty' }, uiIcon(picture, { scale: 6 }), create('p', {}, text), button(label, { kind: 'main', onClick }));

/** Where a public game stands, for its row in the list. */
function gameState({ playing, wave, district, closesIn }: PublicGame): string {
  if (playing) return district === EXPEDITION_PLACE ? `Gra trwa · ${wave}. Kraina` : wave === 0 ? 'Gra zaraz się zacznie' : `Gra trwa · Fala ${wave}`;
  return closesIn === null ? 'Czeka na graczy' : `Pusta · zamknie się za ${Math.max(1, Math.ceil(closesIn / 60_000))} min`;
}

/** The list of public games (§12.3). `update` shows what the server last said; until then it is being read. */
export function gamesView({ onJoin, onCreate, onBack }: { onJoin: (code: string) => void; onCreate: () => void; onBack: () => void }): { view: HTMLElement; update: (games: readonly PublicGame[]) => void } {
  const list = create('div', { className: 'mp-games-list' }, create('p', { className: 'faint' }, 'Wczytuję listę…'));
  let shown = '';
  const row = (game: PublicGame): HTMLElement => {
    const { code, district, nicks, playing } = game;
    const picture = create('span', { className: 'mp-game-picture' });
    picture.style.backgroundImage = pictureOf(district);
    const full = nicks.length >= LOBBY_SIZE;
    const join = button(full ? 'Pełna' : 'Dołącz', { kind: playing || full ? 'dark' : 'main', label: full ? 'Pełna' : `Dołącz: ${placeTitle(district)}, kod ${showCode(code)}`, disabled: full, onClick: () => onJoin(code) });
    join.dataset['code'] = code;
    return create(
      'li',
      { className: `mp-card mp-game${playing ? ' playing' : ''}` },
      picture,
      create(
        'span',
        { className: 'mp-game-text' },
        create('b', {}, placeTitle(district)),
        create('span', { className: 'mp-game-state' }, gameState(game)),
        create('span', { className: 'mp-game-nicks' }, nicks.length === 0 ? 'Nikogo jeszcze nie ma' : nicks.join(', ')),
      ),
      create('span', { className: 'mp-game-count' }, `${nicks.length}/${LOBBY_SIZE}`),
      join,
    );
  };
  const update = (games: readonly PublicGame[]): void => {
    const key = JSON.stringify(games.map((game) => [game.code, game.nicks, gameState(game), game.district]));
    if (key === shown) return;
    shown = key;
    // The list changes by itself: what she was about to press must stay under her finger and her key.
    const chosen = document.activeElement instanceof HTMLElement ? document.activeElement.dataset['code'] : undefined;
    list.replaceChildren(
      games.length === 0
        ? emptyView('hello', 'Nie ma teraz żadnej publicznej gry. Załóż swoją, a inni zobaczą ją tutaj.', 'Utwórz publiczną Poczekalnię', onCreate)
        : create('ol', {}, ...games.map(row)),
    );
    if (chosen) list.querySelector<HTMLElement>(`[data-code="${chosen}"]`)?.focus();
  };
  const view = page(
    'mp-games',
    pageHead('Lista gier', { label: 'Wróć', onClick: onBack }),
    list,
    create('footer', { className: 'mp-foot' }, create('p', { className: 'mp-games-note' }, 'Do trwających Fal wchodzisz w najbliższej Przerwie, a do Wyprawy od razu.'), gap(), button('Utwórz publiczną Poczekalnię', { className: 'mp-create', onClick: onCreate })),
  );
  return { view, update };
}

export interface LobbySpec {
  lobby: LobbyView;
  message: string | null;
  onReady: (ready: boolean) => void;
  onStart: () => void;
  onKick: (player: number) => void;
  onPublic: (open: boolean) => void;
  onDistrict: (id: string) => void;
  /** The Dzielnica that Fale go back to from a Wyprawa. */
  lastDistrict: string;
  /** The window with the places to play, where the screen has no room for their pictures. */
  onPlaces: () => void;
  onInvite: () => void;
  /** Opens the creator of Postać. */
  onCharacter: () => void;
  /** Opens the window of Klasy (§17.5). */
  onClass: () => void;
  onLeave: () => void;
  /** Her best there with as many players, for the big picture; null when there is none or it cannot be known. */
  record: Promise<string | null>;
}

/** A place to play as a card with its picture. */
function placeCard(id: string, chosen: boolean, onChoose: (() => void) | null): HTMLButtonElement {
  const picture = create('span', { className: 'mp-map-picture' });
  picture.style.backgroundImage = pictureOf(id);
  const card = create('button', { type: 'button', className: 'mp-map', disabled: onChoose === null }, picture, create('span', {}, districtName(id)));
  card.setAttribute('role', 'radio');
  card.setAttribute('aria-checked', String(chosen));
  card.dataset['id'] = id;
  if (chosen) card.dataset['focus'] = '';
  if (onChoose) card.addEventListener('click', onChoose);
  return card;
}

function placeCards(ids: readonly string[], chosen: string, onChoose: ((id: string) => void) | null): HTMLElement {
  const list = create('div', { className: 'mp-maps' }, ...ids.map((id) => placeCard(id, id === chosen, onChoose && (() => onChoose(id)))));
  list.setAttribute('role', 'radiogroup');
  list.setAttribute('aria-label', 'Gdzie gracie');
  return list;
}

/** The window over the Poczekalnia of a phone: every Dzielnica, and a Wyprawa. */
export function placesView(chosen: string, onChoose: (id: string) => void, onClose: () => void): HTMLElement {
  return dialog('Gdzie gracie?', onClose, 'mp-places', placeCards([...DISTRICTS.map(({ id }) => id), EXPEDITION_PLACE], chosen, onChoose));
}

/** Six places with the players, the code to share, and the host's settings (§12.1). */
export function lobbyView(spec: LobbySpec): HTMLElement {
  const { lobby } = spec;
  const host = lobby.you === lobby.host;
  const run = lobby.district === EXPEDITION_PLACE;
  const me = lobby.members[lobby.you];
  const waiting = lobby.members.filter(({ ready }, index) => index !== lobby.host && !ready);
  const allReady = waiting.length === 0;

  const places = Array.from({ length: LOBBY_SIZE }, (_, index) => {
    const member = lobby.members[index];
    if (!member) return create('li', { className: 'fale-place empty' }, button('Zaproś', { icon: 'plus', className: 'fale-invite', onClick: spec.onInvite }));
    const you = index === lobby.you;
    const place = create('li', { className: `fale-place${you ? ' you' : ''}` });
    place.style.setProperty('--player', PLAYER_COLORS[index]!);
    const preview = lookPreview(member.look, { scale: 4, classId: member.classId });
    const stage = you
      ? button(null, { icon: 'brush', label: 'Zmień postać', className: 'fale-place-stage', disabled: lobby.playing, onClick: spec.onCharacter })
      : create('div', { className: 'fale-place-stage' });
    stage.prepend(preview);
    const nick = create('b', { className: 'fale-nick', title: member.tag ?? member.nick }, member.nick);
    const [state, sign, words] = member.minimised && !you
      ? (['', 'hourglass', 'Zaraz wraca…'] as const)
      : index === lobby.host
        ? (['host', 'crown', 'Host'] as const)
        : member.ready
          ? (['on', 'check', 'Gotowe'] as const)
          : (['', null, 'Czeka'] as const);
    place.append(
      stage,
      create('div', { className: 'fale-place-head' }, playerNumber(index, 'l'), nick, ...(host && !you ? [button(null, { icon: 'close', label: `Wyrzuć ${member.nick}`, className: 'fale-kick', onClick: () => spec.onKick(index) })] : [])),
      create(
        'div',
        { className: 'fale-place-foot' },
        create('span', { className: 'fale-place-class' }, classIcon(member.classId), create('span', {}, CLASS_NAMES[member.classId])),
        create('span', { className: `fale-status ${state}` }, ...(sign ? [uiIcon(sign)] : []), create('span', {}, words)),
      ),
    );
    return place;
  });

  const code = create('b', { className: 'fale-code' }, showCode(lobby.code));
  const copy = copyButton(showCode(lobby.code), code, 'Kopiuj kod', 'mp-copy');
  const header = pageHead(
    'Poczekalnia',
    { label: 'Wyjdź', onClick: spec.onLeave },
    create('span', { className: 'mp-seats' }, `${lobby.members.length} z ${LOBBY_SIZE} miejsc`),
    gap(),
    create('span', { className: 'fale-caption' }, 'KOD'),
    code,
    copy,
  );

  // Where there is room: the chosen place in a big picture, with what it is like.
  const sight = create('div', { className: 'mp-sight-picture' });
  sight.style.backgroundImage = pictureOf(lobby.district);
  const best = create('span', { className: 'mp-sight-record gold' });
  void spec.record.then((text) => (best.textContent = text ?? ''));
  const about = run ? 'Cztery Krainy, za każdym razem inne, a na końcu Rani Izabela.' : DISTRICTS.find(({ id }) => id === lobby.district)?.about ?? '';
  const big = create('div', { className: 'mp-sight' }, create('div', { className: `mp-card mp-sight-card${run ? ' run' : ''}` }, sight, create('div', { className: 'mp-sight-words' }, create('b', {}, districtName(lobby.district)), create('p', {}, about), best)));

  // A wide screen shows the maps; a phone has a button that opens them in a window.
  const maps = create(
    'div',
    { className: 'mp-lobby-maps' },
    big,
    create('span', { className: 'fale-caption' }, run ? 'WYPRAWA' : host ? 'DZIELNICA' : 'DZIELNICA · WYBIERA HOST'),
    run
      ? create('div', { className: 'mp-card mp-run' }, 'Cztery Krainy, za każdym razem inne, a na końcu Rani Izabela.')
      : placeCards(DISTRICTS.map(({ id }) => id), lobby.district, host ? spec.onDistrict : null),
  );
  if (run) (maps.lastElementChild as HTMLElement).style.backgroundImage = `linear-gradient(90deg, rgb(22 10 20 / 0.92) 35%, rgb(22 10 20 / 0.15)), ${pictureOf(EXPEDITION_PLACE)}`;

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
          : 'Naciśnij „Gotowe”, kiedy możesz grać.';

  const className = CLASS_NAMES[me?.classId ?? 'basic'];
  const classButton = button(`Klasa: ${className}`, { label: `Klasa: ${className}, zmień`, className: 'mp-class', disabled: lobby.playing, onClick: spec.onClass });
  classButton.prepend(classIcon(me?.classId ?? 'basic'));
  const open = lobby.public;
  const settings = host
    ? [
        create('div', { className: 'wide' }, modeSwitch(run, (wanted) => wanted !== run && spec.onDistrict(wanted ? EXPEDITION_PLACE : spec.lastDistrict))),
        create(
          'div',
          { className: 'wide' },
          choice(
            [
              { id: 'private', label: 'Prywatna' },
              { id: 'public', label: 'Publiczna' },
            ],
            open ? 'public' : 'private',
            (id) => spec.onPublic(id === 'public'),
            { role: 'radio', label: 'Widoczność', className: 'mp-switch' },
          ),
        ),
        button(placeTitle(lobby.district), { icon: 'chevron', label: `Gdzie gracie: ${placeTitle(lobby.district)}, zmień`, className: 'narrow mp-place', onClick: spec.onPlaces }),
        classButton,
        button(open ? 'Publiczna' : 'Prywatna', { icon: open ? 'friends' : 'lock', label: open ? 'Poczekalnia publiczna, zmień na prywatną' : 'Poczekalnia prywatna, zmień na publiczną', className: 'narrow', onClick: () => spec.onPublic(!open) }),
      ]
    : [create('span', { className: 'fale-setting' }, create('b', {}, placeTitle(lobby.district)), open ? 'Publiczna' : 'Prywatna'), classButton];

  let go: HTMLButtonElement;
  if (host) {
    const count = lobby.members.length;
    go = button(allReady ? `Start · ${count} ${count === 1 ? 'gracz' : 'graczy'}` : 'Start', { kind: 'main', className: 'fale-start', disabled: !allReady, onClick: spec.onStart });
  } else {
    go = button('Gotowe', { kind: me?.ready ? 'dark' : 'main', className: `fale-start fale-ready-button${me?.ready ? ' on' : ''}`, onClick: () => spec.onReady(!me?.ready) });
    if (me?.ready) go.prepend(uiIcon('check'));
    go.setAttribute('aria-pressed', String(Boolean(me?.ready)));
  }
  go.dataset['focus'] = '';

  return page(
    'mp-lobby',
    header,
    create('ol', { className: 'fale-places' }, ...places),
    maps,
    create('p', { className: `fale-wait${spec.message ? ' fale-message' : ''}`, role: spec.message ? 'alert' : 'status' }, spec.message ?? wait),
    create('footer', { className: 'mp-foot' }, ...settings, gap(), go),
  );
}

/** Words for what the server refused. */
export const LOBBY_ERRORS: Record<string, string> = {
  'no-lobby': 'Nie ma Poczekalni z takim kodem.',
  full: 'Ta Poczekalnia jest pełna.',
  started: 'Ta drużyna już gra. W trakcie można dołączyć tylko do gry publicznej.',
  'not-host': 'Tylko host może to zrobić.',
  'not-ready': 'Nie wszyscy są gotowi.',
  'no-district': 'Serwer nie ma tej mapy.',
  'bad-message': 'Serwer nie zrozumiał gry. Odśwież stronę.',
  'server-error': 'Coś poszło nie tak na serwerze. Spróbuj jeszcze raz.',
  'no-look': 'Tej postaci nie masz jeszcze na koncie.',
  'no-class': 'Tej Klasy nie masz jeszcze na koncie.',
};

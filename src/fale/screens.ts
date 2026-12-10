import { LOBBY_SIZE, showCode, type LobbyView } from '../sim/protocol';
import { create } from '../ui/dom';
import { button, choice, dialog, toggle } from '../ui/menu/kit';
import type { Look } from '../sim/looks';
import { lookPreview } from './lookSheets';

/** Dzielnice to choose from; Fale start with one (§0). */
export const DISTRICTS: readonly { id: string; name: string }[] = [{ id: 'bazar', name: 'Bazar' }];
export const districtName = (id: string): string => DISTRICTS.find((district) => district.id === id)?.name ?? id;

/** Player colours of the outline 1–4 (§2.3). */
export const PLAYER_COLORS = ['#FDB51E', '#4DA3FF', '#8FE0B0', '#FF4F8B'] as const;

export interface HomeSpec {
  /** What went wrong last, e.g. a wrong code. */
  message: string | null;
  onCreate: () => void;
  onJoin: (code: string) => void;
  onQuick: () => void;
  onRanking: (() => void) | null;
  onCharacter: (() => void) | null;
  onClose: () => void;
}

/** Fale in the menu: make a Poczekalnia, join one by its code, or find a public one (§12.1). */
export function homeView(spec: HomeSpec): HTMLElement {
  const code = create('input', { type: 'text', className: 'fale-code-input', maxLength: 7, placeholder: 'K7Q-3MX', autocomplete: 'off', spellcheck: false });
  code.setAttribute('aria-label', 'Kod Poczekalni');
  code.autocapitalize = 'characters';
  const join = (): void => {
    if (code.value.trim()) spec.onJoin(code.value);
  };
  code.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') join();
  });
  const create_ = button('Utwórz', { kind: 'main', icon: 'plus', onClick: spec.onCreate });
  create_.dataset['focus'] = '';
  return dialog(
    'Fale',
    spec.onClose,
    'fale-home small',
    create('p', { className: 'lead' }, 'Przetrwaj z przyjaciółmi coraz trudniejsze Fale wampirów. Od 1 do 4 graczy.'),
    create('div', { className: 'fale-row' }, create_, button('Szybka gra', { icon: 'next', onClick: spec.onQuick })),
    create('div', { className: 'fale-row' }, code, button('Dołącz kodem', { onClick: join })),
    ...(spec.message ? [create('p', { className: 'fale-message', role: 'alert' }, spec.message)] : []),
    create(
      'div',
      { className: 'ui-actions' },
      button('Ranking', { disabled: !spec.onRanking, ...(spec.onRanking ? { onClick: spec.onRanking } : {}) }),
      button('Postać', { icon: 'account', disabled: !spec.onCharacter, ...(spec.onCharacter ? { onClick: spec.onCharacter } : {}) }),
    ),
  );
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

/** Znajomi on the page (docs/Fale-multiplayer.md §13): the panel, requests, presence and invitations to Fale. */
import { ApiError, type Send } from '../account/api';
import { INVITES_EVERY, PRESENCE_EVERY, type FriendList, type FriendStatus, type GameInvite, type Person, type Presence, type PresenceAnswer } from '../sim/friends';
import { create } from '../ui/dom';
import { button, dialog } from '../ui/menu/kit';
import type { Screens } from '../ui/screens';

const STATUS_NAMES: Record<FriendStatus, string> = { offline: 'offline', menu: 'w menu', game: 'w grze' };

const REFUSALS: Record<string, string> = {
  'no-player': 'Nie ma gracza o takim nicku i numerze.',
  self: 'To twój własny numer.',
  'friend-blocked': 'Nie można dodać tego gracza.',
  already: 'Już jesteście znajomymi albo zaproszenie czeka.',
  'friends-full': 'Lista znajomych jest pełna (100).',
  'not-friends': 'Zapraszać można tylko znajomych.',
};
const said = (error: unknown): string => (error instanceof ApiError ? (REFUSALS[error.code] ?? error.message) : 'Coś poszło nie tak.');

export interface FriendsParts {
  send: Send;
  screens: Screens;
  /** In the menus, where an invitation may be shown; not in a level, a Scenka or a Mecz (§13). */
  inMenu: () => boolean;
  /** Into Fale and the Poczekalnia of the code. */
  joinFale: (code: string) => void;
}

export class Friends {
  private readonly parts: FriendsParts;
  private readonly toast: HTMLElement;
  /** Invitations heard of and not answered yet; they wait for the menu. */
  private invites: GameInvite[] = [];
  private shown: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** When the server was last asked. */
  private beatAt = 0;
  /** What the server heard last, to tell it again at once when it changes. */
  private reported: Presence | null = null;
  /** Requests for friendship waiting, for the badge. */
  requests = 0;

  constructor(parts: FriendsParts) {
    this.parts = parts;
    this.toast = create('div', { className: 'game-invite', hidden: true });
    this.toast.setAttribute('role', 'alert');
    document.body.append(this.toast);
  }

  /** Says where she is now and every 30 s, and hears of invitations. */
  start(): void {
    if (this.timer) return;
    const beat = (): void => void this.beat();
    beat();
    this.timer = setInterval(beat, PRESENCE_EVERY);
    setInterval(() => {
      // In the menus, invitations are asked for more often than she says where she is.
      const due = this.parts.inMenu() && !document.hidden && Date.now() - this.beatAt >= INVITES_EVERY;
      if (this.status() !== this.reported || due) beat();
      // An invitation waiting for the menu shows as soon as she is back there.
      this.showInvite();
    }, 1000);
  }

  private status(): Presence {
    return this.parts.inMenu() ? 'menu' : 'game';
  }

  private async beat(): Promise<void> {
    this.beatAt = Date.now();
    const status = this.status();
    this.reported = status;
    try {
      const answer = await this.parts.send<PresenceAnswer>('POST', 'presence', { status });
      const now = Date.now();
      this.requests = answer.requests;
      this.invites = answer.invites.map((invite) => ({ ...invite, left: now + invite.left }));
      this.showInvite();
    } catch {
      // Offline: friends see her so.
    }
  }

  private showInvite(): void {
    this.invites = this.invites.filter(({ left }) => left > Date.now());
    const invite = this.parts.inMenu() ? this.invites[0] : undefined;
    if (!invite) {
      this.toast.hidden = true;
      this.shown = null;
      return;
    }
    if (this.shown === invite.id && !this.toast.hidden) return;
    this.shown = invite.id;
    const answer = (join: boolean): void => {
      this.invites = this.invites.filter(({ id }) => id !== invite.id);
      this.toast.hidden = true;
      void this.parts.send('POST', 'friends/dismiss', { id: invite.id }).catch(() => undefined);
      if (join) this.parts.joinFale(invite.code);
    };
    this.toast.replaceChildren(
      create('p', {}, create('b', {}, invite.from), ' zaprasza do Fal'),
      create('div', { className: 'ui-actions' }, button('Odrzuć', { onClick: () => answer(false) }), button('Dołącz', { kind: 'main', onClick: () => answer(true) })),
    );
    this.toast.hidden = false;
  }

  /** The panel over the room: requests both ways, then friends with their status (§13). */
  show(back: () => void, message: string | null = null): void {
    const { screens, send } = this.parts;
    const again = (text: string | null = null): void => this.show(back, text);
    const act = (path: string, body: object, done: string | null = null): void =>
      void send('POST', path, body).then(() => again(done), (error: unknown) => again(said(error)));
    const body = create('div', { className: 'friends' }, create('p', { className: 'faint' }, 'Wczytuję…'));
    screens.show({ id: 'friends', title: 'Znajomi', backdrop: 'menu', buttons: [], onBack: back, view: dialog('Znajomi', back, 'friends-window', body) });

    void send<FriendList>('GET', 'friends').then(
      (list) => {
        if (screens.current !== 'friends') return;
        const input = create('input', { type: 'text', className: 'friend-tag-input', placeholder: 'nick#1234', maxLength: 30, autocomplete: 'off', spellcheck: false });
        input.setAttribute('aria-label', 'Nick i numer znajomego');
        const add = (): void => {
          if (input.value.trim()) act('friends', { tag: input.value }, 'Zaproszenie wysłane.');
        };
        input.addEventListener('keydown', (event) => {
          event.stopPropagation();
          if (event.key === 'Enter') add();
        });
        const row = (person: Person, ...actions: HTMLElement[]): HTMLElement => create('li', {}, create('b', {}, person.tag), create('span', { className: 'friend-actions' }, ...actions));
        const section = (title: string, rows: HTMLElement[], empty: string): HTMLElement[] => [
          create('h2', {}, title),
          rows.length === 0 ? create('p', { className: 'faint small' }, empty) : create('ul', { className: 'friend-list' }, ...rows),
        ];
        body.replaceChildren(
          create('p', { className: 'friend-me' }, 'Twój numer: ', create('b', {}, list.me)),
          create('div', { className: 'fale-row' }, input, button('Dodaj', { kind: 'main', icon: 'plus', onClick: add })),
          ...(message ? [create('p', { className: 'fale-message', role: 'status' }, message)] : []),
          ...section(
            'Zaproszenia',
            [
              ...list.incoming.map((person) =>
                row(person, button('Przyjmij', { kind: 'main', onClick: () => act('friends/answer', { id: person.id, accept: true }) }), button('Odrzuć', { onClick: () => act('friends/answer', { id: person.id, accept: false }) })),
              ),
              ...list.outgoing.map((person) => row(person, create('span', { className: 'faint small' }, 'wysłane'), button('Anuluj', { onClick: () => act('friends/remove', { id: person.id }) }))),
            ],
            'Brak zaproszeń.',
          ),
          ...section(
            `Znajomi · ${list.friends.length}`,
            list.friends.map((friend) =>
              row(
                friend,
                create('span', { className: `friend-status ${friend.status}` }, STATUS_NAMES[friend.status]),
                button('Usuń', { onClick: () => act('friends/remove', { id: friend.id }) }),
                button('Zablokuj', { onClick: () => act('friends/block', { id: friend.id }, `Zablokowano: ${friend.tag}.`) }),
              ),
            ),
            'Dodaj kogoś po nicku i numerze, np. Lomdi#4821.',
          ),
        );
      },
      (error: unknown) => body.replaceChildren(create('p', { className: 'fale-message' }, said(error))),
    );
  }

  /** How many friends are online now; null offline. */
  async online(): Promise<number | null> {
    try {
      const list = await this.parts.send<FriendList>('GET', 'friends');
      return list.friends.filter(({ status }) => status !== 'offline').length;
    } catch {
      return null;
    }
  }

  /** From a Poczekalnia: her friends online, each with Zaproś (§13). */
  showInvites(code: string, back: () => void, message: string | null = null): void {
    const { screens, send } = this.parts;
    const body = create('div', { className: 'friends' }, create('p', { className: 'faint' }, 'Wczytuję…'));
    screens.show({ id: 'friends-invite', title: 'Zaproś', backdrop: 'menu', buttons: [], onBack: back, view: dialog('Zaproś znajomych', back, 'friends-window', body) });
    void send<FriendList>('GET', 'friends').then(
      (list) => {
        if (screens.current !== 'friends-invite') return;
        const online = list.friends.filter(({ status }) => status !== 'offline');
        body.replaceChildren(
          ...(message ? [create('p', { className: 'fale-message', role: 'status' }, message)] : []),
          online.length === 0
            ? create('p', { className: 'faint' }, 'Nikt ze znajomych nie jest teraz online.')
            : create(
                'ul',
                { className: 'friend-list' },
                ...online.map((friend) =>
                  create(
                    'li',
                    {},
                    create('b', {}, friend.tag),
                    create('span', { className: 'friend-actions' }, create('span', { className: `friend-status ${friend.status}` }, STATUS_NAMES[friend.status]),
                      button('Zaproś', {
                        kind: 'main',
                        onClick: () =>
                          void send('POST', 'friends/invite', { id: friend.id, code }).then(
                            () => this.showInvites(code, back, `Zaproszono: ${friend.tag}.`),
                            (error: unknown) => this.showInvites(code, back, said(error)),
                          ),
                      }),
                    ),
                  ),
                ),
              ),
        );
      },
      (error: unknown) => body.replaceChildren(create('p', { className: 'fale-message' }, said(error))),
    );
  }

  /** From the summary of a Mecz (§1.1). */
  add(tag: string): Promise<string> {
    return this.parts.send<{ result: 'sent' | 'friends' }>('POST', 'friends', { tag }).then(
      ({ result }) => (result === 'friends' ? 'Jesteście znajomymi!' : 'Zaproszenie wysłane.'),
      (error: unknown) => said(error),
    );
  }

  get statusVisible(): { get: () => Promise<boolean>; set: (visible: boolean) => Promise<void> } {
    return {
      get: async () => (await this.parts.send<FriendList>('GET', 'friends')).visible,
      set: async (visible) => void (await this.parts.send('POST', 'friends/visible', { visible })),
    };
  }
}

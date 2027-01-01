/** Znajomi on the page (docs/Fale-multiplayer.md §13): the panel, requests, presence and invitations to Fale. */
import { ApiError, type Send } from '../account/api';
import { INVITES_EVERY, tieWith, type FriendList, type FriendStatus, type GameInvite, type Person, type Presence, type PresenceAnswer, type Tie } from '../sim/friends';
import { create } from '../ui/dom';
import { button, copyButton, dialog } from '../ui/menu/kit';
import type { Screens } from '../ui/screens';
import { Heartbeat } from './heartbeat';

const STATUS_NAMES: Record<FriendStatus, string> = { offline: 'offline', menu: 'w menu', game: 'w grze' };

const REFUSALS: Record<string, string> = {
  'no-player': 'Nie ma gracza o takim nicku i numerze.',
  self: 'To twój własny numer.',
  'friend-blocked': 'Nie można dodać tego gracza.',
  'already-friends': 'Już jesteście znajomymi.',
  'already-sent': 'Zaproszenie już wysłane, czeka na odpowiedź.',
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
  /** Whether her account has only Multiplayer, as the server says now. */
  onStoryLock: (locked: boolean) => void;
}

export class Friends {
  private readonly parts: FriendsParts;
  private readonly toast: HTMLElement;
  /** Invitations heard of and not answered yet; they wait for the menu. */
  private invites: GameInvite[] = [];
  private shown: number | null = null;
  private readonly heart: Heartbeat;
  private started = false;
  /** Requests for friendship waiting, for the badge. */
  requests = 0;

  constructor(parts: FriendsParts) {
    this.parts = parts;
    this.heart = new Heartbeat({
      status: () => (parts.inMenu() ? 'menu' : 'game'),
      hidden: () => document.hidden,
      tell: (status) => this.tell(status),
    });
    this.toast = create('div', { className: 'game-invite', hidden: true });
    this.toast.setAttribute('role', 'alert');
    document.body.append(this.toast);
  }

  /** Says where she is from now on, and hears of invitations. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.heart.start();
    // A phone that slept, or a network that is back: friends see her online again at once.
    const wake = (): void => {
      if (!document.hidden) this.heart.wake();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('online', wake);
    // An invitation waiting for the menu shows as soon as she is back there.
    setInterval(() => this.showInvite(), 1000);
  }

  private async tell(status: Presence): Promise<void> {
    const answer = await this.parts.send<PresenceAnswer>('POST', 'presence', { status });
    const now = Date.now();
    this.requests = answer.requests;
    this.parts.onStoryLock(answer.storyLocked === true);
    this.invites = answer.invites.map((invite) => ({ ...invite, left: now + invite.left }));
    this.showInvite();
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
          if (input.value.trim()) void this.add(input.value).then(again);
        };
        input.addEventListener('keydown', (event) => {
          event.stopPropagation();
          if (event.key === 'Enter') add();
        });
        // Only the statuses keep up: the rest would go from under her fingers.
        const statuses = new Map<number, HTMLElement>();
        const statusOf = ({ id, status }: { id: number; status: FriendStatus }): HTMLElement => {
          const node = create('span', { className: `friend-status ${status}` }, STATUS_NAMES[status]);
          statuses.set(id, node);
          return node;
        };
        this.whileOpen(body, () =>
          void send<FriendList>('GET', 'friends').then(
            ({ friends }) => {
              for (const { id, status } of friends) {
                const node = statuses.get(id);
                if (!node || node.textContent === STATUS_NAMES[status]) continue;
                node.className = `friend-status ${status}`;
                node.textContent = STATUS_NAMES[status];
              }
            },
            () => undefined,
          ),
        );
        const row = (person: Person, ...actions: HTMLElement[]): HTMLElement => create('li', {}, create('b', {}, person.tag), create('span', { className: 'friend-actions' }, ...actions));
        const section = (title: string, rows: HTMLElement[], empty: string): HTMLElement[] => [
          create('h2', {}, title),
          rows.length === 0 ? create('p', { className: 'faint small' }, empty) : create('ul', { className: 'friend-list' }, ...rows),
        ];
        const me = create('b', {}, list.me);
        body.replaceChildren(
          create('p', { className: 'friend-me' }, 'Twój numer:', me, copyButton(list.me, me, 'Kopiuj swój nick i numer')),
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
                statusOf(friend),
                ...this.unfriend(friend.tag, {
                  Usuń: () => act('friends/remove', { id: friend.id }, `Usunięto: ${friend.tag}.`),
                  Zablokuj: () => act('friends/block', { id: friend.id }, `Zablokowano: ${friend.tag}.`),
                }),
              ),
            ),
            'Podaj komuś swój nick z numerem albo wpisz tu czyjś, np. Lomdi#4821.',
          ),
        );
      },
      (error: unknown) => body.replaceChildren(create('p', { className: 'fale-message' }, said(error))),
    );
  }

  /** „…” of a friend: what ends a friendship is two taps away, and asks first. */
  private unfriend(tag: string, ways: Record<string, () => void>): HTMLElement[] {
    const more = button('…', { label: `Więcej: ${tag}`, className: 'friend-more', onClick: () => turn(choices.hidden ? 'choose' : 'closed') });
    const choices = create('span', { className: 'friend-choices', hidden: true });
    const turn = (to: string): void => {
      choices.hidden = to === 'closed';
      more.setAttribute('aria-expanded', String(!choices.hidden));
      const sure = ways[to];
      choices.replaceChildren(
        ...(sure
          ? [create('span', { role: 'status' }, `${to}: na pewno?`), button('Nie', { onClick: () => turn('closed') }), button('Tak', { kind: 'main', label: `Tak, ${to.toLowerCase()}: ${tag}`, onClick: sure })]
          : Object.keys(ways).map((way) => button(way, { onClick: () => turn(way) }))),
      );
      (choices.hidden ? more : choices.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
    };
    more.setAttribute('aria-expanded', 'false');
    return [more, choices];
  }

  /** Again and again while the window is in the page and looked at. */
  private whileOpen(body: HTMLElement, load: () => void): void {
    const timer = setInterval(() => {
      if (!body.isConnected) clearInterval(timer);
      else if (!document.hidden) load();
    }, INVITES_EVERY);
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

  /** From a Poczekalnia: her friends, those online each with Zaproś; it keeps up with them while it is open (§13). */
  showInvites(code: string, back: () => void, behind: HTMLElement): void {
    const { screens, send } = this.parts;
    const message = create('p', { className: 'fale-message', role: 'status', hidden: true });
    const people = create('div', {}, create('p', { className: 'faint' }, 'Wczytuję…'));
    const body = create('div', { className: 'friends' }, message, people);
    const say = (text: string): void => {
      message.textContent = text;
      message.hidden = false;
    };
    screens.show({ id: 'friends-invite', title: 'Zaproś', behind, backdrop: 'menu', buttons: [], onBack: back, view: dialog('Zaproś znajomych', back, 'friends-window', body) });

    const invite = (friend: Person): HTMLElement => {
      const ask = button('Zaproś', {
        kind: 'main',
        onClick: () =>
          void send('POST', 'friends/invite', { id: friend.id, code }).then(
            () => say(`Zaproszono: ${friend.tag}.`),
            (error: unknown) => say(said(error)),
          ),
      });
      ask.dataset['friend'] = String(friend.id);
      return ask;
    };
    let drawn = '';
    const draw = ({ friends }: FriendList): void => {
      // Drawn again only when something changed: a finger may be on a button.
      const key = JSON.stringify(friends);
      if (key === drawn) return;
      drawn = key;
      const held = document.activeElement instanceof HTMLElement && people.contains(document.activeElement) ? document.activeElement.dataset['friend'] : undefined;
      const online = friends.filter(({ status }) => status !== 'offline');
      const away = friends.filter(({ status }) => status === 'offline');
      people.replaceChildren(
        ...(friends.length === 0
          ? [create('p', { className: 'faint' }, 'Nie masz jeszcze znajomych. Dodasz ich w oknie Znajomi albo po meczu.')]
          : online.length === 0
            ? [create('p', { className: 'faint' }, 'Nikt ze znajomych nie jest teraz online. Lista odświeża się sama.')]
            : []),
        create(
          'ul',
          { className: 'friend-list' },
          ...[...online, ...away].map((friend) =>
            create(
              'li',
              {},
              create('b', {}, friend.tag),
              create('span', { className: 'friend-actions' }, create('span', { className: `friend-status ${friend.status}` }, STATUS_NAMES[friend.status]), ...(friend.status === 'offline' ? [] : [invite(friend)])),
            ),
          ),
        ),
      );
      if (held !== undefined) people.querySelector<HTMLElement>(`[data-friend="${held}"]`)?.focus({ preventScroll: true });
    };
    const load = (): void =>
      void send<FriendList>('GET', 'friends').then(draw, (error: unknown) => {
        // One answer lost later changes nothing: the next comes soon.
        if (drawn === '') people.replaceChildren(create('p', { className: 'fale-message' }, said(error)));
      });
    load();
    this.whileOpen(body, load);
  }

  /** What each player is to her, for the summary of a Mecz (§1.1); null when it cannot be known. */
  async ties(): Promise<((tag: string) => Tie) | null> {
    try {
      const list = await this.parts.send<FriendList>('GET', 'friends');
      return (tag) => tieWith(list, tag);
    } catch {
      return null;
    }
  }

  /** By her tag, typed or from the summary of a Mecz (§1.1); resolves with what to say. */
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

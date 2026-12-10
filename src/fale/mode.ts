import type Phaser from 'phaser';
import type { InputState } from '../core/input';
import type { Settings } from '../core/settings';
import { EMOTES, PINGS, type Signal } from '../sim/signals';
import type { District, StationNpc } from '../district/types';
import { BREAK_PAUSE, DISCONNECT } from '../config/gameplay';
import type { MatchEvent } from '../sim/match';
import type { LobbyView, MatchView, ServerMessage, ShopView } from '../sim/protocol';
import { create } from '../ui/dom';
import type { Screens } from '../ui/screens';
import type { TouchControls } from '../ui/touchControls';
import { FaleConnection, type FaleMessage } from './connection';
import type { FaleSceneData } from './FaleScene';
import { DISTRICTS, districtName, homeView, LOBBY_ERRORS, lobbyView } from './screens';
import { FaleHud } from './hud';
import { actionOf } from '../core/keys';
import { pauseScreen, shopScreen } from './shopScreens';
import { rankingView, summaryView } from './rankingScreens';
import { creatorView } from './creatorScreen';
import type { CharacterStore } from './characters';
import type { ReadyId } from '../sim/looks';
import type { Send } from '../account/api';
import type { FaleStats, MatchSummary } from '../sim/ranking';
import { bestWave } from './rewards';

export interface FaleParts {
  game: Phaser.Game;
  screens: Screens;
  input: InputState;
  touch: TouchControls;
  menuOnly: HTMLElement;
  pauseButton: HTMLElement;
  settings: Settings;
  /** The API, for the Ranking. */
  send: Send;
  nick: string;
  /** Her Postacie (§2). */
  characters: CharacterStore;
  /** Znajomi (§13). */
  friends: {
    showInvites: (code: string, back: () => void) => void;
    add: (tag: string) => Promise<string>;
    show: (back: () => void) => void;
    /** Friends online now, null when it cannot be known. */
    online: () => Promise<number | null>;
  };
  unlocked: () => ReadonlySet<ReadyId>;
  /** The result is saved: Osiągnięcia and Kamienie milowe may be due (§15). */
  onResult: () => void;
}

/** The wheel of Pingi and emotki, in the order of the keys 1–9 (§9). */
const SIGNALS: Signal[] = [
  ...(Object.keys(PINGS) as (keyof typeof PINGS)[]).map((id): Signal => ({ kind: 'ping', id })),
  ...(Object.keys(EMOTES) as (keyof typeof EMOTES)[]).map((id): Signal => ({ kind: 'emote', id })),
];

const LEFT: Record<Extract<ServerMessage, { type: 'left' }>['reason'], string | null> = {
  kicked: 'Host wyrzucił cię z Poczekalni.',
  elsewhere: 'Fale są otwarte w innej karcie.',
  left: null,
};

/** Fale from the menu (§12): the home screen, the Poczekalnia, the Mecz and back. */
export class FaleMode {
  private readonly parts: FaleParts;
  private readonly connection = new FaleConnection();
  private lobby: LobbyView | null = null;
  private message: string | null = null;
  private toMenu: () => void = () => undefined;
  /** Fale are on screen: their messages may change it. */
  private active = false;
  private stopListening: (() => void) | null = null;
  private playing = false;
  /** The match is over: its summary is up. */
  private over: Extract<MatchEvent, { type: 'over' }> | null = null;
  /** The server's summary of the match that is over, when it has come. */
  private summary: MatchSummary | null = null;
  private nicks: string[] = [];
  /** The line is gone in a Mecz: trying to get back within the minute (§11.4). */
  private reconnecting = false;
  private readonly districts = new Map<string, District>();
  private readonly wheel: HTMLElement;
  private readonly wheelButton: HTMLButtonElement;
  private readonly hud: FaleHud;
  /** Her seat in the match, and what the server last showed. */
  private you = 0;
  private view: MatchView | null = null;
  private shop: ShopView | null = null;
  /** The NPC whose window is open, and what it showed, to redraw it only on a change. */
  private station: StationNpc | null = null;
  private shown = '';

  constructor(parts: FaleParts) {
    this.parts = parts;
    parts.pauseButton.addEventListener('click', () => {
      if (this.playing) this.showGameMenu();
    });
    this.hud = new FaleHud({
      onWheel: () => this.toggleWheel(),
      onMenu: () => this.showGameMenu(),
      onReady: () => this.connection.send({ type: 'ready' }),
      onPause: () => this.connection.send({ type: 'pause' }),
    });
    this.wheel = this.makeWheel();
    this.wheelButton = create('button', { type: 'button', className: 'corner fale-wheel-button', hidden: true }, '!');
    this.wheelButton.setAttribute('aria-label', 'Pingi i emotki');
    this.wheelButton.addEventListener('click', () => this.toggleWheel());
    document.body.append(this.wheel, this.wheelButton);
    window.addEventListener('keydown', ({ code, repeat }) => {
      if (!this.playing || this.parts.screens.current !== null || repeat) return;
      if (code === 'Escape') {
        if (!this.wheel.hidden) this.toggleWheel(false);
        else this.showGameMenu();
      } else if (actionOf(code) === 'wheel') {
        this.toggleWheel();
      } else if (/^Digit[1-9]$/.test(code)) {
        const signal = SIGNALS[Number(code.slice(5)) - 1];
        if (signal) this.signal(signal);
      }
    });
  }

  private makeWheel(): HTMLElement {
    const buttons = SIGNALS.map((signal, index) => {
      const text = signal.kind === 'ping' ? PINGS[signal.id] : EMOTES[signal.id];
      const node = create('button', { type: 'button', className: `fale-signal ${signal.kind}` }, create('kbd', {}, String(index + 1)), text);
      node.style.setProperty('--turn', `${(index / SIGNALS.length) * 360}deg`);
      node.addEventListener('click', () => this.signal(signal));
      return node;
    });
    const wheel = create('div', { className: 'fale-wheel', hidden: true }, ...buttons);
    wheel.setAttribute('role', 'menu');
    wheel.setAttribute('aria-label', 'Pingi i emotki');
    return wheel;
  }

  private toggleWheel(open = this.wheel.hidden): void {
    this.wheel.hidden = !open;
  }

  private signal(signal: Signal): void {
    this.connection.send({ type: 'signal', ...signal } as Parameters<FaleConnection['send']>[0]);
    this.toggleWheel(false);
  }

  /** `exit` goes back to the main menu. */
  async open(exit: () => void): Promise<void> {
    this.toMenu = exit;
    this.active = true;
    this.message = null;
    this.stopListening ??= this.connection.listen((message) => this.receive(message));
    this.showHome('Łączę z serwerem…');
    if (await this.connection.open()) {
      this.sendLook();
      this.show();
    }
    else this.showHome(this.connection.closed === 'update' ? 'Jest nowsza wersja gry. Odśwież stronę, żeby zagrać.' : 'Nie udało się połączyć z serwerem meczów.');
  }

  private exit(): void {
    this.active = false;
    this.toMenu();
  }

  private receive(message: FaleMessage): void {
    if (!this.active) return;
    switch (message.type) {
      case 'lobby':
        this.lobby = message.lobby;
        if (!this.playing) this.show();
        return;
      case 'left':
        this.lobby = null;
        this.message = LEFT[message.reason];
        if (this.playing) this.stopMatch();
        this.show();
        return;
      case 'welcome':
        this.reconnecting = false;
        void this.startMatch(message);
        return;
      case 'snapshot':
        this.view = message.view;
        this.shop = message.shop;
        this.refresh();
        return;
      case 'result':
        this.summary = message.summary;
        this.parts.onResult();
        if (this.over && this.parts.screens.current === 'fale-summary') this.showSummary();
        return;
      case 'error':
        this.message = LOBBY_ERRORS[message.code] ?? message.code;
        if (!this.playing) this.show();
        return;
      case 'closed':
        if (this.reconnecting) return;
        if (this.playing && !this.over) {
          void this.reconnect();
          return;
        }
        this.lobby = null;
        if (this.playing) this.stopMatch();
        this.showHome('Rozłączono z serwerem meczów.');
        return;
      default:
    }
  }

  /** The screen for where she is: the Poczekalnia, or the home screen. */
  private show(): void {
    const { screens } = this.parts;
    if (this.playing) return;
    if (!this.lobby) {
      this.showHome(this.message);
      return;
    }
    const lobby = this.lobby;
    const send = this.connection.send.bind(this.connection);
    const leave = (): void => {
      send({ type: 'leave' });
      this.lobby = null;
      this.showHome(null);
    };
    screens.show({
      id: 'fale-lobby',
      title: 'Poczekalnia',
      backdrop: 'menu',
      buttons: [],
      onBack: leave,
      view: lobbyView({
        lobby,
        message: this.message,
        onReady: (ready) => send({ type: 'lobbyReady', ready }),
        onStart: () => send({ type: 'start' }),
        onKick: (player) => send({ type: 'kick', player }),
        onPublic: (open) => send({ type: 'settings', public: open }),
        onDistrict: (district) => send({ type: 'settings', district }),
        onInvite: () => this.parts.friends.showInvites(lobby.code, () => this.show()),
        designs: this.parts.characters.characters.designs,
        chosen: this.parts.characters.characters.chosen,
        onLook: (index) => {
          const { characters } = this.parts;
          if (!characters.save({ ...characters.characters, chosen: index })) return;
          this.sendLook();
        },
        onLeave: leave,
      }),
    });
    this.message = null;
  }

  private showHome(message: string | null): void {
    const send = this.connection.send.bind(this.connection);
    const district = DISTRICTS[0]!;
    const { characters } = this.parts;
    const close = (): void => {
      if (this.lobby) send({ type: 'leave' });
      this.lobby = null;
      this.exit();
    };
    this.parts.screens.show({
      id: 'fale',
      title: 'Fale',
      backdrop: 'menu',
      buttons: [],
      onBack: close,
      view: homeView({
        message,
        district: {
          name: district.name,
          zones: this.districtOf(district.id).then(
            (loaded) => loaded.objects.flatMap((object) => (object.type === 'zone' ? [object.name] : [])),
            () => [],
          ),
        },
        record: this.parts.send<FaleStats>('GET', 'fale/stats').then((stats) => bestWave(stats) || null, () => null),
        look: characters.chosen,
        lookIndex: characters.characters.chosen,
        online: this.parts.friends.online(),
        onCreate: () => send({ type: 'create', district: district.id, public: false }),
        onJoin: (code) => send({ type: 'join', code }),
        onQuick: () => send({ type: 'quick', district: district.id }),
        onRanking: () => this.showRanking(),
        onCharacter: () => this.showCreator(),
        onFriends: () => this.parts.friends.show(() => this.show()),
        onClose: close,
      }),
    });
    this.message = null;
  }

  /** Straight into a Poczekalnia by its code: an invitation of a friend (§13). */
  async join(code: string, exit: () => void): Promise<void> {
    if (this.playing) return;
    if (!this.active) await this.open(exit);
    this.connection.send({ type: 'join', code });
  }

  /** In a Mecz now, or with its summary up. */
  get inMatch(): boolean {
    return this.playing;
  }

  private sendLook(): void {
    this.connection.send({ type: 'look', look: this.parts.characters.chosen });
  }

  private showCreator(): void {
    const { characters, screens } = this.parts;
    screens.show({
      id: 'fale-creator',
      title: 'Postać',
      backdrop: 'menu',
      buttons: [],
      onBack: () => this.show(),
      view: creatorView({
        characters: characters.characters,
        unlocked: this.parts.unlocked(),
        onSave: (changed) => {
          const saved = characters.save(changed);
          if (saved) this.sendLook();
          return saved;
        },
        onClose: () => this.show(),
      }),
    });
  }

  private showRanking(): void {
    this.parts.screens.show({
      id: 'fale-ranking',
      title: 'Ranking',
      backdrop: 'menu',
      buttons: [],
      onBack: () => this.show(),
      view: rankingView({ send: this.parts.send, nick: this.parts.nick, onClose: () => this.show() }),
    });
  }

  private async districtOf(id: string): Promise<District> {
    const known = this.districts.get(id);
    if (known) return known;
    const district = (await (await fetch(`districts/${id}.json`)).json()) as District;
    this.districts.set(id, district);
    return district;
  }

  /** Keeps the window of an NPC and the Pauza in step with the match. */
  private refresh(): void {
    const { screens } = this.parts;
    const view = this.view;
    const me = view?.players[this.you];
    if (!this.playing || this.over || !view || !me) return;
    const send = this.connection.send.bind(this.connection);
    if (view.pause) {
      const wait = BREAK_PAUSE.othersAfter - view.pause.elapsed;
      const canResume = view.pause.by === this.you || wait <= 0;
      const by = view.players[view.pause.by]?.nick ?? 'Ktoś';
      const spec = pauseScreen(by, canResume, wait, send);
      this.showOnce(JSON.stringify(spec.text) + canResume, () => screens.show(spec));
      return;
    }
    if (screens.current === 'fale-pause') {
      screens.hide();
      this.shown = '';
      this.parts.input.clear();
    }
    if (screens.current !== 'fale-shop' || !this.station) return;
    if (view.phase !== 'break' || !this.shop || me.state !== 'standing') {
      this.closeStation();
      return;
    }
    const npc = this.station;
    const shop = this.shop;
    this.showOnce(JSON.stringify([shop, me.brushes, me.garlic, me.hearts, me.onions]), () => screens.show(shopScreen(npc, shop, me, send, () => this.closeStation())));
  }

  /** Shows a screen again only when it changed, keeping the button in focus. */
  private showOnce(key: string, show: () => void): void {
    if (key === this.shown) return;
    const buttons = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('#screen button')];
    const focused = buttons().indexOf(document.activeElement as HTMLButtonElement);
    this.shown = key;
    show();
    if (focused >= 0) buttons()[focused]?.focus({ preventScroll: true });
  }

  private openStation(npc: StationNpc): void {
    if (this.parts.screens.current !== null) return;
    // Dadi sells at once, without a window (§7.1).
    if (npc === 'dadi') {
      this.connection.send({ type: 'buy', item: 'garlic' });
      return;
    }
    this.station = npc;
    this.shown = '';
    this.parts.input.clear();
    this.parts.screens.show({ id: 'fale-shop', title: '', buttons: [] });
    this.refresh();
  }

  private closeStation(): void {
    this.station = null;
    this.shown = '';
    if (this.parts.screens.current === 'fale-shop') this.parts.screens.hide();
    this.parts.input.clear();
  }

  private async startMatch(welcome: Extract<ServerMessage, { type: 'welcome' }>): Promise<void> {
    const { game, screens, touch, menuOnly, pauseButton, input } = this.parts;
    this.playing = true;
    this.over = null;
    this.summary = null;
    this.nicks = welcome.nicks;
    this.you = welcome.you;
    this.view = null;
    this.shop = null;
    this.station = null;
    this.shown = '';
    const district = await this.districtOf(welcome.district);
    if (!this.playing) return;
    const data: FaleSceneData = {
      connection: this.connection,
      welcome,
      district,
      onEvent: (event) => this.onEvent(event),
      settings: this.parts.settings,
      openStation: (npc) => this.openStation(npc),
      hud: this.hud,
      garlicPrice: () => (this.shop && !this.shop.noGarlic ? this.shop.garlic : null),
      districtName: districtName(district.id),
    };
    input.clear();
    game.scene.start('fale', data);
    screens.hide();
    menuOnly.hidden = true;
    touch.setVisible(true);
    touch.setDashVisible(false);
    touch.setInteractVisible(true);
    // The HUD has its own buttons for the menu and the Pingi.
    pauseButton.hidden = true;
    this.wheelButton.hidden = true;
    this.hud.setVisible(true);
  }

  /** The server keeps her place for a minute; it sends the match again once she is back (§11.4). */
  private async reconnect(): Promise<void> {
    this.reconnecting = true;
    const until = Date.now() + DISCONNECT.back;
    const quit = (): void => {
      this.reconnecting = false;
      this.connection.send({ type: 'leave' });
      this.lobby = null;
      this.stopMatch();
      this.exit();
    };
    this.parts.screens.show({
      id: 'fale-reconnect',
      title: 'Rozłączono',
      text: ['Łączę ponownie… Drużyna czeka na ciebie do minuty.'],
      backdrop: 'dim',
      onBack: quit,
      buttons: [{ label: 'Opuść mecz', onSelect: quit }],
    });
    const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    while (this.reconnecting && Date.now() < until) {
      if (await this.connection.open()) {
        // Her seat comes back with a welcome; without one the match is gone.
        await wait(2000);
        break;
      }
      await wait(2000);
    }
    if (!this.reconnecting) return;
    this.reconnecting = false;
    this.lobby = null;
    if (this.playing) this.stopMatch();
    this.showHome('Mecz toczy się dalej bez ciebie albo już się skończył.');
  }

  private stopMatch(): void {
    const { game, touch, pauseButton } = this.parts;
    this.playing = false;
    game.scene.stop('fale');
    touch.setVisible(false);
    touch.setActionVisible('swap', false);
    touch.setActionVisible('vanish', false);
    pauseButton.hidden = true;
    this.wheelButton.hidden = true;
    this.hud.setVisible(false);
    this.toggleWheel(false);
  }

  private onEvent(event: MatchEvent): void {
    if (event.type === 'over') {
      this.over = event;
      // A moment to see the Dzielnica go grey.
      setTimeout(() => this.showSummary(), 1500);
    }
  }

  /** §1.1: what the team got, and, once the server has saved it, where it stands. */
  private showSummary(): void {
    const result = this.over;
    if (!this.playing || !result) return;
    const again = (): void => {
      this.stopMatch();
      this.show();
    };
    const menu = (): void => {
      this.connection.send({ type: 'leave' });
      this.lobby = null;
      this.stopMatch();
      this.exit();
    };
    this.parts.screens.show({
      id: 'fale-summary',
      title: 'Koniec meczu',
      backdrop: 'dim',
      buttons: [],
      onBack: again,
      view: summaryView({ ...result, nicks: this.nicks, summary: this.summary, you: this.you, onAgain: again, onMenu: menu, onFriend: (tag) => this.parts.friends.add(tag) }),
    });
  }

  /** Over the game, which goes on (§10): back to it, or out of the match. */
  private showGameMenu(): void {
    if (!this.playing) return;
    const { screens } = this.parts;
    const back = (): void => screens.hide();
    const quit = (): void => {
      this.connection.send({ type: 'leave' });
      this.lobby = null;
      this.stopMatch();
      this.exit();
    };
    const inBreak = this.view?.phase === 'break';
    const pause = (): void => {
      screens.hide();
      this.connection.send({ type: 'pause' });
    };
    screens.show({
      id: 'fale-menu',
      title: 'Mecz trwa',
      text: [inBreak ? 'W Przerwie możesz raz zatrzymać grę dla wszystkich.' : 'Mecz toczy się dalej, gdy to menu jest otwarte.'],
      backdrop: 'dim',
      onBack: back,
      buttons: [
        { label: 'Wróć do gry', onSelect: back },
        ...(inBreak ? [{ label: 'Pauza', hint: 'Raz na Przerwę, najwyżej 2 min.', onSelect: pause }] : []),
        { label: 'Opuść mecz', onSelect: quit },
      ],
    });
  }
}

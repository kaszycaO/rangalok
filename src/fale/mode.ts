import type Phaser from 'phaser';
import type { InputState } from '../core/input';
import type { Settings } from '../core/settings';
import { EMOTES, PINGS, type Signal } from '../sim/signals';
import type { District } from '../district/types';
import type { MatchEvent } from '../sim/match';
import type { LobbyView, MatchView, ServerMessage } from '../sim/protocol';
import { create } from '../ui/dom';
import { button, dialog } from '../ui/menu/kit';
import type { Screens } from '../ui/screens';
import type { TouchControls } from '../ui/touchControls';
import { FaleConnection, type FaleMessage } from './connection';
import type { FaleSceneData } from './FaleScene';
import { DISTRICTS, homeView, LOBBY_ERRORS, lobbyView } from './screens';

export interface FaleParts {
  game: Phaser.Game;
  screens: Screens;
  input: InputState;
  touch: TouchControls;
  menuOnly: HTMLElement;
  pauseButton: HTMLElement;
  settings: Settings;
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
  private over = false;
  private readonly districts = new Map<string, District>();
  private readonly wheel: HTMLElement;
  private readonly wheelButton: HTMLButtonElement;

  constructor(parts: FaleParts) {
    this.parts = parts;
    parts.pauseButton.addEventListener('click', () => {
      if (this.playing) this.showGameMenu();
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
      } else if (code === 'KeyQ') {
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
    if (await this.connection.open()) this.show();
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
        void this.startMatch(message);
        return;
      case 'error':
        this.message = LOBBY_ERRORS[message.code] ?? message.code;
        if (!this.playing) this.show();
        return;
      case 'closed':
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
        onInvite: null,
        onLeave: leave,
      }),
    });
    this.message = null;
  }

  private showHome(message: string | null): void {
    const send = this.connection.send.bind(this.connection);
    const district = DISTRICTS[0]!.id;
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
        onCreate: () => send({ type: 'create', district, public: false }),
        onJoin: (code) => send({ type: 'join', code }),
        onQuick: () => send({ type: 'quick', district }),
        onRanking: null,
        onCharacter: null,
        onClose: close,
      }),
    });
    this.message = null;
  }

  private async districtOf(id: string): Promise<District> {
    const known = this.districts.get(id);
    if (known) return known;
    const district = (await (await fetch(`districts/${id}.json`)).json()) as District;
    this.districts.set(id, district);
    return district;
  }

  private async startMatch(welcome: Extract<ServerMessage, { type: 'welcome' }>): Promise<void> {
    const { game, screens, touch, menuOnly, pauseButton, input } = this.parts;
    this.playing = true;
    this.over = false;
    const district = await this.districtOf(welcome.district);
    if (!this.playing) return;
    const data: FaleSceneData = { connection: this.connection, welcome, district, onEvent: (event, view) => this.onEvent(event, view), settings: this.parts.settings };
    input.clear();
    game.scene.start('fale', data);
    screens.hide();
    menuOnly.hidden = true;
    touch.setVisible(true);
    touch.setDashVisible(false);
    touch.setInteractVisible(true);
    pauseButton.hidden = false;
    this.wheelButton.hidden = false;
  }

  private stopMatch(): void {
    const { game, touch, pauseButton } = this.parts;
    this.playing = false;
    game.scene.stop('fale');
    touch.setVisible(false);
    pauseButton.hidden = true;
    this.wheelButton.hidden = true;
    this.toggleWheel(false);
  }

  private onEvent(event: MatchEvent, view: MatchView): void {
    if (event.type === 'over') {
      this.over = true;
      // A moment to see the Dzielnica go grey.
      setTimeout(() => this.showSummary(event, view), 1500);
    }
  }

  /** §1.1, the first part: what the team got; the rest comes with the Ranking. */
  private showSummary(result: Extract<MatchEvent, { type: 'over' }>, view: MatchView): void {
    if (!this.playing || !this.over) return;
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
    const seconds = Math.round(result.time / 1000);
    const rows = view.players.map((player) => create('li', {}, create('b', {}, player.nick), create('span', {}, `Pędzle ${player.brushes}`)));
    this.parts.screens.show({
      id: 'fale-summary',
      title: 'Koniec meczu',
      backdrop: 'dim',
      buttons: [],
      onBack: again,
      view: dialog(
        'Koniec meczu',
        again,
        'fale-summary small',
        create('p', { className: 'lead' }, `Pokonane Fale: ${result.wave} · Punkty: ${result.points} · Czas: ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`),
        create('ul', { className: 'fale-team' }, ...rows),
        create('div', { className: 'ui-actions' }, button('Menu', { onClick: menu }), button('Zagraj ponownie', { kind: 'main', icon: 'next', iconAfter: true, onClick: again })),
      ),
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
    screens.show({
      id: 'fale-menu',
      title: 'Mecz trwa',
      text: ['Mecz toczy się dalej, gdy to menu jest otwarte.'],
      backdrop: 'dim',
      onBack: back,
      buttons: [
        { label: 'Wróć do gry', onSelect: back },
        { label: 'Opuść mecz', onSelect: quit },
      ],
    });
  }
}

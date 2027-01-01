import type { Tie } from '../sim/friends';
import type Phaser from 'phaser';
import type { InputState } from '../core/input';
import type { Settings } from '../core/settings';
import type { District, StationNpc } from '../district/types';
import { BREAK_PAUSE, DISCONNECT, FALE_MUSIC } from '../config/gameplay';
import type { SoundKey } from '../config/sounds';
import { DEFAULT_CLASS, type ClassId, type EarnedClass } from '../sim/classes';
import type { Look } from '../sim/looks';
import type { MatchEvent } from '../sim/match';
import type { RunStats } from '../sim/expedition/records';
import type { ClientMessage, LobbyView, MatchView, ServerMessage, ShopView } from '../sim/protocol';
import type { Screens } from '../ui/screens';
import type { TouchControls } from '../ui/touchControls';
import { FaleConnection, type FaleMessage } from './connection';
import type { FaleSceneData } from './FaleScene';
import { DISTRICTS, districtName, gamesView, homeView, LOBBY_ERRORS, lobbyView, placesView } from './screens';
import { FaleHud } from './hud';
import { SignalWheel } from './wheel';
import type { TeamHud } from './teamHud';
import { EXPEDITION_PLACE } from '../sim/expedition/result';
import { falePhrase } from '../sim/meals';
import { RunMode } from '../wyprawa/RunMode';
import { actionOf } from '../core/keys';
import { REEL } from './reel';
import { drawnOf, gameMenuScreen, pauseScreen, setBreakClock, shopScreen, spinning, type Drawn } from './shopScreens';
import { ownBest, rankingView, summaryView, topLines } from './rankingScreens';
import { creatorView } from './creatorScreen';
import { classView } from './classScreen';
import type { CharacterStore } from './characters';
import { collectionView } from './collectionScreen';
import { skinShopView } from './skinShop';
import type { LootId } from '../sim/expedition/finds';
import { playableWheel } from '../sim/signals';
import type { Drawn as DrawnPrize, Wallet } from '../sim/skins';
import type { ReadyId } from '../sim/looks';
import type { Send } from '../account/api';
import type { FaleStats, MatchSummary } from '../sim/ranking';
import { bestWave } from './rewards';
import type { Award } from '../ui/awards';
import { create } from '../ui/dom';
import { icon } from '../ui/menu/kit';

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
    showInvites: (code: string, back: () => void, behind: HTMLElement) => void;
    add: (tag: string) => Promise<string>;
    /** What each player is to her, null when it cannot be known. */
    ties: () => Promise<((tag: string) => Tie) | null>;
    show: (back: () => void) => void;
    /** Friends online now, null when it cannot be known. */
    online: () => Promise<number | null>;
  };
  unlocked: () => ReadonlySet<ReadyId>;
  /** The result is saved: Osiągnięcia and Kamienie milowe may be due (§15). */
  onResult: () => void;
  audio: {
    play: (key: SoundKey) => void;
    /** A track by its theme; one without its own plays the main one. */
    music: (theme: string) => void;
    musicLevel: (level: number, seconds?: number) => void;
  };
}

/** Windows and screens over the Poczekalnia: news of it must not close them under her finger. */
const OVER_LOBBY = ['friends-invite', 'fale-class', 'fale-place', 'fale-creator', 'fale-shop-skins', 'fale-collection'];

/** The list of public games is asked for this often, in ms. */
const GAMES_EVERY = 3000;

const LEFT: Record<Extract<ServerMessage, { type: 'left' }>['reason'], string | null> = {
  kicked: 'Host wyrzucił cię z Poczekalni.',
  elsewhere: 'Fale są otwarte w innej karcie.',
  left: null,
};

/** Fale and Wyprawa from the menu (§12): the home screen, the Poczekalnia, the Mecz and back. */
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
  private awarded: Award[] = [];
  private nicks: string[] = [];
  /** The line is gone in a Mecz: trying to get back within the minute (§11.4). */
  private reconnecting = false;
  /** Counts the ways back to the server, so one given up stops by itself. */
  private turn = 0;
  /** What `team` changes: the scene reads her figure and nick from it. */
  private welcome: Extract<ServerMessage, { type: 'welcome' }> | null = null;
  /** The list of public games, while it is on screen. */
  private games: ReturnType<typeof gamesView> | null = null;
  /** Asked of the server and not answered yet: a line lost meanwhile asks again. */
  private asked: ClientMessage | null = null;
  /** `asked` is the Poczekalnia she was in, not a code she typed. */
  private returning = false;
  /** The Poczekalnia she has left: one kept for a minimised phone must not take her back. */
  private leftCode: string | null = null;
  /** performance.now() of the last news of a Poczekalnia. */
  private lobbyAt = 0;
  /** Watches the line in a Mecz: a phone that changed networks may never hear its old socket close. */
  private watchdog: ReturnType<typeof setInterval> | undefined;
  /** Hidden, the page hears late: back in view it gets the time to catch up before the line counts as dead. */
  private shownAt = 0;
  private readonly districts = new Map<string, District>();
  /** The Dzielnica of the start screen, and whether it is a Wyprawa: what Utwórz and a quick match ask for. */
  private homeDistrict = DISTRICTS[0]!.id;
  private homeRun = false;
  private readonly wheel: SignalWheel;
  private readonly hud: FaleHud;
  /** The other mode: once a Wyprawa has started, everything in the game is its own. */
  private readonly run: RunMode;
  private inRun = false;
  /** Her seat in the match, and what the server last showed. */
  private you = 0;
  private view: MatchView | null = null;
  private shop: ShopView | null = null;
  private districtTitle = '';
  private looks: readonly Look[] = [];
  /** Klasy of her account (§17.4); null until the API has told. */
  private earned: readonly EarnedClass[] | null = null;
  /** Her Kromki chleba and Skiny (§20), as the API last told; null until then. */
  private wallet: Wallet | null = null;
  /** The NPC whose window is open, and what it showed, to redraw it only on a change. */
  private station: StationNpc | null = null;
  private shown = '';
  /** Her last Los z płótna or Posiłek while the window it came from is open: shown there until it closes. */
  private drawn: Drawn | null = null;
  private reelTimer: ReturnType<typeof setTimeout> | undefined;
  /** How loud the music was last asked to be in the match. */
  private musicLevel = 0;

  constructor(parts: FaleParts) {
    this.parts = parts;
    document.addEventListener('visibilitychange', () => this.visibility());
    parts.pauseButton.addEventListener('click', () => {
      if (this.playing) this.showGameMenu();
    });
    this.hud = new FaleHud({
      onWheel: (thumb) => (thumb ? this.wheel.open('pointer', thumb) : this.wheel.toggle()),
      onMenu: () => this.showGameMenu(),
      onReady: () => this.connection.send({ type: 'ready' }),
      onPause: () => this.connection.send({ type: 'pause' }),
    });
    this.run = new RunMode({
      fale: parts,
      connection: this.connection,
      hud: { onWheel: (thumb) => (thumb ? this.wheel.open('pointer', thumb) : this.wheel.toggle()), onMenu: () => this.showGameMenu() },
      again: () => {
        this.stopMatch();
        this.show();
      },
      leave: () => this.quit(),
      onSummary: () => this.showAwarded(),
    });
    this.wheel = new SignalWheel(
      (signal) => this.connection.send({ type: 'signal', ...signal } as Parameters<FaleConnection['send']>[0]),
      (text) => this.shownHud.toast(text, 'bad'),
    );
    window.addEventListener('keydown', ({ code, repeat }) => {
      if (!this.playing || this.parts.screens.current !== null || repeat) return;
      if (code === 'Escape') {
        if (this.wheel.isOpen) this.wheel.close();
        else this.showGameMenu();
      } else if (actionOf(code) === 'wheel') {
        if (this.wheel.isOpen) this.wheel.close();
        else this.wheel.open('key');
      } else if (/^Digit[1-9]$/.test(code)) {
        this.wheel.fire(Number(code.slice(5)) - 1);
      }
    });
    window.addEventListener('keyup', ({ code }) => {
      if (actionOf(code) === 'wheel') this.wheel.keyUp();
    });
  }

  /** `exit` goes back to the main menu. */
  async open(exit: () => void): Promise<void> {
    this.toMenu = exit;
    this.active = true;
    this.message = null;
    this.stopListening ??= this.connection.listen((message) => this.receive(message));
    this.showHome('Łączę z serwerem…');
    await this.comeBack(true);
  }

  /** Asks for a Poczekalnia, now or as soon as there is a line. */
  private ask(message: ClientMessage): void {
    this.asked = message;
    this.returning = false;
    this.leftCode = null;
    if (this.connection.connected && !this.reconnecting) this.connection.send(message);
    else void this.comeBack();
  }

  private leaveLobby(): void {
    this.connection.send({ type: 'leave' });
    this.leftCode = this.lobby?.code ?? this.leftCode;
    this.lobby = null;
    this.asked = null;
  }

  private get shownHud(): TeamHud {
    return this.inRun ? this.run.hud : this.hud;
  }

  /** News of an Osiągnięcie or a reward in a match: among its news while it goes on, among the rewards of its summary after. */
  award(award: Award): boolean {
    if (!this.playing) return false;
    if (this.finished) {
      this.awarded.push(award);
      this.showAwarded();
    } else (this.inRun ? this.run.hud : this.hud).toast(`${award.label}: ${award.title}`, 'info');
    return true;
  }

  /** What came after the match, added to the rewards on its summary; also called when the summary is drawn anew. */
  showAwarded(): void {
    const list = document.querySelector('#screen .run-reward-list, #screen .fale-rewards');
    if (!list) return;
    list.querySelector('.fale-reward-none')?.remove();
    for (const old of list.querySelectorAll('.awarded')) old.remove();
    const note = list.querySelector('.fale-reward-note');
    for (const { label, title } of this.awarded) {
      const node = create('div', { className: 'fale-reward awarded' }, icon('trophy', 24), create('span', {}, create('small', {}, label.toUpperCase()), create('b', {}, title)));
      if (note) note.before(node);
      else list.append(node);
    }
  }

  /** The Mecz or the Wyprawa is over: its summary is up, or about to be. */
  private get finished(): boolean {
    return this.inRun ? this.run.over : this.over !== null;
  }

  /** Out of the match for good, to the main menu. */
  private quit(): void {
    this.leaveLobby();
    this.stopMatch();
    this.exit();
  }

  private exit(): void {
    this.active = false;
    this.asked = null;
    this.turn++;
    this.reconnecting = false;
    this.toMenu();
  }

  private receive(message: FaleMessage): void {
    if (!this.active) return;
    switch (message.type) {
      case 'lobby':
        if (message.lobby.code === this.leftCode) {
          if (!this.lobby && !this.asked) this.connection.send({ type: 'leave' });
          return;
        }
        this.asked = null;
        this.lobbyAt = performance.now();
        this.lobby = message.lobby;
        this.homeRun = message.lobby.district === EXPEDITION_PLACE;
        if (DISTRICTS.some(({ id }) => id === message.lobby.district)) this.homeDistrict = message.lobby.district;
        if (!this.playing && !OVER_LOBBY.includes(this.parts.screens.current ?? '')) this.show();
        else if (!this.playing) this.parts.screens.redrawBehind(this.lobbyPage(message.lobby));
        return;
      case 'left':
        this.lobby = null;
        this.asked = null;
        this.message = LEFT[message.reason];
        if (this.playing) this.stopMatch();
        this.show();
        return;
      case 'welcome':
        this.reconnecting = false;
        if (message.district === EXPEDITION_PLACE) this.startRun(message);
        else void this.startMatch(message);
        this.watch();
        return;
      case 'team':
        this.nicks = message.nicks;
        this.looks = message.looks;
        if (this.welcome) Object.assign(this.welcome, { nicks: message.nicks, looks: message.looks });
        this.run.team(message.nicks, message.looks);
        return;
      case 'games':
        if (this.parts.screens.current === 'fale-games') this.games?.update(message.games);
        return;
      case 'snapshot':
        this.view = message.view;
        this.shop = message.shop;
        this.refresh();
        this.music();
        return;
      case 'run':
        if (this.inRun) this.run.receive(message);
        return;
      case 'runResult':
        this.parts.onResult();
        if (this.inRun) this.run.result(message.summary);
        return;
      case 'aborted':
        // The Poczekalnia, as it is now, comes right after it.
        this.message = 'Mecz przerwał błąd serwera. Wynik nie został zapisany.';
        if (this.playing) this.stopMatch();
        this.show();
        return;
      case 'result':
        this.summary = message.summary;
        this.parts.onResult();
        if (this.over && this.parts.screens.current === 'fale-summary') this.showSummary();
        return;
      case 'error':
        this.message = this.returning && this.asked && message.code === 'no-lobby' ? 'Tej Poczekalni już nie ma. Możesz utworzyć nową.' : LOBBY_ERRORS[message.code] ?? message.code;
        this.asked = null;
        // The server plays her as the one before; the remembered one is not hers.
        if (message.code === 'no-class') this.rememberClass(DEFAULT_CLASS);
        if (!this.playing) this.show();
        return;
      case 'closed':
        if (!this.reconnecting && this.connection.closed !== 'update') this.lost();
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
    const leave = (): void => {
      this.leaveLobby();
      this.showHome(null);
    };
    screens.show({
      id: 'fale-lobby',
      title: 'Poczekalnia',
      backdrop: 'menu',
      buttons: [],
      onBack: leave,
      view: this.lobbyPage(lobby, leave),
    });
    this.message = null;
  }

  private lobbyPage(lobby: LobbyView, leave: () => void = () => undefined): HTMLElement {
    const send = this.connection.send.bind(this.connection);
    return lobbyView({
        lobby,
        message: this.message,
        onReady: (ready) => send({ type: 'lobbyReady', ready }),
        onStart: () => send({ type: 'start' }),
        onKick: (player) => send({ type: 'kick', player }),
        onPublic: (open) => send({ type: 'settings', public: open }),
        onDistrict: (district) => send({ type: 'settings', district }),
        lastDistrict: this.homeDistrict,
        onPlaces: () => this.showPlaces(),
        onInvite: () => this.parts.friends.showInvites(lobby.code, () => this.show(), this.lobbyPage(lobby)),
        onCharacter: () => this.showCreator(),
        onClass: () => this.showClasses(),
        onLeave: leave,
        record: this.bestIn(lobby.district, lobby.members.length),
      });
  }

  /** Her best in a place with as many players, asked once: the Poczekalnia is drawn again with every change in it. */
  private bestIn(district: string, players: number): Promise<string | null> {
    const key = `${district} ${players}`;
    const known = this.bests.get(key);
    if (known) return known;
    const asked = ownBest(this.parts.send, district, players).then((best) => best && `Twój rekord${players === 1 ? ' solo' : ` w ${players} os.`}: ${best}`, () => null);
    this.bests.set(key, asked);
    return asked;
  }

  private showHome(message: string | null): void {
    const { characters } = this.parts;
    const close = (): void => {
      if (this.lobby) this.leaveLobby();
      this.exit();
    };
    this.parts.screens.show({
      id: 'fale',
      title: 'Multiplayer',
      backdrop: 'menu',
      buttons: [],
      onBack: close,
      view: homeView({
        message,
        record: (this.homeRun ? this.parts.send<RunStats>('GET', 'wyprawa/stats').then(({ farthest }) => farthest || null) : this.stats().then((stats) => bestWave(stats) || null)).catch(() => null),
        look: characters.chosen,
        classId: characters.characters.classId,
        nick: this.parts.nick,
        online: this.parts.friends.online(),
        bread: this.loadWallet().then(({ bread }) => bread, () => null),
        onShop: () => this.showSkinShop(),
        onCollection: () => this.showCollection(),
        run: this.homeRun,
        // A phone has no room for it, and does not ask.
        top: {
          title: this.homeRun ? 'WYPRAWA · SOLO' : `FALE · ${districtName(this.homeDistrict).toUpperCase()} · SOLO`,
          lines: matchMedia('(max-height: 500px)').matches ? Promise.resolve([]) : topLines(this.parts.send, this.homeRun, this.homeDistrict, this.parts.nick).catch(() => null),
        },
        onMode: (run) => {
          if (run === this.homeRun) return;
          this.homeRun = run;
          this.showHome(message);
        },
        onCreate: () => this.ask({ type: 'create', district: this.homeRun ? EXPEDITION_PLACE : this.homeDistrict, public: false }),
        onJoin: (code) => this.ask({ type: 'join', code }),
        onQuick: () => this.ask({ type: 'quick', district: this.homeRun ? EXPEDITION_PLACE : this.homeDistrict }),
        onGames: () => this.showGames(),
        onRanking: () => this.showRanking(),
        onCharacter: () => this.showCreator(),
        onFriends: () => this.parts.friends.show(() => this.show()),
        onClose: close,
      }),
    });
    this.message = null;
  }

  /** Straight into a Poczekalnia by its code: an invitation of a friend (§13). */
  join(code: string, exit: () => void): void {
    if (this.playing) return;
    if (!this.active) void this.open(exit);
    this.ask({ type: 'join', code });
  }

  /** In a Mecz now, or with its summary up. */
  get inMatch(): boolean {
    return this.playing;
  }

  private sendLook(): void {
    this.connection.send({ type: 'look', look: this.parts.characters.chosen });
  }

  /** What the server forgets with the connection: her Postać and her Klasa. */
  private introduce(): void {
    this.sendLook();
    this.connection.send({ type: 'class', classId: this.parts.characters.characters.classId });
  }

  private readonly bests = new Map<string, Promise<string | null>>();

  private rememberClass(classId: ClassId): boolean {
    const { characters } = this.parts;
    return characters.save({ ...characters.characters, classId });
  }

  private async stats(): Promise<FaleStats> {
    const stats = await this.parts.send<FaleStats>('GET', 'fale/stats');
    this.earned = stats.classes;
    return stats;
  }

  /** The window of Klasy (§17.5), drawn again once the API has told which she has. */
  private showClasses(): void {
    const draw = (message: string | null): void => {
      const { lobby } = this;
      if (!lobby) return;
      const close = (): void => this.show();
      this.parts.screens.show({
        id: 'fale-class',
        title: 'Klasa',
        behind: this.lobbyPage(lobby),
        backdrop: 'menu',
        buttons: [],
        onBack: close,
        view: classView({
          chosen: lobby.members[lobby.you]?.classId ?? DEFAULT_CLASS,
          earned: this.earned,
          expedition: lobby.district === EXPEDITION_PLACE,
          message,
          onChoose: (classId) => {
            this.rememberClass(classId);
            this.connection.send({ type: 'class', classId });
            close();
          },
          onClose: close,
        }),
      });
    };
    const before = JSON.stringify(this.earned);
    draw(null);
    const again = (message: string | null): void => {
      if (this.parts.screens.current === 'fale-class') draw(message);
    };
    void this.stats().then(
      () => {
        if (JSON.stringify(this.earned) !== before) again(null);
      },
      () => again('Nie udało się sprawdzić, które Klasy masz na koncie.'),
    );
  }

  /** Where to play, over the Poczekalnia of a phone. */
  /** The public games (§12.3), asked for anew while the list is on screen. */
  private showGames(): void {
    const close = (): void => this.show();
    const games = gamesView({
      onJoin: (code) => this.ask({ type: 'join', code }),
      onCreate: () => this.ask({ type: 'create', district: this.homeRun ? EXPEDITION_PLACE : this.homeDistrict, public: true }),
      onBack: close,
    });
    this.games = games;
    this.parts.screens.show({ id: 'fale-games', title: 'Lista gier', backdrop: 'menu', buttons: [], onBack: close, view: games.view });
    const ask = (): void => {
      if (this.games !== games || this.parts.screens.current !== 'fale-games') {
        clearInterval(timer);
        return;
      }
      if (this.connection.connected && !document.hidden) this.connection.send({ type: 'games' });
    };
    const timer = setInterval(ask, GAMES_EVERY);
    ask();
  }

  private showPlaces(): void {
    const { lobby } = this;
    if (!lobby) return;
    const close = (): void => this.show();
    this.parts.screens.show({
      id: 'fale-place',
      title: 'Gdzie gracie?',
      behind: this.lobbyPage(lobby),
      backdrop: 'menu',
      buttons: [],
      onBack: close,
      view: placesView(
        lobby.district,
        (district) => {
          if (district !== lobby.district) this.connection.send({ type: 'settings', district });
          close();
        },
        close,
      ),
    });
  }

  private async loadWallet(): Promise<Wallet> {
    this.wallet = await this.parts.send<Wallet>('GET', 'skins');
    this.fillWheel();
    return this.wallet;
  }

  /** The Emotki she has picked, of those she has (§9). */
  private fillWheel(): void {
    this.wheel.setEmotes(playableWheel(this.parts.characters.characters.wheel, this.wallet?.emotes ?? []));
  }

  /** Every Znalezisko she has had in a Wyprawa. */
  private showCollection(): void {
    const close = (): void => this.show();
    this.parts.screens.show({
      id: 'fale-collection',
      title: 'Kolekcja',
      backdrop: 'menu',
      buttons: [],
      onBack: close,
      view: collectionView({ load: async () => (await this.parts.send<{ found: LootId[] }>('GET', 'wyprawa/collection')).found, onClose: close }),
    });
  }

  /** The Sklep Multiplayer (§20). */
  private showSkinShop(at?: ReadyId): void {
    const { send, audio } = this.parts;
    const close = (): void => this.show();
    this.parts.screens.show({
      id: 'fale-shop-skins',
      title: 'Sklep',
      backdrop: 'menu',
      buttons: [],
      onBack: close,
      view: skinShopView({
        ...(at ? { at } : {}),
        load: () => this.loadWallet(),
        buy: async (id) => (this.wallet = await send<Wallet>('POST', 'skins/buy', { id })),
        draw: async () => {
          const result = await send<{ wallet: Wallet; drawn: DrawnPrize }>('POST', 'skins/draw', {});
          this.wallet = result.wallet;
          return result;
        },
        onWear: (id) => this.showCreator(id),
        onWheel: () => this.showCreator('emotes'),
        onSound: (what) => audio.play(what === 'tick' ? 'button' : what === 'won' ? 'bloom' : 'page'),
        onClose: close,
      }),
    });
  }

  /** The creator, with a Skin from the Sklep tried on, or at the Emotki of the wheel. Her Skiny are asked for first, once. */
  private showCreator(at?: ReadyId | 'emotes'): void {
    if (this.wallet) return this.openCreator(at);
    const from = this.parts.screens.current;
    const open = (): void => {
      if (this.parts.screens.current === from) this.openCreator(at);
    };
    void this.loadWallet().then(open, open);
  }

  private openCreator(at?: ReadyId | 'emotes'): void {
    const { characters, screens } = this.parts;
    const creator = creatorView({
        characters: characters.characters,
        unlocked: new Set([...this.parts.unlocked(), ...(this.wallet?.skins ?? [])]),
        emotes: this.wallet?.emotes ?? [],
        ...(at ? { at } : {}),
        onSave: (changed) => {
          const saved = characters.save(changed);
          if (saved) {
            this.sendLook();
            this.fillWheel();
          }
          return saved;
        },
        onShop: (id) => this.showSkinShop(id),
        onClose: () => this.show(),
      });
    screens.show({ id: 'fale-creator', title: 'Postać', backdrop: 'menu', buttons: [], onBack: creator.back, view: creator.view });
  }

  private showRanking(): void {
    this.parts.screens.show({
      id: 'fale-ranking',
      title: 'Ranking',
      backdrop: 'menu',
      buttons: [],
      onBack: () => this.show(),
      view: rankingView({ send: this.parts.send, nick: this.parts.nick, wyprawa: this.homeRun, district: this.homeDistrict, onClose: () => this.show() }),
    });
  }

  private async districtOf(id: string): Promise<District> {
    const known = this.districts.get(id);
    if (known) return known;
    const district = (await (await fetch(`districts/${id}.json`)).json()) as District;
    this.districts.set(id, district);
    return district;
  }

  /** Music only to shop by in a Przerwa, quieter as it ends: silence means the Fala has begun. */
  private music(): void {
    const view = this.view;
    if (!this.playing || !view) return;
    const level = view.phase === 'break' && !this.over ? Math.min(1, Math.max(0, view.phaseLeft / FALE_MUSIC.fade)) : 0;
    const jump = Math.abs(level - this.musicLevel);
    this.musicLevel = level;
    this.parts.audio.musicLevel(level, jump < 0.2 ? 0.3 : level > 0 ? FALE_MUSIC.in : FALE_MUSIC.out);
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
      const key = JSON.stringify([by, canResume, Math.ceil(wait / 1000), Math.ceil((BREAK_PAUSE.longest - view.pause.elapsed) / 1000)]);
      this.showOnce(key, () => screens.show(pauseScreen(by, canResume, wait, view.pause!.elapsed, BREAK_PAUSE.longest, send)));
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
    const drawn = this.drawn;
    const rolling = drawn !== null && spinning(drawn);
    const reel = { onTick: () => this.parts.audio.play('button'), onSkip: () => this.skipReel() };
    this.showOnce(JSON.stringify([shop, me.brushes, me.garlic, me.hearts, me.onions, me.upgrades, me.meals, drawn?.event, rolling]), () =>
      screens.show(shopScreen(npc, shop, me, view.phaseLeft, send, () => this.closeStation(), drawn, reel)),
    );
    // The card turns over once, when the reel has stopped; later redraws show it still.
    if (drawn && !rolling) drawn.fresh = false;
    setBreakClock(view.phaseLeft);
  }

  /** The reel stops at once on what she got. */
  private skipReel(): void {
    if (!this.drawn || !spinning(this.drawn)) return;
    this.drawn.at = performance.now() - REEL.time;
    this.reelEnded(this.drawn);
  }

  /** The reel has stopped: what she got, heard and said, once. */
  private reelEnded(drawn: Drawn): void {
    clearTimeout(this.reelTimer);
    if (this.drawn === drawn) {
      this.shown = '';
      this.refresh();
    }
    this.announceDraw(drawn.event);
  }

  /** The sound and the news of a Los z płótna (§7.9) or a Posiłek (§19). */
  private announceDraw(event: Drawn['event']): void {
    if (event.type === 'meal') {
      this.parts.audio.play('bloom');
      this.hud.toast(`${event.name} na ${falePhrase(event.waves)}`, 'good', `meal-${event.id}`);
      return;
    }
    this.parts.audio.play(event.result === 'upgrade' ? 'bloom' : event.result === 'junk' ? 'shutter' : 'page');
    this.hud.toast(event.result === 'blank' ? 'Puste płótno…' : `Z płótna: ${event.name}`, event.result === 'upgrade' ? 'good' : 'plain', 'brush');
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
    this.drawn = null;
    this.shown = '';
    this.parts.input.clear();
    this.parts.screens.show({ id: 'fale-shop', title: '', buttons: [] });
    this.refresh();
  }

  private closeStation(): void {
    this.station = null;
    this.drawn = null;
    this.shown = '';
    if (this.parts.screens.current === 'fale-shop') this.parts.screens.hide();
    this.parts.input.clear();
  }

  private async startMatch(welcome: Extract<ServerMessage, { type: 'welcome' }>): Promise<void> {
    const { game } = this.parts;
    this.leaveRun();
    this.playing = true;
    this.over = null;
    this.summary = null;
    this.awarded = [];
    this.welcome = welcome;
    this.nicks = welcome.nicks;
    this.looks = welcome.looks;
    this.you = welcome.you;
    this.view = null;
    this.shop = null;
    this.station = null;
    this.shown = '';
    const district = await this.districtOf(welcome.district);
    this.districtTitle = districtName(district.id);
    if (!this.playing) return;
    // No music in the match until the first Przerwa; the Dzielnica's own track waits under it.
    this.musicLevel = 0;
    this.parts.audio.musicLevel(0, FALE_MUSIC.out);
    this.parts.audio.music(district.id);
    const data: FaleSceneData = {
      connection: this.connection,
      welcome,
      district,
      onEvent: (event) => this.onEvent(event),
      settings: this.parts.settings,
      openStation: (npc) => this.openStation(npc),
      hud: this.hud,
      playSound: (key) => this.parts.audio.play(key),
      garlicPrice: () => (this.shop && !this.shop.noGarlic ? this.shop.garlic : null),
      districtName: districtName(district.id),
    };
    game.scene.start('fale', data);
    this.showGame();
    this.hud.setVisible(true);
  }

  /**
   * A phone freezes a page put away, and in time cuts its line. The server is told first, so it keeps her place (§11.4);
   * back on screen, the line has a moment to prove it lives before a new one is made. On a computer a hidden tab goes on.
   */
  private visibility(): void {
    this.shownAt = performance.now();
    if (!this.active || !matchMedia('(pointer: coarse)').matches) return;
    if (this.playing || this.lobby) this.connection.send({ type: 'minimised', on: document.hidden });
    if (document.hidden || this.reconnecting || this.connection.closed === 'update') return;
    // In a Mecz the whole state comes by itself.
    if (!this.playing || this.finished) this.connection.probe();
    const shownAt = this.shownAt;
    setTimeout(() => {
      if (this.shownAt !== shownAt || document.hidden || this.reconnecting || this.connection.heardAt > shownAt) return;
      if (!this.active) return;
      this.connection.close();
      this.lost();
    }, DISCONNECT.wake);
  }

  /** The line is gone. */
  private lost(): void {
    if (this.playing && !this.finished) void this.reconnect();
    else void this.comeBack();
  }

  /** Resolves once the page is on screen. */
  private onScreen(): Promise<void> {
    if (!document.hidden) return Promise.resolve();
    return new Promise((resolve) => {
      const shown = (): void => {
        if (document.hidden) return;
        document.removeEventListener('visibilitychange', shown);
        resolve();
      };
      document.addEventListener('visibilitychange', shown);
    });
  }

  /**
   * Back to the server from anywhere outside a Mecz, until it works: a phone just woken has no network for a while.
   * A quick way back is not even mentioned, and no window she is in is closed. The server shows a minimised phone its
   * Poczekalnia by itself; another one asks for it by its code.
   */
  private async comeBack(first = false): Promise<void> {
    if (this.reconnecting) return;
    this.reconnecting = true;
    const turn = ++this.turn;
    const given = (): boolean => this.turn !== turn;
    let said = first;
    const say = (text: string): void => {
      said = true;
      const { current } = this.parts.screens;
      if (current === 'fale') this.showHome(text);
      else if (current === 'fale-lobby') {
        this.message = text;
        this.show();
      }
    };
    const slow = setTimeout(() => !given() && !first && say('Łączę ponownie…'), 700);
    for (let tries = 0; ; tries++) {
      await this.onScreen();
      if (given()) break;
      if (await this.connection.open()) break;
      if (given()) break;
      if (this.connection.closed === 'update') {
        clearTimeout(slow);
        this.reconnecting = false;
        this.asked = null;
        this.lobby = null;
        if (!this.playing) this.showHome('Jest nowsza wersja gry. Odśwież stronę, żeby zagrać.');
        return;
      }
      if (tries === (first ? 0 : 2)) say('Brak połączenia z serwerem meczów. Próbuję dalej…');
      await this.pause(Math.min(500 * 2 ** tries, 5000));
      if (given()) break;
    }
    clearTimeout(slow);
    if (given()) return;
    this.reconnecting = false;
    const greetedAt = performance.now();
    this.introduce();
    if (this.asked) this.connection.send(this.asked);
    else if (said && !this.lobby && this.parts.screens.current === 'fale') this.showHome(this.message);
    if (this.asked || !this.lobby) return;
    await this.pause(800);
    if (given() || this.reconnecting || !this.lobby || this.asked || this.lobbyAt > greetedAt || (this.playing && !this.finished)) return;
    const { code } = this.lobby;
    this.lobby = null;
    this.ask({ type: 'join', code });
    this.returning = true;
  }

  /** Waits, or less when the network is back sooner. */
  private pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        window.removeEventListener('online', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      window.addEventListener('online', done);
    });
  }

  /** The page of a match: no menus, the buttons of a phone. */
  private showGame(): void {
    const { screens, touch, menuOnly, pauseButton, input } = this.parts;
    input.clear();
    screens.hide();
    menuOnly.hidden = true;
    touch.setVisible(true);
    touch.setDashVisible(false);
    touch.setInteractVisible(true);
    // The HUD has its own buttons for the menu and the Pingi.
    pauseButton.hidden = true;
  }

  private startRun(welcome: Extract<ServerMessage, { type: 'welcome' }>): void {
    this.playing = true;
    this.inRun = true;
    this.awarded = [];
    this.over = null;
    this.run.start(welcome);
    this.showGame();
  }

  private leaveRun(): void {
    if (this.inRun) this.run.stop();
    this.inRun = false;
  }

  /** The server keeps her place for a minute; it sends the match again once she is back (§11.4). */
  private async reconnect(): Promise<void> {
    if (this.reconnecting) return;
    this.reconnecting = true;
    let until = Date.now() + DISCONNECT.back;
    const quit = (): void => {
      this.reconnecting = false;
      this.leaveLobby();
      if (this.playing) this.stopMatch();
      this.exit();
    };
    this.parts.screens.show({
      id: 'fale-reconnect',
      title: 'Rozłączono',
      text: ['Łączę ponownie… Drużyna czeka na ciebie do minuty.'],
      modern: true,
      backdrop: 'dim',
      onBack: quit,
      buttons: [{ label: 'Opuść mecz', onSelect: quit }],
    });
    const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    // Greeted without a welcome a few times: the match is over or her place is gone.
    let greeted = 0;
    while (this.reconnecting && Date.now() < until && greeted < 3) {
      // Put away, the page sleeps: the time to come back counts from the moment it is on screen.
      if (document.hidden) {
        await this.onScreen();
        until = Date.now() + DISCONNECT.back;
        continue;
      }
      if (await this.connection.open()) {
        greeted++;
        this.introduce();
        // Her seat comes back with a welcome.
        await wait(3000);
      } else {
        await wait(2000);
      }
    }
    if (!this.reconnecting) return;
    this.reconnecting = false;
    this.lobby = null;
    if (this.playing) this.stopMatch();
    this.parts.screens.show({
      id: 'fale-lost',
      title: 'Nie udało się wrócić',
      text: ['Nie udało się wrócić do meczu. Jeśli trwa, a od rozłączenia nie minęła minuta, spróbuj jeszcze raz.'],
      modern: true,
      backdrop: 'menu',
      onBack: () => this.showHome(null),
      buttons: [
        { label: 'Połącz ponownie', onSelect: () => void this.reconnect() },
        { label: 'Wróć', onSelect: () => this.showHome(null) },
      ],
    });
  }

  /** In a Mecz the server speaks 20 times a second: silence means the line is dead, though no one has said so. */
  private watch(): void {
    clearInterval(this.watchdog);
    this.shownAt = performance.now();
    this.watchdog = setInterval(() => {
      if (!this.playing) {
        clearInterval(this.watchdog);
        return;
      }
      if (this.finished || this.reconnecting || document.hidden || performance.now() - Math.max(this.connection.heardAt, this.shownAt) < DISCONNECT.quiet) return;
      this.connection.close();
      void this.reconnect();
    }, 1000);
  }

  private stopMatch(): void {
    const { game, touch, pauseButton, menuOnly } = this.parts;
    this.playing = false;
    game.scene.stop('fale');
    this.leaveRun();
    // Back in the menus of Fale: an invitation of a friend may show again (§13).
    menuOnly.hidden = false;
    this.parts.audio.music('menu');
    this.parts.audio.musicLevel(1, FALE_MUSIC.in);
    touch.setVisible(false);
    touch.setActionVisible('swap', false);
    touch.setActionVisible('vanish', false);
    touch.setActionVisible('block', false);
    touch.setInteractLook(null);
    touch.setAttackIcon(null);
    touch.setSwapLabel('Zmień');
    touch.setVanishWait(null);
    touch.setBlockWait(null);
    pauseButton.hidden = true;
    this.hud.setVisible(false);
    this.wheel.close();
  }

  private onEvent(event: MatchEvent): void {
    if ((event.type === 'gambled' || event.type === 'meal') && event.player === this.you) {
      // The window closed meanwhile: no reel, the news at once.
      if (this.station !== (event.type === 'meal' ? 'stanislaw' : 'artist')) {
        this.announceDraw(event);
        return;
      }
      // A new object each draw, so the window shows it even when the same thing comes twice.
      const drawn = drawnOf({ ...event });
      if (this.drawn && spinning(this.drawn)) this.announceDraw(this.drawn.event);
      this.drawn = drawn;
      this.shown = '';
      clearTimeout(this.reelTimer);
      this.reelTimer = setTimeout(() => this.reelEnded(drawn), REEL.time);
    }
    if (event.type === 'over') {
      this.over = event;
      this.music();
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
    this.parts.screens.show({
      id: 'fale-summary',
      title: 'Koniec meczu',
      backdrop: 'dim',
      buttons: [],
      onBack: again,
      view: summaryView({ ...result, nicks: this.nicks, looks: this.looks, classes: this.view?.players.map(({ classId }) => classId) ?? [], district: this.districtTitle, summary: this.summary, you: this.you, onAgain: again, onMenu: () => this.quit(), onFriend: (tag) => this.parts.friends.add(tag), ties: this.parts.friends.ties() }),
    });
    this.showAwarded();
  }

  /** Over the game, which goes on (§10): back to it, or out of the match. */
  private showGameMenu(): void {
    if (!this.playing) return;
    if (this.inRun) {
      if (!this.run.over) this.run.showMenu(() => this.quit());
      return;
    }
    const { screens } = this.parts;
    const back = (): void => screens.hide();
    const inBreak = this.view?.phase === 'break';
    const pause = (): void => {
      screens.hide();
      this.connection.send({ type: 'pause' });
    };
    screens.show(
      gameMenuScreen({
        when: !this.view || this.view.phase === 'countdown' ? 'Za chwilę start' : inBreak ? `Przerwa przed Falą ${this.view.wave + 1}` : `Fala ${this.view.wave}`,
        district: this.districtTitle,
        inBreak,
        pauseUsed: this.hud.pauseUsed,
        onBack: back,
        onPause: pause,
        onQuit: () => this.quit(),
      }),
    );
  }
}

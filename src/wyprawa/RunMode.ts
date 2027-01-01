import type Phaser from 'phaser';
import type { FaleConnection } from '../fale/connection';
import type { FaleParts } from '../fale/mode';
import type { TeamActions } from '../fale/teamHud';
import { LAND_IDS } from '../land/catalog';
import type { Land, MarketNpc } from '../land/types';
import type { RunSummary } from '../sim/expedition/result';
import type { RunEvent } from '../sim/expedition/state';
import { RunReceiver, type Received, type RunPacket } from '../sim/expedition/wire';
import { ServerClock } from '../sim/interpolation';
import type { ServerMessage } from '../sim/protocol';
import { RunHud } from './RunHud';
import type { RunScene, RunSceneData } from './RunScene';
import { marketScreen, runMenuScreen, runSummaryView, type Gambled } from './screens';

type Welcome = Extract<ServerMessage, { type: 'welcome' }>;

export interface RunModeParts {
  fale: FaleParts;
  connection: FaleConnection;
  hud: TeamActions;
  /** Its summary has just been drawn. */
  onSummary: () => void;
  /** From the summary: back to the Poczekalnia, or out to the main menu. */
  again: () => void;
  leave: () => void;
}

/** ms to see how it ended before the summary comes over it. */
const LAST_LOOK = 1800;

/** One Wyprawa on the page: reads every packet, keeps the scene in the right Kraina, and opens its windows. */
export class RunMode {
  private readonly parts: RunModeParts;
  readonly hud: RunHud;
  private readonly lands = new Map<string, Promise<Land>>();
  private welcome: Welcome | null = null;
  private receiver: RunReceiver | null = null;
  private clock = new ServerClock(1000 / 60);
  private last: Received | null = null;
  /** The Kraina the scene shows; null while the next one loads. */
  private land: Land | null = null;
  private loading: string | null = null;
  private stall: MarketNpc | null = null;
  private drawn: Gambled | null = null;
  private shown = '';
  private ended: { won: boolean } | null = null;
  private summary: RunSummary | null = null;

  constructor(parts: RunModeParts) {
    this.parts = parts;
    this.hud = new RunHud(parts.hud);
  }

  /** Over for good: silence of the server means nothing now. */
  get over(): boolean {
    return this.ended !== null;
  }

  start(welcome: Welcome): void {
    this.welcome = welcome;
    this.receiver = new RunReceiver(welcome.you, welcome.nicks);
    this.clock = new ServerClock(welcome.stepMs);
    this.last = null;
    this.land = null;
    this.loading = null;
    this.stall = null;
    this.drawn = null;
    this.shown = '';
    this.ended = null;
    this.summary = null;
    // All of them at once, so nobody waits at a Brama.
    for (const id of LAND_IDS) void this.landOf(id).catch(() => undefined);
  }

  /** Somebody has come into it: her figure and nick are made from these. */
  team(nicks: string[], looks: Welcome['looks']): void {
    if (this.welcome) Object.assign(this.welcome, { nicks, looks });
    if (this.receiver) this.receiver.nicks = nicks;
  }

  stop(): void {
    this.welcome = null;
    this.receiver = null;
    this.land = null;
    this.loading = null;
    this.stall = null;
    this.parts.fale.game.scene.stop('wyprawa');
    this.hud.setVisible(false);
  }

  receive(packet: RunPacket): void {
    if (!this.receiver) return;
    const received = this.receiver.read(packet);
    this.last = received;
    for (const event of received.events) if (event.type === 'over') this.end(event.won);
    if (this.land?.id !== received.view.land) {
      void this.enter(received.view.land);
      return;
    }
    if (this.scene.scene.isActive()) this.scene.receive(received);
    this.refresh();
  }

  private get scene(): RunScene {
    return this.parts.fale.game.scene.getScene('wyprawa') as Phaser.Scene as RunScene;
  }

  private landOf(id: string): Promise<Land> {
    let land = this.lands.get(id);
    if (!land) {
      land = fetch(`lands/${id}.json`).then((response) => {
        if (!response.ok) throw new Error(`Kraina ${id}: ${response.status}`);
        return response.json() as Promise<Land>;
      });
      this.lands.set(id, land);
      // A line lost for a moment: the next ask fetches it again.
      land.catch(() => this.lands.delete(id));
    }
    return land;
  }

  private async enter(id: string): Promise<void> {
    if (this.loading === id) return;
    this.loading = id;
    this.closeStall();
    const { welcome } = this;
    let land: Land;
    try {
      land = await this.landOf(id);
    } catch {
      // The next packet asks again.
      if (this.loading === id) this.loading = null;
      return;
    }
    if (!welcome || this.welcome !== welcome || this.loading !== id || !this.last) return;
    this.loading = null;
    if (this.last.view.land !== id) return;
    this.land = land;
    const { fale, connection } = this.parts;
    const data: RunSceneData = {
      connection,
      welcome,
      land,
      clock: this.clock,
      // Its events were for the Kraina before.
      first: { ...this.last, events: [] },
      settings: fale.settings,
      hud: this.hud,
      playSound: (key) => fale.audio.play(key),
      openStall: (npc) => this.openStall(npc),
      onEvent: (event) => this.onEvent(event),
    };
    fale.audio.music(land.theme ?? land.id);
    fale.audio.musicLevel(land.stage === 'market' ? 0.8 : land.stage === 'throne' ? 0.75 : 0.45, 1.5);
    fale.game.scene.start('wyprawa', data);
    this.hud.setVisible(true);
    if (this.last.view.phase === 'play') this.hud.shout(land.stage === 'market' ? 'CZAS STOI' : land.stage === 'throne' ? 'RANI CZEKA' : `KRAINA ${this.last.view.completed + 1}`, land.name);
  }

  private onEvent(event: RunEvent): void {
    if (event.type !== 'gambled' || event.player !== this.welcome?.you) return;
    this.drawn = event;
    this.shown = '';
    this.parts.fale.audio.play(event.loot ? 'bloom' : event.name ? 'shutter' : 'page');
    this.refresh();
  }

  private openStall(npc: MarketNpc): void {
    const { screens, input } = this.parts.fale;
    if (screens.current !== null) return;
    this.stall = npc;
    this.drawn = null;
    this.shown = '';
    input.clear();
    this.refresh();
  }

  private closeStall(): void {
    if (!this.stall) return;
    this.stall = null;
    const { screens, input } = this.parts.fale;
    if (screens.current === 'run-market') screens.hide();
    input.clear();
  }

  /** The window of a stall, drawn again when what it shows has changed. */
  private refresh(): void {
    const { stall, last, welcome } = this;
    if (!stall || !last || !welcome) return;
    const { view, me } = last;
    const player = view.players[welcome.you];
    if (!view.market || player?.state !== 'standing') return this.closeStall();
    const arms = me?.arms ?? null;
    const key = JSON.stringify([stall, view.market, view.mine, player.hearts, player.maxHearts, arms?.slots, arms?.active, this.drawn]);
    if (key === this.shown) return;
    const buttons = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('#screen button')];
    const focused = this.shown === '' ? -1 : buttons().indexOf(document.activeElement as HTMLButtonElement);
    const scrolled = this.shown === '' ? 0 : (document.querySelector('#screen .run-swaps')?.scrollTop ?? 0);
    this.shown = key;
    this.parts.fale.screens.show(
      marketScreen({
        npc: stall,
        market: view.market,
        mine: view.mine,
        me: player,
        arms,
        drawn: this.drawn,
        trade: (trade) => this.parts.connection.send({ type: 'trade', ...trade }),
        close: () => this.closeStall(),
      }),
    );
    if (focused >= 0) buttons()[focused]?.focus({ preventScroll: true });
    const list = document.querySelector('#screen .run-swaps');
    if (list) list.scrollTop = scrolled;
  }

  showMenu(quit: () => void): void {
    const { screens } = this.parts.fale;
    const view = this.last?.view;
    const back = (): void => screens.hide();
    this.closeStall();
    screens.show(runMenuScreen({ where: this.land && view ? (typeof this.land.stage === 'number' ? `${view.completed + 1}. ${this.land.name}` : this.land.name) : 'W drodze', mine: view?.mine ?? null, onBack: back, onQuit: quit }));
  }

  private end(won: boolean): void {
    if (this.ended) return;
    this.ended = { won };
    this.closeStall();
    this.parts.fale.audio.musicLevel(0, 1);
    const { welcome } = this;
    setTimeout(() => {
      if (this.welcome === welcome) this.showSummary();
    }, LAST_LOOK);
  }

  /** The server has saved it. */
  result(summary: RunSummary): void {
    this.summary = summary;
    if (this.parts.fale.screens.current === 'run-summary') this.showSummary();
  }

  private showSummary(): void {
    const { welcome, last, ended } = this;
    if (!welcome || !last || !ended) return;
    const { view } = last;
    const { screens, friends } = this.parts.fale;
    screens.show({
      id: 'run-summary',
      title: 'Koniec Wyprawy',
      backdrop: 'dim',
      buttons: [],
      onBack: this.parts.again,
      view: runSummaryView({
        won: ended.won,
        completed: this.summary?.completed ?? view.completed,
        time: this.summary?.time ?? view.time,
        beaten: this.summary?.beaten ?? view.beaten,
        land: this.land?.name ?? '',
        nicks: welcome.nicks,
        looks: welcome.looks,
        classes: view.players.map(({ classId }) => classId),
        summary: this.summary,
        you: welcome.you,
        onFriend: (tag) => friends.add(tag),
        ties: friends.ties(),
        onAgain: this.parts.again,
        onMenu: this.parts.leave,
      }),
    });
    this.parts.onSummary();
  }
}

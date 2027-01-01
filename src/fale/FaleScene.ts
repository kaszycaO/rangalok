import Phaser from 'phaser';
import { HEDGE_VAMPIRE, SHOP, TILE, UPGRADE_EFFECTS } from '../config/gameplay';
import type { SoundKey } from '../config/sounds';
import type { InputState } from '../core/input';
import { animationKey } from '../core/assets';
import type { District, StationNpc } from '../district/types';
import { blockTile, greyBlocks, ZoneLayout } from '../district/zones';
import { freeHook, type MatchEvent } from '../sim/match';
import { reaches } from '../sim/player';
import type { Elite } from '../sim/vampire';
import type { WaveBoss } from '../sim/waves';
import { ServerClock } from '../sim/interpolation';
import { Predictor } from '../sim/prediction';
import type { MatchView, PlayerView, ServerMessage, VampireView } from '../sim/protocol';
import type { FaleMessage } from './connection';
import { PLAYER_COLORS, type UiIcon } from './ui';
import { REFUSALS } from './shopScreens';
import { breathReach } from '../sim/classes';
import { MEAL_IDS, MEAL_TEXTS, type Meals } from '../sim/meals';
import { levelOf } from '../sim/upgrades';
import { eliteName, hookLabel, lastLabel, stationLabel, type FaleHud } from './hud';
import type { ToastKind } from './teamHud';
import { TeamScene, type TeamSceneData } from './TeamScene';
import type { InteractLook, TouchControls } from '../ui/touchControls';
import { bossAnimations, vampireAnimations, vampireSheet } from './vampireLooks';
import { crumbs } from '../world/effects';

/** The Stanowiska stand in a Przerwa; Dadi keeps hers open in a Fala too, for Czosnek (§7.1). */
const isOpen = (npc: StationNpc, phase: MatchView['phase']): boolean => phase === 'break' || (npc === 'dadi' && phase === 'wave');
/** ms of each half of a blink of a vampire that nothing hurts for now. */
const SHAKEN_BLINK = 90;
/** Each kind of Elitarny in its own colour, the same as its name over it (fale.css `.fh-elite`). */
const ELITE_TINTS: Record<Elite, number> = { armoured: 0x8fb8ff, fast: 0xffd34d, smart: 0xd09aff, stubborn: 0xffffff };
/** The arrow to the last vampire: none of the players' colours. */
const LAST_COLOR = '#fff4e0';

export interface FaleSceneData extends TeamSceneData {
  welcome: Extract<ServerMessage, { type: 'welcome' }>;
  district: District;
  /** Events the page shows around the game, e.g. the end of the match. */
  onEvent: (event: MatchEvent, view: MatchView) => void;
  /** Interakcja at a Stanowisko in a Przerwa (§7.1). */
  openStation: (npc: StationNpc) => void;
  hud: FaleHud;
  /** Her price of a Czosnek now, when Dadi sells it. */
  garlicPrice: () => number | null;
  /** The name of the Dzielnica, for the start. */
  districtName: string;
}

const BOSS_SPRITES: Record<WaveBoss, string> = {
  trytytkaMasked: 'boss-trytytka-mask',
  // Stronger the second time, in her mask still: her face is for the story to show.
  trytytka: 'boss-trytytka-mask',
  izabela: 'boss-izabela',
  vladimir: 'boss-vladimir',
  granny: 'boss-granny',
  commander: 'boss-commander',
  collector: 'boss-collector',
};

/**
 * A Mecz of Fale as the server tells it (§11.1): her own Postać moves at once with her buttons and is corrected
 * by the server's word; the others and the vampires are drawn a little in the past, between two snapshots.
 */
export class FaleScene extends TeamScene<MatchView> {
  private data_!: FaleSceneData;
  private readonly blocks = new Map<string, Phaser.GameObjects.Image>();
  private readonly folders: Phaser.GameObjects.Image[] = [];
  /** NPC at their Stanowiska, shown in a Przerwa. */
  private stationSprites = new Map<string, Phaser.GameObjects.Sprite>();
  /** Ząbki and the Pomocnicy (§7). */
  private cloveImages: Phaser.GameObjects.Image[] = [];
  private helperImages: Phaser.GameObjects.Image[] = [];
  /** Haczyki of the Dzielnica with their Strefa, as the server knows them, and how they are drawn. */
  private hooks: { x: number; y: number; zone: string | null; sprite: Phaser.GameObjects.Image }[] = [];
  private hookMarks!: Phaser.GameObjects.Graphics;
  /** The most hits a boss has had, for its bar. */
  private bossHits = new Map<number, number>();
  protected declare hud: FaleHud;

  constructor(input: InputState, touch: TouchControls) {
    super('fale', input, touch);
  }

  init(data: FaleSceneData): void {
    this.data_ = data;
    this.begin(data, data.hud, new Predictor(data.district), new ServerClock(data.welcome.stepMs));
    this.stationSprites.clear();
    this.cloveImages = [];
    this.helperImages = [];
    this.hooks = [];
    this.bossHits.clear();
    this.blocks.clear();
    this.folders.length = 0;
  }

  create(): void {
    this.prepare(this.data_.district);
    this.drawDistrict(this.data_.district);
    this.hookMarks = this.add.graphics().setDepth(3);
    this.stopListening = this.data_.connection.listen((message) => this.receive(message));
  }

  private receive(message: FaleMessage): void {
    if (message.type !== 'snapshot') return;
    const { view } = message;
    this.digested(this.snapshots.latest?.players[this.you]?.meals, view.players[this.you]?.meals);
    this.snapshots.push(this.clock.arrived(performance.now(), view.frame), view);
    const me = view.players[this.you];
    if (message.me && me) this.predictor.reconcile(message.ack, message.me, me.garlic, me.state, view.broken);
    for (const event of message.events) {
      this.announce(event);
      this.data_.onEvent(event, view);
    }
  }

  /** What only a Dzielnica has: grey blocks and Haczyki. */
  private drawDistrict(district: District): void {
    for (const block of greyBlocks(district)) {
      const [column, row] = blockTile(block);
      this.blocks.set(block.id, this.add.image((column + 0.5) * TILE, (row + 0.5) * TILE, 'grey-block'));
    }
    const layout = new ZoneLayout(district);
    for (const object of district.objects) {
      if (object.type !== 'hook') continue;
      const sprite = this.add.image(object.x, object.y, 'hook').setOrigin(0.5, 1).setDepth(1);
      this.hooks.push({ x: object.x, y: object.y, zone: layout.zoneOf(object), sprite });
    }
  }

  /** A Posiłek that has just stopped working (§19): she should know why she runs slower. */
  private digested(before: Meals = {}, now: Meals = {}): void {
    for (const id of MEAL_IDS) if (before[id] && !now[id]) this.hud.toast(`${MEAL_TEXTS[id].name}: już nie działa`, 'plain', `meal-${id}`);
  }

  /** Short news under the Fala plate (canvas: HUD w trakcie Fali). */
  private announce(event: MatchEvent): void {
    const say = (text: string, kind: ToastKind = 'plain', image?: UiIcon): void => this.hud.toast(text, kind, image);
    const mine = 'player' in event && event.player === this.you;
    const nick = 'player' in event ? this.nickOf(event.player) : '';
    this.hear(event, mine);
    switch (event.type) {
      case 'phase':
        if (event.phase === 'wave') this.hud.shout(event.wave === 1 ? 'ZACZYNAMY' : 'NADCHODZI', `Fala ${event.wave}`);
        return;
      case 'defeated':
        this.dying.set(event.id, 'defeated');
        return;
      case 'crumbled':
        for (const id of event.ids) this.dying.set(id, 'crumbled');
        return;
      case 'armour': {
        // Its armour falls off in pieces.
        const sprite = this.vampires.get(event.id);
        if (sprite) crumbs(this, sprite.x, sprite.y - sprite.displayHeight / 2);
        return;
      }
      case 'cleared':
        say(`Fala ${event.wave} przetrwana! +${event.points}${event.flawless ? ' · bez powalenia' : ''}`, 'good', 'gem');
        return;
      case 'opened':
        say(`Otwarta Strefa: ${event.name}`, 'info', 'red');
        return;
      case 'downed':
        if (mine) say('Powalona! Czekaj na pomoc.', 'bad', 'help');
        else say(`${nick} potrzebuje wskrzeszenia!`, 'bad', 'help');
        return;
      case 'drained':
        if (mine) say('Światło zabrało Czosnek!', 'bad', 'garlic');
        return;
      case 'revived':
        if (mine) say('Wskrzeszona!', 'good', 'heart');
        else say(`${nick} wraca do gry${event.by.includes(this.you) ? ' · dzięki tobie!' : ''}`, 'good', 'heart');
        return;
      case 'onion':
        if (mine) say('Cebula! Zaraz wstaniesz.', 'good', 'onion');
        return;
      case 'signal':
        this.mark(event);
        return;
      case 'bought':
        if (mine) say(`Kupione: ${event.name}${event.price > 0 ? ` · −${event.price}` : ''}`, 'good', 'brush');
        return;
      case 'dodged':
        if (mine) say('Unik!', 'good', 'meal-fishBalls');
        return;
      case 'refused':
        if (mine) say(REFUSALS[event.reason] ?? 'Nie można.', 'bad');
        return;
      case 'paused':
        if (mine) this.hud.markPaused();
        say(`Pauza – ${nick}`, 'info');
        return;
      case 'resumed':
        say('Gramy dalej!', 'info');
        return;
      case 'line':
        this.bossLine(event.id, event.text);
        return;
      case 'soul':
        this.soul(event.x, event.y);
        return;
      case 'robbed':
        say(mine ? `Poborca zabrał ci ${event.brushes} Pędzli!` : `Poborca okradł: ${nick}`, 'bad', 'brush');
        return;
      case 'repaid':
        if (mine) say(`Pędzle wracają: +${event.brushes}`, 'good', 'brush');
        return;
      case 'slammed':
        this.ring(event.x, event.y, 40, 0xc9b8a0);
        if (this.onScreen(event.x, event.y, 40)) this.cameras.main.shake(160, 0.006);
        return;
      case 'placed':
        if (mine) say(event.kind === 'wreath' ? 'Wianek zawieszony' : 'Lampka zapalona', 'good');
        return;
      case 'healed':
        if (mine) say('+1 serce od lampki', 'good', 'heart');
        return;
      case 'away':
        if (!mine) say(`${nick}: chwilowo poza grą, czekamy`, 'info');
        return;
      case 'back':
        if (!mine) say(`${nick} wraca!`, 'good');
        return;
      case 'gone':
        if (!mine) say(`${nick} opuszcza mecz`, 'plain');
        return;
      case 'joined':
        if (!mine) say(`${nick} dołącza do gry!`, 'good');
        else if (event.brushes > 0) say(`Grasz! Pędzle na start: ${event.brushes}`, 'good', 'brush');
        return;
      default:
    }
  }

  /** The sounds of the match, as in the story; the vampires' last one comes when their sprite goes (drawVampires). */
  private hear(event: MatchEvent, mine: boolean): void {
    const play = (key: SoundKey): void => this.playEffect(key);
    switch (event.type) {
      case 'phase':
        if (event.phase === 'wave') play('laugh');
        return;
      case 'over':
        play('gameOver');
        return;
      case 'spawned':
        play('spawn');
        return;
      case 'armour':
        play('crack');
        return;
      case 'broken':
        play('crack');
        return;
      case 'thrown':
      case 'slammed':
      case 'stamped':
        play('slam');
        return;
      case 'cleared':
        play('finish');
        return;
      case 'opened':
        play('bloom');
        return;
      case 'soul':
        play('bloom');
        return;
      case 'signal':
        if (mine || !this.data_.settings.mutePings) play('page');
        return;
      case 'resumed':
        play('button');
        return;
      default:
    }
    if (!('player' in event)) return;
    // Her own moves sound at once, from her buttons (stepOwn); the others' only where she can see them.
    if (!mine) {
      const other = this.snapshots.latest?.players[event.player];
      if (!other || !this.onScreen(other.x, other.y, 32)) return;
      if (event.type === 'jump' || event.type === 'boost') play('jump');
      else if (event.type === 'dash') play('dash');
      else if (event.type === 'breath') play('breath');
      else if (event.type === 'downed') play('fall');
      else if (event.type === 'revived' || event.type === 'up') play('checkpoint');
      else if (event.type === 'vanished' || event.type === 'appeared') play('portal');
      return;
    }
    switch (event.type) {
      case 'boost':
        play('jump');
        return;
      case 'hurt':
        play(event.lost === 'heart' ? 'bite' : 'hurt');
        this.cameras.main.shake(120, 0.004);
        return;
      case 'dodged':
        play('dash');
        return;
      case 'drained':
        play('light');
        return;
      case 'downed':
        play('fall');
        return;
      case 'revived':
      case 'up':
        play('checkpoint');
        return;
      case 'onion':
        play('onion');
        return;
      case 'bought':
        play(event.item === 'garlic' ? 'garlic' : event.item === 'onion' ? 'onion' : 'brush');
        return;
      case 'refused':
        play('slam');
        return;
      case 'placed':
        play(event.kind === 'diya' ? 'light' : 'checkpoint');
        return;
      case 'healed':
        play('light');
        return;
      case 'vanished':
      case 'appeared':
        play('portal');
        return;
      case 'threw':
        play('crunch');
        return;
      case 'pushed':
        play('slam');
        return;
      default:
    }
  }

  /** Ognik duszy: what is left of a beaten boss flies up (Rozdział II §15a). */
  private soul(x: number, y: number): void {
    const wisp = this.add.image(x, y, 'wisp').setDepth(6).setScale(2);
    this.tweens.add({ targets: wisp, y: y - 80, alpha: 0, duration: 1800, ease: 'Sine.easeIn', onComplete: () => wisp.destroy() });
  }

  update(_time: number, delta: number): void {
    this.stepOwn(delta);
    this.predictor.settle(delta);
    const own = this.predictor.character;
    if (own) {
      this.touch.setBreath(own.garlic > 0 && own.state === 'standing', own.breath.cooldownFraction);
      this.touch.setDashVisible(own.mover.canDash);
      const me = this.snapshots.latest?.players[this.you];
      this.touch.setActionVisible('swap', own.hasCloves);
      this.touch.setActionVisible('vanish', Boolean(me && levelOf(me.upgrades, 'blue') > 0));
      if (me) {
        this.touch.setSwapLabel(me.weapon === 'breath' ? 'Ząbki' : 'Oddech');
        this.touch.setVanishWait(me.vanishLeft <= 0 && me.vanishCooldown > 0 ? me.vanishCooldown / 1000 : null);
      }
      const look = this.interactLook();
      this.touch.setInteractLook(look);
      // With nothing to do here in a Przerwa the button would only be a second Gotowe, beside the one of the HUD.
      this.touch.setInteractVisible(look !== null || this.snapshots.latest?.phase !== 'break');
    }
    this.draw(delta);
    this.moveBackground();
  }

  protected breathScale(player: PlayerView): { far: number; wide: number } {
    // Her Klasa, Dalej, Szerzej and Gulasz change the size of the breath (§7.4, §17, §19).
    return { far: breathReach(player.classId, player.upgrades, player.meals), wide: 1 + UPGRADE_EFFECTS.wide * levelOf(player.upgrades, 'wide') };
  }

  private stepOwn(delta: number): void {
    const input = this.controls;
    const phase = this.snapshots.latest?.phase;
    const pressed = input.consume('interact');
    if (pressed && phase === 'break') {
      // At a Haczyk with a Pomocnik in hand, the press puts it up: the server sees it in the input. It comes before a Stanowisko next to it.
      const station = this.nearHook() ? null : this.nearStation();
      if (station) this.data_.openStation(station);
      else if (!this.nearHook()) this.data_.connection.send({ type: 'ready' });
    } else if (pressed && phase === 'wave' && this.interactLook()?.label === 'Kup') {
      // Dadi sells in a Fala too; a fallen friend at her stall comes first (held, for Wskrzeszenie).
      this.data_.openStation('dadi');
    }
    this.stepInputs(delta, phase === undefined || phase === 'countdown' || phase === 'over' || Boolean(this.snapshots.latest?.pause));
  }

  /** A free Haczyk of an open Strefa at her feet while she holds a Pomocnik (§7.6): the server's own rule. */
  private nearHook(): { x: number; y: number } | null {
    const own = this.predictor.character;
    const view = this.snapshots.latest;
    if (!own || !view?.players[this.you]?.helper) return null;
    return freeHook({ hooks: this.hooks, open: new Set(view.open), helpers: view.helpers }, own.mover.body);
  }

  /** Haczyki: dim in a closed Strefa; with a Pomocnik in hand the free ones blink, and the one at her feet says what to press. */
  private drawHooks(view: MatchView): void {
    const marks = this.hookMarks.clear();
    const helper = view.players[this.you]?.helper ?? null;
    const near = this.nearHook();
    const blink = 0.55 + 0.45 * Math.sin(this.time.now / 160);
    for (const hook of this.hooks) {
      const open = hook.zone !== null && view.open.includes(hook.zone);
      hook.sprite.setAlpha(open ? 1 : 0.4);
      if (!helper || !open || view.helpers.some(({ x, y }) => x === hook.x && y === hook.y)) continue;
      if (near && near.x === hook.x && near.y === hook.y) {
        if (!this.onScreen(hook.x, hook.y, 24)) continue;
        const at = this.toScreen(hook.x, hook.y - TILE - 6);
        this.hud.tag(`hook-${hook.x}-${hook.y}`, at.x, at.y, helper, () => hookLabel(helper));
        continue;
      }
      // A small yellow diamond over the Haczyk.
      const top = hook.y - TILE - 6;
      marks.fillStyle(0xffd84a, blink).lineStyle(1, 0x3a0f35, blink);
      marks.fillPoints([new Phaser.Math.Vector2(hook.x, top - 4), new Phaser.Math.Vector2(hook.x + 3, top), new Phaser.Math.Vector2(hook.x, top + 4), new Phaser.Math.Vector2(hook.x - 3, top)], true);
      marks.strokePoints([new Phaser.Math.Vector2(hook.x, top - 4), new Phaser.Math.Vector2(hook.x + 3, top), new Phaser.Math.Vector2(hook.x, top + 4), new Phaser.Math.Vector2(hook.x - 3, top)], true);
    }
  }

  /** The NPC whose Stanowisko she stands at, in a Przerwa. */
  /** What Interakcja does where she stands, for its button on a phone (canvas: Kup, Wskrześ, Postaw). */
  private interactLook(): InteractLook | null {
    const own = this.predictor.character;
    const view = this.snapshots.latest;
    const me = view?.players[this.you];
    if (!own || !view || !me || own.state !== 'standing') return null;
    const feet = own.mover.body;
    const fallen = view.players.find((player, index) => index !== this.you && player.state === 'downed' && player.away === 0 && reaches(feet, player));
    if (fallen) return { label: 'Wskrześ', icon: 'help', hold: fallen.revive, revive: true };
    if (this.nearHook()) return { label: 'Postaw', icon: 'pin' };
    const station = this.nearStation();
    if (station === 'artist') return { label: 'Losuj', icon: 'brush' };
    if (station === 'stanislaw') return { label: 'Zjedz', icon: 'meal-broth' };
    if (station) return { label: 'Kup', icon: station === 'dadi' ? 'garlic' : 'bag' };
    return null;
  }

  private nearStation(): StationNpc | null {
    const own = this.predictor.character;
    const view = this.snapshots.latest;
    if (!own || !view || own.state !== 'standing') return null;
    const { x, y } = own.mover.body;
    return view.stations.find((station) => isOpen(station.npc, view.phase) && Math.abs(station.x - x) <= SHOP.reach && Math.abs(station.y - y) <= TILE)?.npc ?? null;
  }

  private drawStations(view: MatchView): void {
    // At a free Haczyk its prompt says what the press does: the Stanowisko's would cover it.
    const hook = this.nearHook() !== null;
    const near = hook ? null : this.nearStation();
    for (const station of view.stations) {
      const key = `${station.npc}-${station.x}-${station.y}`;
      let sprite = this.stationSprites.get(key);
      if (!sprite) {
        sprite = this.add.sprite(station.x, station.y, `npc-${station.npc}`, 0).setOrigin(0.5, 1).setDepth(0.9);
        if (this.anims.exists(animationKey(`npc-${station.npc}`, 'idle'))) sprite.play(animationKey(`npc-${station.npc}`, 'idle'));
        this.stationSprites.set(key, sprite);
      }
      const open = isOpen(station.npc, view.phase);
      sprite.setVisible(open);
      if (!open || !this.onScreen(station.x, station.y, 24)) continue;
      const here = near === station.npc;
      // At a Stanowisko only its prompt: the names of the next ones would cover it.
      if ((near && !here) || hook) continue;
      // In a Fala the fight matters more than who stands where.
      if (view.phase === 'wave' && !here) continue;
      const at = this.toScreen(station.x, station.y - sprite.displayHeight - 4);
      const price = this.data_.garlicPrice();
      this.hud.tag(`station-${key}`, at.x, at.y, `${here}-${price}`, () => stationLabel(station.npc, here, price));
    }
  }

  private draw(delta: number): void {
    const latest = this.snapshots.latest;
    const moment = this.snapshots.around(this.renderTime());
    if (!latest || !moment) return;
    this.hud.beginWorld();
    const { from, to, part } = moment;
    const mix = (a: number, b: number): number => a + (b - a) * part;
    this.drawPlayers(latest, from, to, mix);
    this.beams.clear();
    this.bars.clear();
    this.arrows.clear();
    this.drawVampires(from.vampires, to.vampires, mix);
    this.drawFolders(latest.folders);
    this.drawEffects(latest);
    this.drawThreats(from.threats, to.threats, mix);
    for (const [id, block] of this.blocks) block.setVisible(!latest.broken.includes(id));
    this.drawRevives(latest);
    this.drawStations(latest);
    this.drawHooks(latest);
    this.follow(latest);
    this.drawMarks();
    this.drawFallen(latest);
    this.drawLast(latest);
    this.drawLabels(latest);
    this.hud.endWorld();
    const own = this.predictor.character;
    this.hud.render(
      {
        view: latest,
        you: this.you,
        districtName: this.data_.districtName,
        watching: this.watching,
        canDash: Boolean(own?.mover.canDash),
        station: this.nearStation(),
        near: latest.players.map((player) => this.stationNear(latest, player.x, player.y)),
        garlicPrice: this.data_.garlicPrice(),
      },
      delta,
    );
  }

  /** The last vampire of a Fala: a mark over it, or, out of sight, an arrow at the edge of the screen toward it. */
  private drawLast(view: MatchView): void {
    const sprite = view.last === null ? undefined : this.vampires.get(view.last);
    if (!sprite) return;
    const { x, y } = sprite;
    const middle = y - sprite.displayHeight / 2;
    if (this.onScreen(x, middle)) {
      // Over the name of an Elitarny.
      const at = this.toScreen(x, y - sprite.displayHeight - (view.vampires.some(({ id, elite }) => id === view.last && elite) ? 16 : 4));
      this.hud.tag('last', at.x, at.y, 'near', () => lastLabel(false));
      return;
    }
    const arrow = this.edgeArrow(x, middle, LAST_COLOR);
    if (!arrow) return;
    const at = this.besideArrow(arrow, 50);
    this.hud.tag('last', at.x, at.y, 'far', () => lastLabel(true));
  }

  /** The NPC a player stands at, in a Przerwa. */
  private stationNear(view: MatchView, x: number, y: number): StationNpc | null {
    if (view.phase !== 'break') return null;
    return view.stations.find((station) => Math.abs(station.x - x) <= SHOP.reach * 2 && Math.abs(station.y - y) <= TILE * 2)?.npc ?? null;
  }

  private drawEffects(view: MatchView): void {
    const graphics = this.effects.clear();
    for (const box of view.clouds) graphics.fillStyle(0xd8f0a0, 0.35).fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
    for (const box of view.trails) graphics.fillStyle(0xe2243e, 0.25).fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
    view.cloves.forEach(({ x, y, mine }, index) => {
      const clove = (this.cloveImages[index] ??= this.add.image(0, 0, 'garlic').setDepth(3).setScale(0.45));
      clove.setVisible(true).setPosition(x, y).setRotation(mine ? 0 : this.time.now / 90).setAlpha(mine ? 0.8 : 1);
    });
    for (const clove of this.cloveImages.slice(view.cloves.length)) clove.setVisible(false);
    view.helpers.forEach(({ kind, owner, x, y }, index) => {
      const image = (this.helperImages[index] ??= this.add.image(0, 0, 'wreath').setDepth(2).setOrigin(0.5, 1));
      image.setVisible(true).setTexture(kind === 'wreath' ? 'wreath' : 'decor-diyas', 0).setPosition(x, y);
      const color = Phaser.Display.Color.HexStringToColor(PLAYER_COLORS[owner % PLAYER_COLORS.length]!).color;
      graphics.lineStyle(1, color, 0.6).strokeCircle(x, y - TILE / 2, UPGRADE_EFFECTS.helper.reach);
    });
    for (const image of this.helperImages.slice(view.helpers.length)) image.setVisible(false);
  }

  private drawFolders(folders: MatchView['folders']): void {
    folders.forEach(({ x, y }, index) => {
      const folder = (this.folders[index] ??= this.add.image(0, 0, 'folder').setDepth(3));
      folder.setVisible(true).setPosition(x, y).setRotation(this.time.now / 140);
    });
    for (const folder of this.folders.slice(folders.length)) folder.setVisible(false);
  }

  private drawVampires(from: VampireView[], to: VampireView[], mix: (a: number, b: number) => number): void {
    const seen = new Set<number>();
    for (const vampire of to) {
      seen.add(vampire.id);
      const before = from.find(({ id }) => id === vampire.id) ?? vampire;
      const key = vampire.boss ? BOSS_SPRITES[vampire.boss] : vampireSheet(vampire.type);
      let sprite = this.vampires.get(vampire.id);
      if (!sprite) {
        sprite = this.add.sprite(0, 0, key).setOrigin(0.5, 1).setDepth(1);
        if (vampire.type === 'waterVampire') sprite.setTint(0x6fa8c8);
        this.vampires.set(vampire.id, sprite);
      }
      const x = mix(before.x, vampire.x);
      const y = mix(before.y, vampire.y);
      sprite.setPosition(x, y).setFlipX(vampire.facing < 0);
      // A boss up as a bat shows its dive, but does not crouch for it.
      const away = vampire.move === 'bat' || vampire.move === 'fly';
      this.crouch(sprite, 1, vampire.landing !== null && !vampire.bat && !away);
      if (vampire.landing) this.drawLanding(vampire.landing.x, vampire.landing.y, vampire.boss !== null);
      const alpha = vampire.emerging ? 0.4 : vampire.hidden ? Math.max(HEDGE_VAMPIRE.alpha, 0.12) : away ? 0.5 : 1;
      // Just hit, armour down: it blinks while nothing hurts it, as the Strażnik in the story (GuardVampire).
      const blink = vampire.shaken && Math.floor(this.time.now / SHAKEN_BLINK) % 2 === 0;
      sprite.setAlpha(blink ? alpha * 0.35 : alpha);
      if (vampire.elite) {
        // Elitarny: its own colour, and what it can do over its head (§5.7).
        const { elite, tired } = vampire;
        sprite.setTint(tired ? 0x9a8ca6 : ELITE_TINTS[elite]);
        const height = sprite.displayHeight;
        if (elite === 'armoured' && vampire.armour > 0) this.beams.lineStyle(2, ELITE_TINTS.armoured, 0.9).strokeEllipse(x, y - height / 2, sprite.displayWidth * 0.9, height * 1.15);
        if (tired) {
          // Out of breath: drops of sweat fly off it.
          const step = (this.time.now / 500 + vampire.id * 0.37) % 1;
          for (const side of [-1, 1]) this.beams.fillStyle(0x9fe0ff, 1 - step).fillRect(x + side * (6 + step * 8), y - height + step * 8, 2, 3);
        }
        if (this.onScreen(x, y, 24) && !vampire.emerging) {
          const at = this.toScreen(x, y - height - 4);
          this.hud.tag(`elite-${vampire.id}`, at.x, at.y, `${elite}-${tired}`, () => eliteName(elite, tired), 'foe');
        }
      }
      if (vampire.move) {
        this.drawBoss(vampire, sprite, key, x, y);
        continue;
      }
      const animation = this.animationOf(key, vampireAnimations({ ...vampire, bare: vampire.armour === 0 }));
      if (animation) sprite.play(animation, true);
      if (vampire.light !== null) this.drawLight(x, y, vampire.facing, mix(before.light ?? vampire.light, vampire.light));
    }
    this.dropVampires(seen);
    this.drawLines((id) => this.vampires.get(id));
  }

  /** A boss: the animation of its move, "!" before an attack, and its hits in a bar. */
  private drawBoss(vampire: VampireView, sprite: Phaser.GameObjects.Sprite, key: string, x: number, y: number): void {
    const move = vampire.move!;
    const names = bossAnimations(move);
    // The Komendant without his armour.
    const bare = vampire.boss === 'commander' && vampire.armour === 0 ? names.map((name) => `bare-${name}`) : [];
    const animation = this.animationOf(key, [...bare, ...names]);
    if (animation) sprite.play(animation, true);
    this.warn(vampire.id, move, x, y - sprite.displayHeight - 2);
    const most = Math.max(this.bossHits.get(vampire.id) ?? 0, vampire.hits);
    this.bossHits.set(vampire.id, most);
    this.drawBar(x, y - sprite.displayHeight - 10, vampire.hits / most);
  }
}

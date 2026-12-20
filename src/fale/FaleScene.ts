import { DEFAULT_LOOK } from '../sim/looks';
import { keepLookSheets, lookSheet } from './lookSheets';
import Phaser from 'phaser';
import { HEDGE_VAMPIRE, HEROINE, LIGHT_VAMPIRE, MATCH, SHOP, TILE, UPGRADE_EFFECTS, WAVES, WISP } from '../config/gameplay';
import { boxAt, type Box } from '../core/box';
import { animationKey, backgroundKey, type AssetManifest } from '../core/assets';
import type { InputState } from '../core/input';
import type { InteractLook, TouchControls } from '../ui/touchControls';
import type { District, StationNpc } from '../district/types';
import { blockTile, greyBlocks, ZoneLayout } from '../district/zones';
import { decorKey, OBJECTS } from '../level/objects';
import { framedCanvas, pictureInColor, pictureKey } from '../level/picture';
import { isSolid, TERRAIN_FRAMES, terrainFrame } from '../level/terrain';
import { backdropFrame, textureAt } from '../level/textures';
import { Background } from '../world/Background';
import { SnapshotBuffer } from '../sim/interpolation';
import { freeHook, type MatchEvent } from '../sim/match';
import { reaches, type PlayerInput } from '../sim/player';
import { isWarning, type BossMove } from '../core/bossBrain';
import type { WaveBoss } from '../sim/waves';
import { signalText } from '../sim/signals';
import { Predictor } from '../sim/prediction';
import type { MatchView, PlayerView, ServerMessage, VampireView } from '../sim/protocol';
import type { FaleConnection, FaleMessage } from './connection';
import { PLAYER_COLORS, playerColor, signalIcon, uiIcon, type UiIcon } from './ui';
import { REFUSALS } from './shopScreens';
import { accessoryOf, breathReach, type ClassId } from '../sim/classes';
import { levelOf } from '../sim/upgrades';
import { hookLabel, playerLabel, stationLabel, type FaleHud, type ToastKind } from './hud';
import { create } from '../ui/dom';
import type { SoundKey } from '../config/sounds';
import { crumbs, pigmentBurst } from '../world/effects';

/** How far in the past the others are drawn, so there are always two snapshots to draw between. */
const INTERPOLATION = 100;
const DOWNED_TINT = 0x8a8a8a;
const FONT = { fontFamily: '"Jersey 10"', fontSize: '16px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 };
/** At most this many steps of her own in one drawn frame, after a stall. */
const MOST_STEPS = 5;
/** The Stanowiska stand in a Przerwa; Dadi keeps hers open in a Fala too, for Czosnek (§7.1). */
const isOpen = (npc: StationNpc, phase: MatchView['phase']): boolean => phase === 'break' || (npc === 'dadi' && phase === 'wave');
/** ms of each half of a blink of a vampire that nothing hurts for now. */
const SHAKEN_BLINK = 90;
/** The backdrop is darker than the terrain, as in a Poziom. */
const BACKDROP_TINT = 0xcfc6d2;


export interface FaleSceneData {
  connection: FaleConnection;
  welcome: Extract<ServerMessage, { type: 'welcome' }>;
  district: District;
  /** Events the page shows around the game, e.g. the end of the match. */
  onEvent: (event: MatchEvent, view: MatchView) => void;
  /** Read every frame: the settings may change in the pause. */
  settings: { mutePings: boolean };
  /** Interakcja at a Stanowisko in a Przerwa (§7.1). */
  openStation: (npc: StationNpc) => void;
  hud: FaleHud;
  /** Her price of a Czosnek now, when Dadi sells it. */
  garlicPrice: () => number | null;
  /** The name of the Dzielnica, for the start. */
  districtName: string;
  playSound: (key: SoundKey) => void;
}

/** A Ping on the map, or an emotka over a player, for a while. */
interface Mark {
  id: number;
  player: number;
  text: string;
  icon: UiIcon;
  x: number;
  y: number;
  /** Emotki follow their player. */
  follows: boolean;
  left: number;
}

const MARK_TIME = { ping: 3500, emote: 2200 } as const;

const BOSS_SPRITES: Record<WaveBoss, string> = {
  trytytkaMasked: 'boss-trytytka-mask',
  trytytka: 'boss-trytytka',
  izabela: 'boss-izabela',
  vladimir: 'boss-vladimir',
};

/** Animations of the story's boss sheets for moves that have none of their own name. */
const BOSS_LOOKS: Partial<Record<BossMove, string[]>> = {
  rest: ['run', 'idle'],
  glide: ['run', 'idle'],
  escape: ['jump', 'run'],
  dashWarning: ['crouch'],
  dash: ['run'],
  flashWarning: ['camera'],
  flash: ['camera'],
  flyWarning: ['bat'],
  fly: ['bat'],
  batWarning: ['bat'],
  dive: ['jump', 'bat'],
  summonWarning: ['summon'],
  hover: ['summon'],
  land: ['jump'],
  shieldWarning: ['shield'],
};

interface Figure {
  /** Her Postać's sheet (§2). */
  sheet: string;
  sprite: Phaser.GameObjects.Sprite;
  /** Of her Klasa, over the sprite (§17.6). */
  accessory: Phaser.GameObjects.Sprite | null;
  cloud: Phaser.GameObjects.Sprite;
  ring: Phaser.GameObjects.Ellipse;
}

/**
 * A Mecz of Fale as the server tells it (§11.1): her own Postać moves at once with her buttons and is corrected
 * by the server's word; the others and the vampires are drawn a little in the past, between two snapshots.
 */
export class FaleScene extends Phaser.Scene {
  private readonly controls: InputState;
  private readonly touch: TouchControls;
  private data_!: FaleSceneData;
  private you = 0;
  private predictor!: Predictor;
  private readonly snapshots = new SnapshotBuffer<MatchView>();
  private frame = 0;
  private behind = 0;
  private stopListening: (() => void) | null = null;
  private figures: Figure[] = [];
  private readonly vampires = new Map<number, Phaser.GameObjects.Sprite>();
  private readonly blocks = new Map<string, Phaser.GameObjects.Image>();
  private readonly folders: Phaser.GameObjects.Image[] = [];
  /** The theme's layers behind the Dzielnica, when it has a theme. */
  private background: Background | null = null;
  private beams!: Phaser.GameObjects.Graphics;
  /** Bars of Wskrzeszenie, over the players. */
  private bars!: Phaser.GameObjects.Graphics;
  /** Arrows at the edge of the screen to the fallen and to Pingi. */
  private arrows!: Phaser.GameObjects.Graphics;
  private marks: Mark[] = [];
  /** NPC at their Stanowiska, shown in a Przerwa. */
  private stationSprites = new Map<string, Phaser.GameObjects.Sprite>();
  /** Ząbki, Chmury, the trail of Czerwień and the Pomocnicy (§7). */
  private effects!: Phaser.GameObjects.Graphics;
  private cloveImages: Phaser.GameObjects.Image[] = [];
  private helperImages: Phaser.GameObjects.Image[] = [];
  /** Haczyki of the Dzielnica with their Strefa, as the server knows them, and how they are drawn. */
  private hooks: { x: number; y: number; zone: string | null; sprite: Phaser.GameObjects.Image }[] = [];
  private hookMarks!: Phaser.GameObjects.Graphics;
  /** Dymki of bosses and their "!" before an attack, by vampire. */
  private bossLines: { id: number; label: Phaser.GameObjects.Text; left: number }[] = [];
  private bossWarnings = new Map<number, Phaser.GameObjects.Text>();
  /** The most hits a boss has had, for its bar. */
  private bossHits = new Map<number, number>();
  private onionIcons: Phaser.GameObjects.Image[] = [];
  /** Wyłączona: whom she watches (§3.2), and the last direction pressed to change it. */
  private watching: number | null = null;
  private lastDirection: -1 | 0 | 1 = 0;
  private hud!: FaleHud;
  private markId = 0;
  /** Vampires the server has beaten: their sprites go out with paint, not in silence. */
  private readonly dying = new Map<number, 'defeated' | 'crumbled'>();
  /** When a sound was last played, so a crowd of vampires does not make a wall of it. */
  private readonly heard = new Map<SoundKey, number>();

  constructor(input: InputState, touch: TouchControls) {
    super('fale');
    this.controls = input;
    this.touch = touch;
  }

  init(data: FaleSceneData): void {
    this.data_ = data;
    this.hud = data.hud;
    this.you = data.welcome.you;
    this.predictor = new Predictor(data.district);
    this.snapshots.clear();
    this.frame = 0;
    this.behind = 0;
    this.figures = [];
    this.marks = [];
    this.onionIcons = [];
    this.stationSprites.clear();
    this.cloveImages = [];
    this.helperImages = [];
    this.hooks = [];
    this.bossLines = [];
    this.bossWarnings.clear();
    this.bossHits.clear();
    this.watching = null;
    this.vampires.clear();
    this.dying.clear();
    this.heard.clear();
    this.blocks.clear();
    this.folders.length = 0;
    this.background = null;
  }

  create(): void {
    keepLookSheets(this, this.data_.welcome.looks);
    this.cameras.main.setBackgroundColor('#2b2235');
    this.drawDistrict(this.data_.district);
    this.beams = this.add.graphics().setDepth(1);
    this.bars = this.add.graphics().setDepth(5);
    this.effects = this.add.graphics().setDepth(2);
    this.hookMarks = this.add.graphics().setDepth(3);
    this.arrows = this.add.graphics().setScrollFactor(0).setDepth(9);
    this.stopListening = this.data_.connection.listen((message) => this.receive(message));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopListening?.();
      this.stopListening = null;
    });
  }

  private receive(message: FaleMessage): void {
    if (message.type !== 'snapshot') return;
    const { view } = message;
    this.snapshots.push(performance.now(), view);
    const me = view.players[this.you];
    if (message.me && me) this.predictor.reconcile(message.ack, message.me, me.garlic, me.state, view.broken);
    for (const event of message.events) {
      this.announce(event);
      this.data_.onEvent(event, view);
    }
  }

  /** As a Poziom is drawn (see AreaWorld): its theme's background, backdrop, textured terrain and decor; never in colour. */
  private drawDistrict(district: District): void {
    const { terrain, theme, skin, backdrop } = district;
    const textures = district.textures ?? [];
    const manifest = this.cache.json.get('asset-manifest') as AssetManifest;
    const themed = (key: string): string => (this.textures.exists(`${key}-${theme}`) ? `${key}-${theme}` : key);
    const sheetOf = (id: string): string => manifest.textures[id]?.sheet ?? themed('terrain');
    const makeMap = (sheets: readonly string[], rows: readonly string[], tile: (column: number, row: number) => number): Phaser.Tilemaps.TilemapLayer => {
      const map = this.make.tilemap({ data: rows.map((row, r) => Array.from(row, (_, c) => tile(c, r))), tileWidth: TILE, tileHeight: TILE });
      sheets.forEach((sheet, index) => map.addTilesetImage(`${index}`, sheet, TILE, TILE, 0, 0, index * TERRAIN_FRAMES));
      return map.createLayer(0, map.tilesets, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    };

    if (theme !== undefined) {
      const key = backgroundKey(manifest, theme, false);
      this.background = new Background(this, { back: this.cameras.main, sendBack: () => undefined }, key, manifest.backgrounds[key]!);
    }
    if (backdrop?.some((row) => /[^.]/.test(row))) {
      const layer = makeMap(textures.map(sheetOf), backdrop, (c, r) => {
        const id = textureAt(backdrop, textures, c, r);
        if (id === null) return -1;
        return textures.indexOf(id) * TERRAIN_FRAMES + backdropFrame(backdrop, c, r, manifest.textures[id]?.inset === true);
      });
      // Darker than the terrain, so it is clear what can be stood on.
      layer.setDepth(-0.8).forEachTile((tile) => (tile.tint = BACKDROP_TINT));
    }
    makeMap([themed('terrain'), ...textures.map(sheetOf)], terrain, (c, r) => {
      if (!isSolid(district, c, r)) return -1;
      const id = textureAt(skin, textures, c, r);
      return (id === null ? 0 : textures.indexOf(id) + 1) * TERRAIN_FRAMES + terrainFrame(district, c, r);
    });
    for (const object of district.objects) {
      if (object.type !== 'decor') continue;
      const decor = this.add.sprite(object.x, object.y, decorKey(object.decorId, (key) => this.textures.exists(key))).setOrigin(0.5, 1).setDepth(-0.5);
      const alive = animationKey(decor.texture.key, 'loop');
      if (this.anims.exists(alive)) decor.play(alive);
      if (object.image) this.hangPicture(decor, object.image, pictureInColor(object.decorId, false));
    }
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
    this.cameras.main.setBounds(0, 0, terrain[0]!.length * TILE, terrain.length * TILE);
  }

  /** An uploaded picture, framed, in place of the decor's own sheet once it is ready. */
  private hangPicture(decor: Phaser.GameObjects.Sprite, url: string, inColor: boolean): void {
    const key = pictureKey(url, inColor);
    const show = (): void => {
      if (decor.active) decor.setTexture(key).setOrigin(0.5, 1);
    };
    if (this.textures.exists(key)) return show();
    framedCanvas(url, inColor)
      .then((canvas) => {
        if (!this.textures.exists(key)) this.textures.addCanvas(key, canvas);
        show();
      })
      .catch(() => console.warn('Nie wczytano wgranej grafiki.'));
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
      case 'placed':
        if (mine) say(event.kind === 'wreath' ? 'Wianek zawieszony' : 'Lampka zapalona', 'good');
        return;
      case 'healed':
        if (mine) say('+1 serce od lampki', 'good', 'heart');
        return;
      case 'away':
        if (!mine) say(`${nick}: rozłączenie, czekamy do 60 s`, 'info');
        return;
      case 'back':
        if (!mine) say(`${nick} wraca!`, 'good');
        return;
      case 'gone':
        if (!mine) say(`${nick} opuszcza mecz`, 'plain');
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

  /** A sound, but not the same one twice within a moment; a Fala's vampires come out every half second at most. */
  private playEffect(key: SoundKey): void {
    const now = performance.now();
    if (now - (this.heard.get(key) ?? -Infinity) < (key === 'spawn' ? 500 : 70)) return;
    this.heard.set(key, now);
    this.data_.playSound(key);
  }

  /** A beaten vampire bursts into paint and its soul flies home, as in the story (AreaWorld.defeat). */
  private vampireGone(sprite: Phaser.GameObjects.Sprite, how: 'defeated' | 'crumbled'): void {
    const x = sprite.x;
    const middle = sprite.y - sprite.displayHeight / 2;
    const visible = this.onScreen(x, middle, 32);
    if (how === 'crumbled') {
      if (visible) crumbs(this, x, middle);
      sprite.destroy();
      return;
    }
    if (visible) {
      this.playEffect('stomp');
      pigmentBurst(this, x, middle);
      if (this.textures.exists('wisp')) {
        const wisp = this.add.image(x, sprite.y - sprite.displayHeight, 'wisp').setDepth(3).setAlpha(0.9);
        this.tweens.add({ targets: wisp, y: wisp.y - WISP.rise, x: x + (Math.random() * 2 - 1) * 12, alpha: 0, duration: WISP.time, ease: 'Sine.easeOut', onComplete: () => wisp.destroy() });
      }
    }
    // A flash of white and a squash to the ground before it is gone.
    sprite.anims.stop();
    sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.tweens.add({ targets: sprite, scaleY: 0.2, scaleX: 1.3, alpha: 0, duration: 180, ease: 'Quad.easeIn', onComplete: () => sprite.destroy() });
  }

  private bossLine(id: number, text: string): void {
    const label = this.add.text(0, 0, text, { ...FONT, fontSize: '12px', color: '#2a1426', strokeThickness: 0, backgroundColor: '#ffebc9', padding: { x: 4, y: 2 } });
    this.bossLines.push({ id, label: label.setOrigin(0.5, 1).setDepth(8), left: 2600 });
  }

  /** Ognik duszy: what is left of a beaten boss flies up (Rozdział II §15a). */
  private soul(x: number, y: number): void {
    const wisp = this.add.image(x, y, 'wisp').setDepth(6).setScale(2);
    this.tweens.add({ targets: wisp, y: y - 80, alpha: 0, duration: 1800, ease: 'Sine.easeIn', onComplete: () => wisp.destroy() });
  }

  private mark(event: Extract<MatchEvent, { type: 'signal' }>): void {
    if (event.player !== this.you && this.data_.settings.mutePings) return;
    const follows = event.kind === 'emote';
    // One emotka at a time over a player.
    this.marks = this.marks.filter((mark) => !(follows && mark.follows && mark.player === event.player));
    this.marks.push({ id: this.markId++, player: event.player, text: signalText(event), icon: signalIcon(event), x: event.x, y: event.y, follows, left: MARK_TIME[event.kind] });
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
      this.touch.setInteractLook(this.interactLook());
    }
    this.draw(delta);
    if (this.background) {
      const camera = this.cameras.main;
      const scrollY = camera.clampY(camera.scrollY);
      this.background.update(camera, camera.clampX(camera.scrollX), this.data_.district.terrain.length * TILE - camera.height - scrollY);
    }
  }

  /** Her buttons, one input every step of the server: played here at once and sent (§11.1). */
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
    this.behind = Math.min(this.behind + delta, MOST_STEPS * MATCH.stepMs);
    const frozen = phase === undefined || phase === 'countdown' || phase === 'over' || Boolean(this.snapshots.latest?.pause);
    while (this.behind >= MATCH.stepMs) {
      this.behind -= MATCH.stepMs;
      // A press shorter than a step still counts.
      const buttons: PlayerInput = {
        direction: input.direction,
        jump: input.consume('jump') || input.isHeld('jump'),
        dash: input.consume('dash') || input.isHeld('dash'),
        breath: input.consume('breath') || input.isHeld('breath'),
        interact: input.isHeld('interact'),
        vanish: input.consume('vanish') || input.isHeld('vanish'),
        swap: input.consume('swap') || input.isHeld('swap'),
      };
      this.frame++;
      const moved = this.predictor.step(this.frame, buttons, frozen, this.surroundings(buttons.interact));
      if (moved?.jumped) this.playEffect('jump');
      if (moved?.dashed) this.playEffect('dash');
      if (moved?.breathed) this.playEffect('breath');
      this.data_.connection.send({ type: 'input', frame: this.frame, ...buttons });
    }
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
    if (station) return { label: 'Kup', icon: station === 'dadi' ? 'garlic' : 'bag' };
    if (view.phase === 'break' && !me.ready && levelOf(me.upgrades, 'hurry') === 0) return { label: 'Gotowe', icon: 'check' };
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
        sprite = this.add.sprite(station.x, station.y, `npc-${station.npc}`, 0).setOrigin(0.5, 1).setDepth(2);
        if (this.anims.exists(animationKey(`npc-${station.npc}`, 'idle'))) sprite.play(animationKey(`npc-${station.npc}`, 'idle'));
        this.stationSprites.set(key, sprite);
      }
      const open = isOpen(station.npc, view.phase);
      sprite.setVisible(open);
      if (!open || !this.onScreen(station.x, station.y, 24)) continue;
      const here = near === station.npc;
      // At a Stanowisko only its prompt: the names of the next ones would cover it.
      if ((near && !here) || hook) continue;
      const at = this.toScreen(station.x, station.y - sprite.displayHeight - 4);
      const price = this.data_.garlicPrice();
      this.hud.tag(`station-${key}`, at.x, at.y, `${here}-${price}`, () => stationLabel(station.npc, here, price));
    }
  }

  /** Where the others are now, as drawn: whom she may revive and whose heads she may bounce off. */
  private surroundings(interact: boolean): { reviving: boolean; heads: Box[] } {
    const own = this.predictor.character;
    const moment = this.snapshots.around(performance.now() - INTERPOLATION);
    if (!own || !moment || own.state !== 'standing') return { reviving: false, heads: [] };
    const { from, to, part } = moment;
    const others = to.players
      .map((player, index) => {
        const before = from.players[index] ?? player;
        return { index, state: player.state, away: player.away, x: before.x + (player.x - before.x) * part, y: before.y + (player.y - before.y) * part };
      })
      .filter(({ index }) => index !== this.you);
    const feet = own.mover.body;
    return {
      reviving: interact && others.some((other) => other.state === 'downed' && other.away === 0 && reaches(feet, other)),
      heads: others.filter(({ state, away }) => state === 'standing' && away === 0).map(({ x, y }) => boxAt(x, y, HEROINE.body.width, HEROINE.body.height)),
    };
  }

  private figure(index: number, classId: ClassId): Figure {
    const color = Phaser.Display.Color.HexStringToColor(PLAYER_COLORS[index % PLAYER_COLORS.length]!).color;
    const sheet = this.figures[index]?.sheet ?? lookSheet(this, this.data_.welcome.looks[index] ?? DEFAULT_LOOK);
    const accessory = accessoryOf(classId);
    return (this.figures[index] ??= {
      sheet,
      ring: this.add.ellipse(0, 0, 18, 5).setStrokeStyle(2, color).setDepth(1.9),
      sprite: this.add.sprite(0, 0, sheet).setOrigin(0.5, 1).setDepth(2),
      accessory: accessory === null ? null : this.add.sprite(0, 0, accessory, 0).setOrigin(0.5, 1).setDepth(2),
      cloud: this.add.sprite(0, 0, 'breath').setOrigin(0, 0.5).setDepth(3).play(animationKey('breath', 'loop')),
    });
  }

  private draw(delta: number): void {
    const latest = this.snapshots.latest;
    const moment = this.snapshots.around(performance.now() - INTERPOLATION);
    if (!latest || !moment) return;
    this.hud.beginWorld();
    const { from, to, part } = moment;
    const mix = (a: number, b: number): number => a + (b - a) * part;
    // Between her last two steps: the time left over is that part of the next one.
    const drawn = this.predictor.drawnAt(Math.min(1, this.behind / MATCH.stepMs));
    latest.players.forEach((current, index) => {
      const own = index === this.you ? this.predictor.character : null;
      const after = to.players[index] ?? current;
      const before = from.players[index] ?? after;
      const view: PlayerView = own
        ? {
            ...current,
            x: drawn?.x ?? own.mover.body.x + this.predictor.offsetX,
            y: drawn?.y ?? own.mover.body.y + this.predictor.offsetY,
            velocityX: own.mover.body.velocityX,
            velocityY: own.mover.body.velocityY,
            facing: own.mover.facing,
            onGround: own.mover.body.blocked.down,
            breathing: own.breath.active,
          }
        : { ...after, x: mix(before.x, after.x), y: mix(before.y, after.y) };
      this.drawPlayer(index, view);
    });
    this.beams.clear();
    this.bars.clear();
    this.arrows.clear();
    this.drawVampires(from.vampires, to.vampires, mix);
    this.drawFolders(latest.folders);
    this.drawEffects(latest);
    for (const [id, block] of this.blocks) block.setVisible(!latest.broken.includes(id));
    // The bar of a Wskrzeszenie over the helpers too.
    latest.players.forEach((player, index) => {
      const figure = this.figures[index];
      if (!player.reviving || !figure) return;
      const fallen = latest.players.filter(({ state }, at) => state === 'downed' && at !== index).sort((a, b) => b.revive - a.revive)[0];
      if (fallen && fallen.revive > 0) this.drawBar(figure.sprite.x, figure.sprite.y - 40, fallen.revive);
    });
    this.drawStations(latest);
    this.drawHooks(latest);
    this.follow(latest);
    this.drawMarks();
    this.drawFallen(latest);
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

  /** Where on the page a place of the world is drawn, in CSS px. */
  private toScreen(x: number, y: number): { x: number; y: number } {
    const camera = this.cameras.main;
    const box = this.game.canvas.getBoundingClientRect();
    const scale = box.width / this.scale.width;
    return { x: box.left + (x - camera.worldView.x) * camera.zoom * scale, y: box.top + (y - camera.worldView.y) * camera.zoom * scale };
  }

  /** On screen, with a margin. */
  private onScreen(x: number, y: number, margin = 0): boolean {
    const view = this.cameras.main.worldView;
    return x >= view.x - margin && x <= view.right + margin && y >= view.y - margin && y <= view.bottom + margin;
  }

  /** The NPC a player stands at, in a Przerwa. */
  private stationNear(view: MatchView, x: number, y: number): StationNpc | null {
    if (view.phase !== 'break') return null;
    return view.stations.find((station) => Math.abs(station.x - x) <= SHOP.reach * 2 && Math.abs(station.y - y) <= TILE * 2)?.npc ?? null;
  }

  /** Nick and hearts over the others; she sees hers in the corner. */
  private drawLabels(view: MatchView): void {
    view.players.forEach((player, index) => {
      const figure = this.figures[index];
      if (index === this.you || !figure || player.state === 'out' || !figure.sprite.visible) return;
      const { x, y } = figure.sprite;
      if (!this.onScreen(x, y, 16)) return;
      const at = this.toScreen(x, y - 34);
      const key = JSON.stringify([player.nick, player.hearts, player.maxHearts, player.state, player.rising, Math.ceil(player.downedLeft / 1000), Math.ceil(player.away / 1000)]);
      this.hud.tag(`player-${index}`, at.x, at.y, key, () => playerLabel(index, player));
    });
  }

  /** The camera on her, or, while she is out, on a friend she picks with ← → (§3.2). */
  private follow(view: MatchView): void {
    const me = view.players[this.you];
    const figure = this.figures[this.you];
    if (!me || !figure) return;
    if (me.state !== 'out') {
      this.watching = null;
      this.cameras.main.centerOn(figure.sprite.x, figure.sprite.y - 40);
      return;
    }
    const standing = view.players.flatMap((player, index) => (player.state !== 'out' && player.away === 0 && index !== this.you ? [index] : []));
    const direction = this.controls.direction;
    if (this.watching === null || !standing.includes(this.watching)) this.watching = standing[0] ?? null;
    if (direction !== 0 && direction !== this.lastDirection && standing.length > 0 && this.watching !== null) {
      const at = standing.indexOf(this.watching);
      this.watching = standing[(at + direction + standing.length) % standing.length]!;
    }
    this.lastDirection = direction;
    const watched = this.watching === null ? null : this.figures[this.watching];
    if (watched) this.cameras.main.centerOn(watched.sprite.x, watched.sprite.y - 40);
  }

  private drawMarks(): void {
    const delta = this.game.loop.delta;
    this.marks = this.marks.filter((mark) => {
      mark.left -= delta;
      if (mark.left <= 0) return false;
      const figure = this.figures[mark.player];
      const x = mark.follows && figure ? figure.sprite.x : mark.x;
      const y = mark.follows && figure ? figure.sprite.y - 44 : mark.y;
      const color = playerColor(mark.player);
      if (!this.onScreen(x, y, 8)) {
        if (!mark.follows) this.edgeArrow(x, y - 16, color);
        return true;
      }
      const at = this.toScreen(x, y);
      const nick = this.nickOf(mark.player);
      this.hud.tag(`mark-${mark.id}`, at.x, at.y, `${mark.id}`, () => {
        const node = mark.follows
          ? create('div', { className: 'fh-emote' }, uiIcon(mark.icon, { scale: 2, alt: mark.text }))
          : create('div', { className: 'fh-ping' }, create('span', { className: 'fh-ping-text' }, `${mark.player === this.you ? 'Ty' : nick}: ${mark.text}`), uiIcon(mark.icon, { scale: 3 }), create('span', { className: 'fh-ping-stem' }));
        node.style.setProperty('--player', color);
        if (mark.left < 400) node.classList.add('fading');
        return node;
      });
      return true;
    });
  }

  /** Friends down and out of sight: a plate at the edge, toward them (§10). */
  private drawFallen(view: MatchView): void {
    const camera = this.cameras.main;
    const box = this.game.canvas.getBoundingClientRect();
    const edges: Parameters<FaleHud['drawEdges']>[0] = [];
    const me = this.figures[this.you];
    view.players.forEach((player, index) => {
      const figure = this.figures[index];
      if (index === this.you || player.state !== 'downed' || player.rising || player.away > 0 || !figure || !me) return;
      const { x, y } = figure.sprite;
      if (this.onScreen(x, y - 16)) return;
      const center = camera.worldView.centerX;
      const top = Phaser.Math.Clamp(this.toScreen(x, y - 16).y, box.top + 150, box.bottom - 140);
      const tiles = Math.round(Math.hypot(x - me.sprite.x, y - me.sprite.y) / TILE);
      edges.push({ index, nick: player.nick, left: player.downedLeft, tiles, side: x < center ? 'left' : 'right', top });
    });
    this.hud.drawEdges(edges);
  }

  /** A triangle at the edge of the screen pointing to a place outside it. */
  private edgeArrow(x: number, y: number, color: string): void {
    const camera = this.cameras.main;
    const view = camera.worldView;
    if (view.contains(x, y)) return;
    const margin = 14;
    const width = camera.width;
    const height = camera.height;
    const screenX = Phaser.Math.Clamp(x - view.x, margin, width - margin);
    const screenY = Phaser.Math.Clamp(y - view.y, margin, height - margin);
    const angle = Math.atan2(y - (view.y + height / 2), x - (view.x + width / 2));
    const point = (turn: number, length: number): [number, number] => [screenX + Math.cos(angle + turn) * length, screenY + Math.sin(angle + turn) * length];
    this.arrows.fillStyle(Phaser.Display.Color.HexStringToColor(color).color, 0.95);
    this.arrows.lineStyle(2, 0x2a1426, 1);
    const [ax, ay] = point(0, 9);
    const [bx, by] = point(2.5, 8);
    const [cx, cy] = point(-2.5, 8);
    this.arrows.fillTriangle(ax, ay, bx, by, cx, cy).strokeTriangle(ax, ay, bx, by, cx, cy);
  }

  private drawPlayer(index: number, player: PlayerView): void {
    const { sheet, sprite, accessory, cloud, ring } = this.figure(index, player.classId);
    const visible = player.state !== 'out';
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    sprite.setVisible(visible).setPosition(x, y).setFlipX(player.facing < 0);
    // Zniknięcie: see-through and bluish for the players, gone for the vampires (§7.3).
    const blink = player.invulnerable && player.vanishLeft === 0 && Math.floor(this.time.now / 90) % 2 === 0;
    // Disconnected: a pale silhouette where she was (§11.4).
    const away = player.away > 0;
    const tint = away ? 0x9a9aa8 : player.vanished ? 0x8fc8ff : this.tintOf(player);
    sprite.setTint(tint).setAlpha(away ? 0.3 : player.vanished ? 0.4 : blink ? 0.3 : 1);
    if (player.state === 'downed' && player.revive > 0) this.drawBar(x, y - 40, player.revive);
    const onion = (this.onionIcons[index] ??= this.add.image(0, 0, 'onion').setDepth(4).setScale(0.75));
    onion.setVisible(visible && player.rising).setPosition(x, y - 40 + Math.sin(this.time.now / 120) * 2);
    const animation =
      player.state === 'downed'
        ? 'bitten'
        : !player.onGround
          ? player.velocityY < 0
            ? 'jump'
            : 'fall'
          : player.breathing
            ? 'breath'
            : Math.abs(player.velocityX) > 5
              ? 'run'
              : 'idle';
    sprite.play(animationKey(sheet, animation), true);
    // The Akcesorium does what she does, frame by frame.
    accessory?.setVisible(visible).setPosition(x, y).setFlipX(sprite.flipX).setFrame(sprite.frame.name).setTint(tint).setAlpha(sprite.alpha);
    // Her Klasa, Dalej and Szerzej change the size of the breath (§7.4, §17).
    const far = breathReach(player.classId, player.upgrades);
    const wide = 1 + UPGRADE_EFFECTS.wide * levelOf(player.upgrades, 'wide');
    cloud
      .setVisible(visible && player.breathing && player.state === 'standing')
      .setPosition(x + player.facing * 6, y - 20)
      .setFlipX(player.facing < 0)
      .setOrigin(player.facing > 0 ? 0 : 1, 0.5)
      .setScale(far, wide);
    ring.setVisible(visible).setPosition(x, y);
  }

  private nickOf(player: number): string {
    return this.data_.welcome.nicks[player] ?? `Gracz ${player + 1}`;
  }

  /** The fallen go grey over the 30 s of their Powalenie (§3.2). */
  private tintOf(player: PlayerView): number {
    if (player.state !== 'downed') return 0xffffff;
    if (player.rising) return DOWNED_TINT;
    const grey = 1 - player.downedLeft / WAVES.downed;
    const white = Phaser.Display.Color.ValueToColor(0xffffff);
    const target = Phaser.Display.Color.ValueToColor(0x6a6a6a);
    const mixed = Phaser.Display.Color.Interpolate.ColorWithColor(white, target, 100, Math.round(grey * 100));
    return Phaser.Display.Color.GetColor(mixed.r, mixed.g, mixed.b);
  }

  private drawBar(x: number, y: number, part: number): void {
    const width = 26;
    this.bars.fillStyle(0x160a14, 0.9).fillRect(x - width / 2 - 1, y - 1, width + 2, 6);
    this.bars.fillStyle(0x8fe0b0, 1).fillRect(x - width / 2, y, width * Math.min(1, part), 4);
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
      const key = vampire.boss
        ? BOSS_SPRITES[vampire.boss]
        : vampire.type === 'mother'
          ? 'vampireMother'
          : vampire.type === 'boss' || vampire.type === 'waterVampire'
            ? 'vampire'
            : (OBJECTS[vampire.type].sprite ?? 'vampling');
      let sprite = this.vampires.get(vampire.id);
      if (!sprite) {
        sprite = this.add.sprite(0, 0, key).setOrigin(0.5, 1).setDepth(1);
        // Topielec has no water to hide in: a Wampir tinted like the deep.
        if (vampire.type === 'waterVampire') sprite.setTint(0x6fa8c8);
        this.vampires.set(vampire.id, sprite);
      }
      const x = mix(before.x, vampire.x);
      const y = mix(before.y, vampire.y);
      sprite.setPosition(x, y).setFlipX(vampire.facing < 0);
      const away = vampire.move === 'bat' || vampire.move === 'fly';
      const alpha = vampire.emerging ? 0.4 : vampire.hidden ? Math.max(HEDGE_VAMPIRE.alpha, 0.12) : away ? 0.5 : 1;
      // Just hit, armour down: it blinks while nothing hurts it, as the Strażnik in the story (GuardVampire).
      const blink = vampire.shaken && Math.floor(this.time.now / SHAKEN_BLINK) % 2 === 0;
      sprite.setAlpha(blink ? alpha * 0.35 : alpha);
      if (vampire.elite) {
        // Elitarny: a gold frame (§5.7).
        const { width, height } = sprite.getBounds();
        this.beams.lineStyle(2, 0xffd34d, 0.9).strokeRect(x - width / 2, y - height, width, height);
      }
      if (vampire.move) {
        this.drawBoss(vampire, sprite, key, x, y);
        continue;
      }
      const name =
        vampire.type === 'batling'
          ? 'fly'
          : vampire.bat
            ? 'bat'
            : vampire.warning
              ? vampire.type === 'clerkVampire'
                ? 'throw'
                : 'warning'
              : vampire.type === 'guardVampire' && vampire.armour === 0
                ? 'bare'
                : 'walk';
      const animation = [name, 'walk', 'idle'].map((one) => animationKey(key, one)).find((one) => this.anims.exists(one));
      if (animation) sprite.play(animation, true);
      if (vampire.light !== null) this.drawLight(x, y, vampire.facing, mix(before.light ?? vampire.light, vampire.light));
    }
    for (const [id, sprite] of this.vampires) {
      if (seen.has(id)) continue;
      const how = this.dying.get(id);
      this.dying.delete(id);
      if (how) this.vampireGone(sprite, how);
      else sprite.destroy();
      this.vampires.delete(id);
      this.bossWarnings.get(id)?.destroy();
      this.bossWarnings.delete(id);
    }
    this.bossLines = this.bossLines.filter((line) => {
      line.left -= this.game.loop.delta;
      const sprite = this.vampires.get(line.id);
      if (line.left <= 0 || !sprite) {
        line.label.destroy();
        return false;
      }
      line.label.setPosition(sprite.x, sprite.y - sprite.displayHeight - 4);
      return true;
    });
  }

  /** A boss: the animation of its move, "!" before an attack, and its hits in a bar. */
  private drawBoss(vampire: VampireView, sprite: Phaser.GameObjects.Sprite, key: string, x: number, y: number): void {
    const move = vampire.move!;
    const looks = [move, ...(BOSS_LOOKS[move] ?? []), isWarning(move) ? move.replace('Warning', '') : 'idle', 'idle'];
    const animation = looks.map((one) => animationKey(key, one)).find((one) => this.anims.exists(one));
    if (animation) sprite.play(animation, true);
    const warning = (this.bossWarnings.get(vampire.id) ?? this.bossWarnings.set(vampire.id, this.add.text(0, 0, '!', { ...FONT, fontSize: '20px', color: '#ff4f4f' }).setOrigin(0.5, 1).setDepth(8)).get(vampire.id))!;
    warning.setVisible(isWarning(move)).setPosition(x, y - sprite.displayHeight - 2);
    const most = Math.max(this.bossHits.get(vampire.id) ?? 0, vampire.hits);
    this.bossHits.set(vampire.id, most);
    this.drawBar(x, y - sprite.displayHeight - 10, vampire.hits / most);
  }

  /** The light of an Oświetleniowiec, like in Rozdział I. */
  private drawLight(x: number, y: number, facing: -1 | 1, spotX: number): void {
    const { width } = LIGHT_VAMPIRE.spot;
    const lampX = x + facing * 6;
    const lampY = y - LIGHT_VAMPIRE.lamp;
    this.beams.fillStyle(0xfff1a0, 0.22).fillTriangle(lampX, lampY, spotX - width / 2, y, spotX + width / 2, y);
    this.beams.fillStyle(0xfff6c0, 0.5).fillEllipse(spotX, y - 1, width, 6);
  }
}

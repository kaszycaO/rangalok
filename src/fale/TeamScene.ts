/** What a Mecz of Fale and a Wyprawa draw alike: the ground, the players with their Pingi, the camera, her own steps. */
import { COLORS, tint } from '../ui/colors';
import Phaser from 'phaser';
import { HEROINE, LIGHT_VAMPIRE, MATCH, TILE, WAVES, WISP } from '../config/gameplay';
import type { SoundKey } from '../config/sounds';
import { animationKey, backgroundKey, type AssetManifest } from '../core/assets';
import { isWarning, type BossMove } from '../core/bossBrain';
import { boxAt, type Box } from '../core/box';
import type { InputState } from '../core/input';
import type { District, DistrictObject } from '../district/types';
import type { LandObject } from '../land/types';
import { decorKey } from '../level/objects';
import { framedCanvas, pictureInColor, pictureKey } from '../level/picture';
import { isSolid, TERRAIN_FRAMES, terrainFrame } from '../level/terrain';
import { backdropFrame, textureAt } from '../level/textures';
import type { ThreatView } from '../sim/bossAttacks';
import { accessoryOf, type ClassId } from '../sim/classes';
import { SnapshotBuffer, type ServerClock } from '../sim/interpolation';
import { DEFAULT_LOOK, type Look } from '../sim/looks';
import { reaches, type CharacterEvents, type PlayerInput, type PlayerState } from '../sim/player';
import type { Predictor } from '../sim/prediction';
import { signalText, type Signal } from '../sim/signals';
import { SpeechBubble } from '../ui/bubble';
import { mayFlash, mayShake } from '../ui/calm';
import { create } from '../ui/dom';
import type { TouchControls } from '../ui/touchControls';
import { Background } from '../world/Background';
import { crumbs, pigmentBurst } from '../world/effects';
import type { FaleConnection } from './connection';
import { keepLookSheets, lookSheet } from './lookSheets';
import { playerLabel, type TeamHud } from './teamHud';
import { PLAYER_COLORS, playerColor, signalIcon, uiIcon, type UiIcon } from './ui';

/** ms a vampire is white after a blow. */
const BLOW_FLASH = 70;
const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
const DOWNED_TINT = 0x8a8a8a;
export const FONT = { fontFamily: '"Jersey 10"', fontSize: '16px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 };
/** A Dymek of a boss over its head: the "!" before an attack fits under it. */
const LINE_GAP = 24;
/** At most this many steps of her own in one drawn frame, after a stall. */
const MOST_STEPS = 5;
/** On a touch screen the view goes on past the edges of the map, so the buttons never cover who stands there: tiles drawn there, and the room in CSS px. */
const PAST = matchMedia('(any-pointer: coarse)').matches ? { columns: 16, rows: 6, side: 170, bottom: 56 } : null;
/** Her own sprite is in front of the others, and theirs in front of the NPCs. */
const DEPTH = { mine: 2.4, others: 2 } as const;
/** The backdrop is darker than the terrain, as in a Poziom. */
const BACKDROP_TINT = 0xcfc6d2;

/** A player of either mode, as it is drawn. */
export interface TeamPlayer {
  nick: string;
  classId: ClassId;
  state: PlayerState;
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  facing: -1 | 1;
  onGround: boolean;
  breathing: boolean;
  invulnerable: boolean;
  hearts: number;
  maxHearts: number;
  downedLeft: number;
  /** Disconnected: ms she has left to come back, 0 while here. */
  away: number;
  /** The Fala or the number of Krainy she left after, for good. */
  left: number | null;
  /** Down with a Cebula. */
  rising: boolean;
  revive: number;
  reviving: boolean;
  vanished: boolean;
  vanishLeft: number;
}
export interface TeamView {
  players: readonly TeamPlayer[];
}

/** What every such scene is started with. */
export interface TeamSceneData {
  connection: FaleConnection;
  welcome: { you: number; nicks: readonly string[]; looks: readonly Look[] };
  /** Read every frame: the settings may change in the pause. */
  settings: { mutePings: boolean; muteFinds: boolean };
  playSound: (key: SoundKey) => void;
}

/** A Dzielnica or a Kraina, as far as it is drawn. */
export type Place = Pick<District, 'terrain' | 'theme' | 'textures' | 'skin' | 'backdrop'> & { objects: readonly (DistrictObject | LandObject)[] };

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

const MARK_TIME = { ping: 5000, emote: 2200 } as const;

interface Figure {
  /** Her Postać's sheet (§2). */
  sheet: string;
  sprite: Phaser.GameObjects.Sprite;
  /** Of her Klasa, over the sprite (§17.6). */
  accessory: Phaser.GameObjects.Sprite | null;
  cloud: Phaser.GameObjects.Sprite;
  ring: Phaser.GameObjects.Ellipse;
}

/** Images used again from frame to frame, by what they show. */
export class Pool<T extends Phaser.GameObjects.Image> {
  private readonly items = new Map<number, T>();
  private readonly make: (id: number) => T;
  constructor(make: (id: number) => T) {
    this.make = make;
  }
  show<V extends { id: number }>(things: readonly V[], draw: (image: T, thing: V) => void): void {
    const seen = new Set<number>();
    for (const thing of things) {
      seen.add(thing.id);
      let image = this.items.get(thing.id);
      if (!image) this.items.set(thing.id, (image = this.make(thing.id)));
      draw(image, thing);
    }
    for (const [id, image] of this.items) {
      if (seen.has(id)) continue;
      image.destroy();
      this.items.delete(id);
    }
  }
}

export abstract class TeamScene<V extends TeamView> extends Phaser.Scene {
  protected readonly controls: InputState;
  protected readonly touch: TouchControls;
  protected team!: TeamSceneData;
  protected you = 0;
  protected predictor!: Predictor;
  protected snapshots = new SnapshotBuffer<V>();
  protected behind = 0;
  protected stopListening: (() => void) | null = null;
  protected figures: Figure[] = [];
  /** The theme's layers behind the ground, when it has a theme. */
  protected background: Background | null = null;
  private rows = 0;
  private columns = 0;
  /** The width of the view the camera was bound for. */
  private boundFor = 0;
  protected beams!: Phaser.GameObjects.Graphics;
  /** Bars of Wskrzeszenie, over the players. */
  protected bars!: Phaser.GameObjects.Graphics;
  /** Arrows at the edge of the screen to the fallen and to Pingi. */
  protected arrows!: Phaser.GameObjects.Graphics;
  /** On the ground behind the players: clouds, trails, reaches. */
  protected effects!: Phaser.GameObjects.Graphics;
  private marks: Mark[] = [];
  /** Dymki of bosses, by vampire. */
  private readonly lines = new Map<number, SpeechBubble>();
  private onionIcons: Phaser.GameObjects.Image[] = [];
  /** Wyłączona: whom she watches (§3.2), and the last direction pressed to change it. */
  protected watching: number | null = null;
  private lastDirection: -1 | 0 | 1 = 0;
  protected hud!: TeamHud;
  /** What bosses throw. */
  private threats!: Pool<Phaser.GameObjects.Sprite>;
  private markId = 0;
  protected readonly vampires = new Map<number, Phaser.GameObjects.Sprite>();
  /** Vampires the server has beaten: their sprites go out with paint, not in silence. */
  protected readonly dying = new Map<number, 'defeated' | 'crumbled'>();
  /** "!" over a boss before an attack. */
  private readonly warnings = new Map<number, Phaser.GameObjects.Image>();
  /** Behind an Elitarny, in the colour of what it can do: four copies of it, a pixel aside. */
  private readonly outlines = new Map<number, Phaser.GameObjects.Image[]>();
  /** Life of each vampire in the last frame, and until when it is white from a blow. */
  private readonly blows = new Map<number, { life: number; until: number }>();
  /** What of the HUD and the touch buttons covers the game, in CSS px, looked up now and then. */
  private covered: DOMRect[] = [];
  private coveredAt = -Infinity;
  /** When a sound was last played, so a crowd of vampires does not make a wall of it. */
  private readonly heard = new Map<SoundKey, number>();

  constructor(key: string, input: InputState, touch: TouchControls) {
    super(key);
    this.controls = input;
    this.touch = touch;
  }

  /** How many times as far and as wide as the breath of the story hers is. */
  protected abstract breathScale(player: V['players'][number]): { far: number; wide: number };

  /** When each snapshot was made, and how far in the past the others are drawn. */
  protected clock!: ServerClock;

  /** The moment of the past the others are drawn at. */
  protected renderTime(): number {
    return performance.now() - this.clock.delay;
  }

  protected begin(team: TeamSceneData, hud: TeamHud, predictor: Predictor, clock: ServerClock): void {
    this.team = team;
    this.clock = clock;
    this.hud = hud;
    this.you = team.welcome.you;
    this.predictor = predictor;
    this.snapshots.clear();
    this.behind = 0;
    this.figures = [];
    this.marks = [];
    this.onionIcons = [];
    this.lines.clear();
    this.watching = null;
    this.heard.clear();
    this.vampires.clear();
    this.dying.clear();
    this.warnings.clear();
    this.outlines.clear();
    this.blows.clear();
    this.coveredAt = -Infinity;
    this.background = null;
  }

  protected prepare(place: Place): void {
    this.threats = new Pool(() => this.add.sprite(0, 0, 'run-bits').setDepth(3));
    keepLookSheets(this, this.team.welcome.looks);
    this.cameras.main.setBackgroundColor('#2b2235');
    this.drawPlace(place);
    this.beams = this.add.graphics().setDepth(1);
    this.bars = this.add.graphics().setDepth(5);
    this.effects = this.add.graphics().setDepth(2);
    this.arrows = this.add.graphics().setScrollFactor(0).setDepth(9);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopListening?.();
      this.stopListening = null;
      for (const bubble of this.lines.values()) bubble.remove();
      this.lines.clear();
    });
  }

  /** As a Poziom is drawn (see AreaWorld): its theme's background, backdrop, textured terrain and decor; never in colour. */
  private drawPlace(place: Place): void {
    const { theme } = place;
    const past = (rows: readonly string[]): string[] => {
      if (!PAST) return [...rows];
      const wide = rows.map((row) => row[0]!.repeat(PAST.columns) + row + row.at(-1)!.repeat(PAST.columns));
      return [...wide, ...Array.from({ length: PAST.rows }, () => wide.at(-1)!)];
    };
    const terrain = past(place.terrain);
    const skin = place.skin && past(place.skin);
    const backdrop = place.backdrop && past(place.backdrop);
    const left = PAST ? -PAST.columns * TILE : 0;
    const textures = place.textures ?? [];
    const manifest = this.cache.json.get('asset-manifest') as AssetManifest;
    const themed = (key: string): string => (this.textures.exists(`${key}-${theme}`) ? `${key}-${theme}` : key);
    const sheetOf = (id: string): string => manifest.textures[id]?.sheet ?? themed('terrain');
    const makeMap = (sheets: readonly string[], rows: readonly string[], tile: (column: number, row: number) => number): Phaser.Tilemaps.TilemapLayer => {
      const map = this.make.tilemap({ data: rows.map((row, r) => Array.from(row, (_, c) => tile(c, r))), tileWidth: TILE, tileHeight: TILE });
      sheets.forEach((sheet, index) => map.addTilesetImage(`${index}`, sheet, TILE, TILE, 0, 0, index * TERRAIN_FRAMES));
      return map.createLayer(0, map.tilesets, left, 0) as Phaser.Tilemaps.TilemapLayer;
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
      if (!isSolid({ terrain }, c, r)) return -1;
      const id = textureAt(skin, textures, c, r);
      return (id === null ? 0 : textures.indexOf(id) + 1) * TERRAIN_FRAMES + terrainFrame({ terrain }, c, r);
    });
    for (const object of place.objects) {
      if (object.type !== 'decor') continue;
      const decor = this.add.sprite(object.x, object.y, decorKey(object.decorId, (key) => this.textures.exists(key))).setOrigin(0.5, 1).setDepth(-0.5);
      const alive = animationKey(decor.texture.key, 'loop');
      if (this.anims.exists(alive)) decor.play(alive);
      if ('image' in object && object.image) this.hangPicture(decor, object.image, pictureInColor(object.decorId, false));
    }
    this.rows = place.terrain.length;
    this.columns = place.terrain[0]!.length;
    this.boundCamera();
  }

  /** The view keeps to the map; on a touch screen with room past it for the buttons. */
  private boundCamera(): void {
    const scale = PAST ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--button-scale')) || 1 : 0;
    const side = PAST ? Math.min(PAST.columns * TILE, Math.round((PAST.side * scale) / this.scale.zoom)) : 0;
    const bottom = PAST ? Math.min(PAST.rows * TILE, Math.round((PAST.bottom * scale) / this.scale.zoom)) : 0;
    this.cameras.main.setBounds(-side, 0, this.columns * TILE + 2 * side, this.rows * TILE + bottom);
    this.boundFor = this.scale.width;
  }

  protected moveBackground(): void {
    if (!this.background) return;
    const camera = this.cameras.main;
    this.background.update(camera, camera.clampX(camera.scrollX), this.rows * TILE - camera.height - camera.clampY(camera.scrollY));
  }

  /** The button of the attack in this step, as the game is to take it. */
  protected attackPressed(pressed: boolean): boolean {
    return pressed;
  }

  /** Her buttons, one input every step of the server: played here at once and sent (§11.1). */
  protected stepInputs(delta: number, frozen: boolean, onStep?: (moved: CharacterEvents) => void): void {
    const input = this.controls;
    this.behind = Math.min(this.behind + delta, MOST_STEPS * MATCH.stepMs);
    while (this.behind >= MATCH.stepMs) {
      this.behind -= MATCH.stepMs;
      // A press shorter than a step still counts.
      const buttons: PlayerInput = {
        direction: input.direction,
        jump: input.consume('jump') || input.isHeld('jump'),
        dash: input.consume('dash') || input.isHeld('dash'),
        breath: this.attackPressed(input.consume('breath') || input.isHeld('breath')),
        interact: input.isHeld('interact'),
        vanish: input.consume('vanish') || input.isHeld('vanish'),
        swap: input.consume('swap') || input.isHeld('swap'),
        block: input.consume('block') || input.isHeld('block'),
      };
      const frame = this.team.connection.nextInput();
      const moved = this.predictor.step(frame, buttons, frozen, this.surroundings(buttons.interact));
      if (moved?.jumped) this.playEffect('jump');
      if (moved?.dashed) this.playEffect('dash');
      if (moved?.breathed) this.playEffect('breath');
      if (moved) onStep?.(moved);
      this.team.connection.send({ type: 'input', frame, ...buttons });
    }
  }

  /** The players: she where her own steps have her, the others between two snapshots. */
  protected drawPlayers(latest: V, from: V, to: V, mix: (a: number, b: number) => number): void {
    // Between her last two steps: the time left over is that part of the next one.
    const drawn = this.predictor.drawnAt(Math.min(1, this.behind / MATCH.stepMs));
    latest.players.forEach((current, index) => {
      const own = index === this.you ? this.predictor.character : null;
      const after = to.players[index] ?? current;
      const before = from.players[index] ?? after;
      const view: TeamPlayer = own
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
  }

  /** The bar of a Wskrzeszenie over the helpers too. */
  protected drawRevives(latest: V): void {
    latest.players.forEach((player, index) => {
      const figure = this.figures[index];
      if (!player.reviving || !figure) return;
      const fallen = latest.players.filter(({ state }, at) => state === 'downed' && at !== index).sort((a, b) => b.revive - a.revive)[0];
      if (fallen && fallen.revive > 0) this.drawBar(figure.sprite.x, figure.sprite.y - 40, fallen.revive);
    });
  }

  /** The first of these animations its sheet has. */
  protected animationOf(sheet: string, names: readonly string[]): string | undefined {
    return names.map((name) => animationKey(sheet, name)).find((key) => this.anims.exists(key));
  }

  protected warn(id: number, move: BossMove, x: number, y: number): void {
    let warning = this.warnings.get(id);
    if (!warning) {
      warning = this.add.image(0, 0, 'mark-warning').setOrigin(0.5, 1).setDepth(8);
      this.warnings.set(id, warning);
    }
    warning.setVisible(isWarning(move)).setPosition(Math.round(x), Math.round(y));
  }

  /** What a blow has just taken from a vampire makes it white for a moment; otherwise it has its own colour. */
  protected colour(id: number, sprite: Phaser.GameObjects.Sprite, life: number, own: number): void {
    const now = this.time.now;
    const blow = this.blows.get(id);
    const until = blow && life < blow.life ? now + BLOW_FLASH : (blow?.until ?? 0);
    this.blows.set(id, { life, until });
    if (until > now && mayFlash()) sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    else sprite.setTintMode(Phaser.TintModes.MULTIPLY).setTint(own);
  }

  /** An outline round a vampire, or none; not round one half seen, as it would show through it. */
  protected outline(id: number, sprite: Phaser.GameObjects.Sprite, color: string | null): void {
    const shown = color !== null && sprite.alpha === 1;
    let copies = this.outlines.get(id);
    if (!shown) {
      for (const copy of copies ?? []) copy.setVisible(false);
      return;
    }
    if (!copies) this.outlines.set(id, (copies = SIDES.map(() => this.add.image(0, 0, sprite.texture.key).setOrigin(0.5, 1).setTintMode(Phaser.TintModes.FILL))));
    copies.forEach((copy, at) => {
      const [dx, dy] = SIDES[at]!;
      copy.setTexture(sprite.texture.key, sprite.frame.name).setPosition(sprite.x + dx, sprite.y + dy).setFlipX(sprite.flipX).setScale(sprite.scaleX, sprite.scaleY);
      copy.setDepth(sprite.depth - 0.05).setTint(tint(color)).setVisible(true);
    });
  }

  /**
   * Where a vampire will come down: a faint glow on the ground, so the time to get away can be read. Under a boss it is
   * red and plainer, as its landing hurts.
   */
  protected drawLanding(x: number, y: number, boss: boolean): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 180);
    const [color, alpha, width] = boss ? [tint(COLORS.red), 0.2 + 0.12 * pulse, 40] : [0xfff1c4, 0.09 + 0.06 * pulse, 24];
    this.beams.fillStyle(color, alpha).fillEllipse(x, y - 1, width, 6);
    if (boss) this.beams.lineStyle(1, color, 0.55).strokeEllipse(x, y - 1, width, 6);
  }

  /** Gathering itself for a jump: a little lower and wider, as before a leap. */
  protected crouch(sprite: Phaser.GameObjects.Sprite, scale: number, gathering: boolean): void {
    sprite.setScale(scale * (gathering ? 1.07 : 1), scale * (gathering ? 0.88 : 1));
  }

  /** The sprites of vampires no longer there: beaten ones with their last moment. */
  protected dropVampires(seen: ReadonlySet<number>): void {
    for (const [id, sprite] of this.vampires) {
      if (seen.has(id)) continue;
      const how = this.dying.get(id);
      this.dying.delete(id);
      if (how) this.vampireGone(sprite, how);
      else sprite.destroy();
      this.vampires.delete(id);
      this.warnings.get(id)?.destroy();
      this.warnings.delete(id);
      for (const copy of this.outlines.get(id) ?? []) copy.destroy();
      this.outlines.delete(id);
      this.blows.delete(id);
    }
  }

  /** Dymki over those who say them. */
  protected drawLines(spriteOf: (id: number) => Phaser.GameObjects.Sprite | undefined): void {
    for (const [id, bubble] of this.lines) {
      const sprite = spriteOf(id);
      if (sprite) bubble.update(this.game.loop.delta, this.toScreen(sprite.x, sprite.y - sprite.displayHeight - LINE_GAP));
      if (sprite && bubble.visible) continue;
      bubble.remove();
      this.lines.delete(id);
    }
  }

  /** An uploaded picture, framed, in place of the decor's own sheet once it is ready. */
  protected hangPicture(decor: Phaser.GameObjects.Sprite, url: string, inColor: boolean): void {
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

  /** A sound, but not the same one twice within a moment; a Fala's vampires come out every half second at most. */
  protected playEffect(key: SoundKey): void {
    const now = performance.now();
    if (now - (this.heard.get(key) ?? -Infinity) < (key === 'spawn' ? 500 : 70)) return;
    this.heard.set(key, now);
    this.team.playSound(key);
  }

  /** A beaten vampire bursts into paint and its soul flies home, as in the story (AreaWorld.defeat). */
  protected vampireGone(sprite: Phaser.GameObjects.Sprite, how: 'defeated' | 'crumbled'): void {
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
    if (mayFlash()) sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.tweens.add({ targets: sprite, scaleY: 0.2, scaleX: 1.3, alpha: 0, duration: 180, ease: 'Quad.easeIn', onComplete: () => sprite.destroy() });
  }

  protected bossLine(id: number, text: string): void {
    let bubble = this.lines.get(id);
    if (!bubble) this.lines.set(id, (bubble = new SpeechBubble(this.hud.bubble())));
    bubble.say(text);
  }

  protected mark(event: { player: number; x: number; y: number } & Signal): void {
    if (event.player !== this.you && this.team.settings.mutePings) return;
    const follows = event.kind === 'emote';
    // One emotka at a time over a player.
    this.marks = this.marks.filter((mark) => !(follows && mark.follows && mark.player === event.player));
    this.marks.push({ id: this.markId++, player: event.player, text: signalText(event), icon: signalIcon(event), x: event.x, y: event.y, follows, left: MARK_TIME[event.kind] });
  }

  /** Where the others are now, as drawn: whom she may revive and whose heads she may bounce off. */
  protected surroundings(interact: boolean): { reviving: boolean; heads: Box[] } {
    const own = this.predictor.character;
    const moment = this.snapshots.around(this.renderTime());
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

  protected figure(index: number, classId: ClassId): Figure {
    const color = Phaser.Display.Color.HexStringToColor(PLAYER_COLORS[index % PLAYER_COLORS.length]!).color;
    const sheet = this.figures[index]?.sheet ?? lookSheet(this, this.team.welcome.looks[index] ?? DEFAULT_LOOK);
    const accessory = accessoryOf(classId);
    const depth = index === this.you ? DEPTH.mine : DEPTH.others;
    return (this.figures[index] ??= {
      sheet,
      ring: this.add.ellipse(0, 0, 18, 5).setStrokeStyle(2, color).setDepth(1.9),
      sprite: this.add.sprite(0, 0, sheet).setOrigin(0.5, 1).setDepth(depth),
      accessory: accessory === null ? null : this.add.sprite(0, 0, accessory, 0).setOrigin(0.5, 1).setDepth(depth),
      cloud: this.add.sprite(0, 0, 'breath').setOrigin(0, 0.5).setDepth(3).play(animationKey('breath', 'loop')),
    });
  }

  /** Where on the page a place of the world is drawn, in CSS px. */
  protected toScreen(x: number, y: number): { x: number; y: number } {
    const camera = this.cameras.main;
    const box = this.game.canvas.getBoundingClientRect();
    const scale = box.width / this.scale.width;
    return { x: box.left + (x - camera.worldView.x) * camera.zoom * scale, y: box.top + (y - camera.worldView.y) * camera.zoom * scale };
  }

  /** On screen, with a margin. */
  protected onScreen(x: number, y: number, margin = 0): boolean {
    const view = this.cameras.main.worldView;
    return x >= view.x - margin && x <= view.right + margin && y >= view.y - margin && y <= view.bottom + margin;
  }

  /** Nick and hearts over the others; she sees hers in the corner. */
  protected drawLabels(view: TeamView): void {
    view.players.forEach((player, index) => {
      const figure = this.figures[index];
      if (index === this.you || !figure || player.state === 'out' || !figure.sprite.visible) return;
      const { x, y } = figure.sprite;
      if (!this.onScreen(x, y, 16)) return;
      const at = this.toScreen(x, y - 34);
      const key = JSON.stringify([player.nick, player.hearts, player.maxHearts, player.state, player.rising, Math.ceil(player.downedLeft / 1000), Math.ceil(player.away / 1000)]);
      this.hud.tag(`player-${index}`, at.x, at.y, key, () => playerLabel(index, player), 'player');
    });
    this.drawOwnSign(view);
  }

  /** In a crowd a small arrow in her colour says which one she is. */
  private drawOwnSign(view: TeamView): void {
    const me = this.figures[this.you]?.sprite;
    if (!me?.visible) return;
    const crowd = view.players.some((_, index) => {
      const other = this.figures[index]?.sprite;
      return index !== this.you && other?.visible && Math.abs(other.x - me.x) < 30 && Math.abs(other.y - me.y) < 40;
    });
    if (!crowd) return;
    const color = Phaser.Display.Color.HexStringToColor(playerColor(this.you)).color;
    const top = me.y - 42;
    [9, 9, 7, 5, 3].forEach((width, row) => this.bars.fillStyle(tint(COLORS.inkDark), 1).fillRect(me.x - (width >> 1) - 1, top - 1 + row, width + 1, 1));
    [7, 7, 5, 3, 1].forEach((width, row) => this.bars.fillStyle(color, 1).fillRect(me.x - (width >> 1) - 0.5, top + row, width, 1));
  }

  /** The camera on her, or, while she is out, on a friend she picks with ← → (§3.2). */
  protected follow(view: TeamView): void {
    const me = view.players[this.you];
    const figure = this.figures[this.you];
    if (!me || !figure) return;
    if (this.boundFor !== this.scale.width) this.boundCamera();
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

  /** What the touch buttons take of the right side; without them, `otherwise`. */
  private buttonsWidth(box: DOMRect, otherwise: number): number {
    return window.matchMedia('(any-pointer: coarse)').matches ? box.width * 0.22 : otherwise;
  }

  /** The words of a Ping out of sight, beside its arrow and clear of the plates at the top and the buttons at the bottom. */
  private farPing(mark: Mark, arrow: { x: number; y: number }, color: string): void {
    const words = `${mark.player === this.you ? 'Ty' : this.nickOf(mark.player)}: ${mark.text}`;
    const { x, y } = this.besideArrow(arrow, 40 + words.length * 4);
    this.hud.tag(`mark-${mark.id}`, x, y, `far-${mark.id}`, () => {
      const node = create('div', { className: 'fh-ping-far' }, uiIcon(mark.icon), words);
      node.style.setProperty('--player', color);
      return node;
    });
  }

  /** Where words `half` as wide go beside an arrow at the edge, not on it. */
  protected besideArrow(arrow: { x: number; y: number }, half: number): { x: number; y: number } {
    const box = this.game.canvas.getBoundingClientRect();
    return {
      x: Phaser.Math.Clamp(arrow.x, box.left + half + 24, box.right - half - this.buttonsWidth(box, 24)),
      y: Phaser.Math.Clamp(arrow.y - 16, box.top + box.height * 0.27, box.bottom - box.height * 0.27),
    };
  }

  protected drawMarks(): void {
    const delta = this.game.loop.delta;
    this.marks = this.marks.filter((mark) => {
      mark.left -= delta;
      if (mark.left <= 0) return false;
      const figure = this.figures[mark.player];
      const x = mark.follows && figure ? figure.sprite.x : mark.x;
      const y = mark.follows && figure ? figure.sprite.y - 44 : mark.y;
      const color = playerColor(mark.player);
      if (!this.onScreen(x, y, 8)) {
        const arrow = mark.follows ? null : this.edgeArrow(x, y - 16, color);
        if (arrow) this.farPing(mark, arrow, color);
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
    this.hud.signals = new Map(this.marks.map(({ player, icon, text }) => [player, { icon, text }]));
  }

  /** Friends down and out of sight: a red plus at the edge, toward them; the rest stands on their plates (§10). */
  protected drawFallen(view: TeamView): void {
    const box = this.game.canvas.getBoundingClientRect();
    view.players.forEach((player, index) => {
      const figure = this.figures[index];
      if (index === this.you || player.state !== 'downed' || player.rising || player.away > 0 || !figure) return;
      const { x, y } = figure.sprite;
      if (this.onScreen(x, y - 16)) return;
      const at = this.toScreen(x, y - 16);
      // Clear of the plates at the top and the buttons at the bottom.
      const edge = this.uncovered(Phaser.Math.Clamp(at.x, box.left + 26, box.right - 26), Phaser.Math.Clamp(at.y, box.top + 26, box.bottom - 26));
      this.hud.tag(`fallen-${index}`, edge.x, edge.y, 'fallen', () => create('div', { className: 'fh-fallen' }, uiIcon('help', { scale: 2, alt: `${player.nick}: powalona` })));
    });
  }

  /** The nearest place up or down, in CSS px of the page, that no plate of the HUD and no touch button covers. */
  private uncovered(x: number, y: number): { x: number; y: number } {
    const now = performance.now();
    if (now - this.coveredAt > 400) {
      this.coveredAt = now;
      this.covered = [...document.querySelectorAll('.fale-hud .fale-plate, .fale-hud .fh-slot, .fale-hud button, #actions .button, #dpad, #fullscreen')]
        .filter((node) => !node.closest('.fh-world'))
        .map((node) => node.getBoundingClientRect())
        .filter(({ width }) => width > 0);
    }
    const room = 20;
    const middle = window.innerHeight / 2;
    const over = (at: number): DOMRect | undefined => this.covered.find((box) => x > box.left - room && x < box.right + room && at > box.top - room && at < box.bottom + room);
    const way = y < middle ? 1 : -1;
    let at = y;
    for (let box = over(at), tries = 0; box && tries < 12; box = over(at), tries++) at = way > 0 ? box.bottom + room : box.top - room;
    return { x, y: over(at) ? y : at };
  }

  /** A triangle at the edge of the screen pointing to a place outside it, with a picture of what is there; where it is on the page, null when there is none. */
  protected edgeArrow(x: number, y: number, color: string, icon?: UiIcon): { x: number; y: number } | null {
    const camera = this.cameras.main;
    const view = camera.worldView;
    if (view.contains(x, y)) return null;
    const margin = 14;
    const width = camera.width;
    const height = camera.height;
    const box = this.game.canvas.getBoundingClientRect();
    const zoom = box.width / width;
    const free = this.uncovered(box.left + Phaser.Math.Clamp(x - view.x, margin, width - margin) * zoom, box.top + Phaser.Math.Clamp(y - view.y, margin, height - margin) * zoom);
    const screenX = (free.x - box.left) / zoom;
    const screenY = (free.y - box.top) / zoom;
    const angle = Math.atan2(y - (view.y + height / 2), x - (view.x + width / 2));
    const point = (turn: number, length: number): [number, number] => [screenX + Math.cos(angle + turn) * length, screenY + Math.sin(angle + turn) * length];
    this.arrows.fillStyle(Phaser.Display.Color.HexStringToColor(color).color, 0.95);
    this.arrows.lineStyle(2, tint(COLORS.ink), 1);
    const [ax, ay] = point(0, 9);
    const [bx, by] = point(2.5, 8);
    const [cx, cy] = point(-2.5, 8);
    this.arrows.fillTriangle(ax, ay, bx, by, cx, cy).strokeTriangle(ax, ay, bx, by, cx, cy);
    if (icon) {
      // Towards the middle from the arrow, so the picture is never off the screen.
      const way = Math.atan2(height / 2 - screenY, width / 2 - screenX);
      this.hud.tag(`edge-${icon}`, free.x + Math.cos(way) * 34, free.y + Math.sin(way) * 34, icon, () => create('div', { className: 'fh-edge' }, uiIcon(icon)));
    }
    return free;
  }

  protected drawPlayer(index: number, player: TeamPlayer): void {
    const { sheet, sprite, accessory, cloud, ring } = this.figure(index, player.classId);
    const visible = player.state !== 'out';
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    sprite.setVisible(visible).setPosition(x, y).setFlipX(player.facing < 0);
    // Zniknięcie: see-through and bluish for the players, gone for the vampires (§7.3).
    const blink = player.invulnerable && player.vanishLeft === 0 && Math.floor(this.time.now / 90) % 2 === 0;
    // Disconnected: a pale silhouette where she was (§11.4).
    const away = player.away > 0;
    const shade = away ? 0x9a9aa8 : player.vanished ? 0x8fc8ff : this.tintOf(player);
    sprite.setTint(shade).setAlpha(away ? 0.3 : player.vanished ? 0.4 : blink ? 0.3 : 1);
    if (player.state === 'downed' && player.revive > 0) this.drawBar(x, y - 40, player.revive);
    const onion = (this.onionIcons[index] ??= this.add.image(0, 0, 'onion-small').setDepth(4));
    onion.setVisible(visible && player.rising).setPosition(x, Math.round(y - 40 + Math.sin(this.time.now / 120) * 2));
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
    accessory?.setVisible(visible).setPosition(x, y).setFlipX(sprite.flipX).setFrame(sprite.frame.name).setTint(shade).setAlpha(sprite.alpha);
    const { far, wide } = this.breathScale(player as V['players'][number]);
    cloud
      .setVisible(visible && player.breathing && player.state === 'standing')
      .setPosition(x + player.facing * 6, y - 20)
      .setFlipX(player.facing < 0)
      .setOrigin(player.facing > 0 ? 0 : 1, 0.5)
      .setScale(far, wide);
    ring.setVisible(visible).setPosition(x, y);
  }

  protected nickOf(player: number): string {
    return this.team.welcome.nicks[player] ?? `Gracz ${player + 1}`;
  }

  /** The fallen go grey over the 30 s of their Powalenie (§3.2). */
  protected tintOf(player: TeamPlayer): number {
    if (player.state !== 'downed') return 0xffffff;
    if (player.rising) return DOWNED_TINT;
    const grey = 1 - player.downedLeft / WAVES.downed;
    const white = Phaser.Display.Color.ValueToColor(0xffffff);
    const target = Phaser.Display.Color.ValueToColor(0x6a6a6a);
    const mixed = Phaser.Display.Color.Interpolate.ColorWithColor(white, target, 100, Math.round(grey * 100));
    return Phaser.Display.Color.GetColor(mixed.r, mixed.g, mixed.b);
  }

  protected shake(time: number, strength: number): void {
    if (mayShake()) this.cameras.main.shake(time, strength);
  }

  /** Full to `part`: mint for what helps the team, red for the life of a foe. */
  protected drawBar(x: number, y: number, part: number, color = tint(COLORS.mint)): void {
    const width = 26;
    this.bars.fillStyle(tint(COLORS.inkDark), 0.9).fillRect(x - width / 2 - 1, y - 1, width + 2, 6);
    this.bars.fillStyle(color, 1).fillRect(x - width / 2, y, width * Math.min(1, part), 4);
  }

  /** The light of an Oświetleniowiec, like in Rozdział I. */
  protected drawLight(x: number, y: number, facing: -1 | 1, spotX: number): void {
    const { width } = LIGHT_VAMPIRE.spot;
    const lampX = x + facing * 6;
    const lampY = y - LIGHT_VAMPIRE.lamp;
    this.beams.fillStyle(0xfff1a0, 0.22).fillTriangle(lampX, lampY, spotX - width / 2, y, spotX + width / 2, y);
    this.beams.fillStyle(0xfff6c0, 0.5).fillEllipse(spotX, y - 1, width, 6);
  }

  /** A ring that grows and fades: a blow on the ground, a wave of garlic. */
  protected ring(x: number, y: number, radius: number, color: number): void {
    if (!this.onScreen(x, y, radius)) return;
    const ring = this.add.circle(x, y, radius, color, 0.35).setStrokeStyle(2, color).setDepth(4).setScale(0.3);
    this.tweens.add({ targets: ring, scale: 1, alpha: 0, duration: 320, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
  }

  /** Teczki, brushes, coins, yarn, shockwaves and stamps with their marks. */
  protected drawThreats(from: readonly ThreatView[], to: readonly ThreatView[], mix: (a: number, b: number) => number): void {
    const earlier = new Map(from.map((threat) => [threat.id, threat]));
    this.threats.show(to, (sprite, threat) => {
      const before = earlier.get(threat.id) ?? threat;
      const x = mix(before.x, threat.x);
      const y = mix(before.y, threat.y);
      sprite.setPosition(x, y);
      const key = threat.kind === 'folder' ? 'folder' : threat.kind === 'brush' ? 'trytytka-brush' : threat.kind === 'stamp' ? 'run-stamp' : 'run-bits';
      if (sprite.texture.key !== key) sprite.setTexture(key, 0);
      if (threat.kind === 'folder') sprite.setRotation(this.time.now / 140);
      else if (threat.kind === 'brush') sprite.play(animationKey(key, 'spin'), true);
      else if (threat.kind === 'stamp') {
        // Its mark on the ground, and the stamp over it until it falls.
        const bottom = y + threat.height / 2;
        this.effects.fillStyle(0xc2173f, threat.waiting ? 0.3 + 0.2 * Math.sin(this.time.now / 70) : 0.6).fillRect(x - threat.width / 2, bottom - 4, threat.width, 4);
        sprite.setPosition(x, threat.waiting ? y - 46 : y).setAlpha(threat.waiting ? 0.75 : 1);
      } else {
        sprite.play(animationKey(key, threat.kind), true).setFlipX(threat.x < before.x);
        if (threat.kind === 'yarn') sprite.setRotation(x / 8);
      }
    });
  }
}

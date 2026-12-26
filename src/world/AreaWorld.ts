import Phaser from 'phaser';
import { BOSS, CANDLE, CATNIP, COLOR, DYBUK, HUNTER, STORY, TILE, WISP } from '../config/gameplay';
import { animationKey, type BlockSpec, type TextureSpec } from '../core/assets';
import type { Circle, Stain } from '../core/zones';
import { boxAt, overlaps, type Box } from '../core/box';
import type { ItemType, Session } from '../core/session';
import type { VendorType } from '../core/vendors';
import type { Enemy, EnemyContext, EnemyPlace } from '../entities/Enemy';
import type { Heroine } from '../entities/Heroine';
import { Vampire } from '../entities/Vampire';
import { Boss } from '../entities/Boss';
import { Npc, type Actor } from '../entities/Npc';
import { VampireMother } from '../entities/VampireMother';
import { WaterVampire } from '../entities/WaterVampire';
import { LightVampire } from '../entities/LightVampire';
import { HedgeVampire } from '../entities/HedgeVampire';
import { ClerkVampire } from '../entities/ClerkVampire';
import { Batling } from '../entities/Batling';
import { GuardVampire } from '../entities/GuardVampire';
import { SpecialVampire } from '../entities/SpecialVampire';
import { Dybuk } from '../entities/Dybuk';
import { dybukStart } from '../core/dybuk';
import { Hunter } from '../entities/Hunter';
import { Vampling } from '../entities/Vampling';
import { Gallerist } from '../entities/Gallerist';
import { drawingForEasel, EASEL_CANVAS, type Drawing } from '../paint/drawing';
import { hasCommission } from '../paint/gallerist';
import { coloredSprite, decorKey, DYBUK_LOOK, HALF_MASK, MEMORY_HOLE, OBJECTS, RANGOLI } from '../level/objects';
import { framedCanvas, mountOf, pictureInColor, pictureKey } from '../level/picture';
import { signCanvas, signInColor, signKey, takesText } from '../level/sign';
import { areaSize, isSolid, TERRAIN_FRAMES, terrainFrame } from '../level/terrain';
import type { Area, ArenaObject, WaveEnemy, BookObject, BubbleObject, DecorObject, DybukBlockObject, LevelObject, NpcObject, ObjectType, PortalObject, SimpleObject, TriggerObject } from '../level/types';
import { backdropFrame, textureAt } from '../level/textures';
import type { Cameras } from './cameras';
import { crumbs, emitSound, pigmentBurst, PIGMENTS } from './effects';
import { drawingTexture } from './easels';

/** How far from the one unmasked her fallen mask may lie, in pixels. */
const MASK_REACH = 320;

const PORTAL_RANGE = TILE;
const BOOK_MARK_HEIGHT = 18;
const VENDOR_MARK_HEIGHT = 34;
const BACKDROP_TINT = 0xcfc6d2;
/** Mury Areny: darker than a grey block, since the dash does not break them. */
const ARENA_WALL = { tint: 0x9a92a4, fall: 380, stagger: 22, rise: 6 * TILE };
/** Around a sprite, to draw its silhouette as a black outline behind it. */
const OUTLINE_OFFSETS: readonly [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
/** Obstacles get an outline, so they read as different from decor even when they share a look. */
const OBSTACLE_TYPES: readonly ObjectType[] = ['easel', 'turpentine'];

export interface AreaLook {
  theme: string | undefined;
  /** Texture ids of the level. */
  textures: readonly string[];
  specs: Record<string, TextureSpec>;
  /** Klocki, by id. */
  blocks?: Record<string, BlockSpec>;
  /** Characters who have regained colours. */
  colored: ReadonlySet<string>;
  /** Characters still waiting for the scene that gives them their colours back: grey even in a world in colour. */
  grey?: ReadonlySet<string>;
  /** Everything wears its coloured sheet where one is drawn, everyone else included; see worldInColor. */
  inColor: boolean;
  levelId: string;
  /** Lomdi's paintings, shown on the easels. */
  drawings: readonly Drawing[];
  /** Characters made of memory: golden and see-through. */
  echoes?: ReadonlySet<string>;
  /** A level with cats: only there does catnip come up. */
  cats?: boolean;
  /** The look each character wears now, see Character.looks. */
  looks?: (characterId: string) => string | undefined;
}

/** Sent to the scene when a hunter is bitten or saved. */
export const HUNTER_EVENT = 'hunter';

interface Item {
  id: string;
  type: ItemType;
  object: SimpleObject;
  box: Box;
  sprite: Phaser.GameObjects.Sprite;
}

/** Everything that exists in one area. Built on entry and destroyed on leaving. */
export class AreaWorld {
  readonly area: Area;
  readonly enemies: Enemy[] = [];
  private readonly scene: Phaser.Scene;
  private readonly session: Session;
  private readonly backdrop: Phaser.Tilemaps.Tilemap | null;
  private readonly map: Phaser.Tilemaps.Tilemap;
  private readonly cameras: Cameras;
  private readonly theme: string | undefined;
  private readonly colored: ReadonlySet<string>;
  private readonly grey: ReadonlySet<string>;
  private readonly looks: (characterId: string) => string | undefined;
  private readonly inColor: boolean;
  private readonly cats: boolean;
  private readonly blockSpecs: Record<string, BlockSpec>;
  private readonly place: EnemyPlace;
  private readonly decors: { object: DecorObject; sprite: Phaser.GameObjects.Sprite }[] = [];
  /** Decors a scene has already shown before the story allows them, e.g. a mask that has just fallen. */
  private readonly shownEarly = new Set<string>();
  private readonly terrain: Phaser.Tilemaps.TilemapLayer;
  private readonly terrainOutline: Phaser.GameObjects.Graphics;
  private readonly obstacles: Phaser.Physics.Arcade.StaticGroup;
  private readonly colliders: Phaser.Physics.Arcade.Collider[] = [];
  private readonly sprites: Phaser.GameObjects.Sprite[] = [];
  private readonly puddles: Box[] = [];
  private readonly heroine: Heroine;
  /** Grey blocks still standing. */
  private blocks: { object: LevelObject; box: Box; sprite: Phaser.GameObjects.Sprite }[] = [];
  private readonly portals: PortalObject[] = [];
  private readonly checkpoints: { object: LevelObject; box: Box; sprite: Phaser.GameObjects.Sprite }[] = [];
  private readonly npcs: Npc[] = [];
  private readonly triggers: TriggerObject[] = [];
  private readonly reached = new Set<TriggerObject>();
  /** Open triggers in reach in the last frame: one counts again only once she has left it, so a refused scene waits for her return. */
  private near = new Set<TriggerObject>();
  private lastX: number | null = null;
  private readonly bubbles: BubbleObject[] = [];
  private readonly books: { object: BookObject; mark: Phaser.GameObjects.Sprite }[] = [];
  /** The artist and Hulia: they trade with the heroine. */
  private readonly vendors: { object: SimpleObject; sprite: Phaser.GameObjects.Sprite; mark: Phaser.GameObjects.Sprite }[] = [];
  private readonly things: LevelObject[] = [];
  private finish: Box | null = null;
  private items: Item[] = [];
  boss: Boss | null = null;
  /** Mini-boss fights not yet won, each with its own Boss, standing in her arena until the fight. */
  readonly arenas: { object: ArenaObject; boss: Boss }[] = [];
  /** Mury Areny of the arenas whose fight goes on. */
  private readonly walls = new Map<Boss, Phaser.GameObjects.Sprite[]>();
  /** Safed, while she waits for a painting here. */
  gallerist: Gallerist | null = null;
  private readonly levelId: string;
  private readonly drawings: readonly Drawing[];
  /** Garlic of the arena on its way back. */
  private returning: { object: SimpleObject; left: number }[] = [];
  private readonly hunters: Hunter[] = [];
  private readonly candles: { object: LevelObject; sprite: Phaser.GameObjects.Sprite; lit: boolean }[] = [];
  /** Kocimiętka that has come up in this visit; `fresh` until a cat has eaten it. */
  private readonly catnip: { x: number; y: number; sprite: Phaser.GameObjects.Sprite; big: boolean; fresh: boolean; eaten: boolean }[] = [];
  private readonly echoes: ReadonlySet<string>;
  /** Przystanki of a procession: checkpoints the procession reaches, not her. */
  private readonly stops: { object: LevelObject; sprite: Phaser.GameObjects.Sprite }[] = [];

  constructor(scene: Phaser.Scene, area: Area, session: Session, heroine: Heroine, cameras: Cameras, look: AreaLook) {
    this.scene = scene;
    this.area = area;
    this.session = session;
    this.cameras = cameras;
    this.theme = look.theme;
    this.colored = look.colored;
    this.grey = look.grey ?? new Set();
    this.inColor = look.inColor;
    this.blockSpecs = look.blocks ?? {};
    this.levelId = look.levelId;
    this.drawings = look.drawings;
    this.echoes = look.echoes ?? new Set();
    this.looks = look.looks ?? (() => undefined);
    this.heroine = heroine;
    this.cats = look.cats === true;
    this.place = { area, costume: (type) => this.themed(type === 'dybuk' ? DYBUK_LOOK.sprite : OBJECTS[type].sprite!) };

    const { width, height } = areaSize(area);
    // The floor stays open: falling below the world is how a hole kills.
    scene.physics.world.setBounds(0, 0, width, height, true, true, false, false);

    this.backdrop = this.paintBackdrop(look);
    this.map = this.paintTerrain(look);
    this.terrain = this.map.createLayer(0, this.map.tilesets, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    this.terrain.setCollisionByExclusion([-1]);
    cameras.sendBack(this.terrain);
    this.terrainOutline = this.paintTerrainOutline(area);
    cameras.sendBack(this.terrainOutline);
    this.obstacles = scene.physics.add.staticGroup();

    this.collideWithWorld(heroine);
    if (area.objects.some(({ type }) => type === 'boss')) {
      for (const { id, type } of area.objects) if (type === 'garlic') session.release(id);
    }
    for (const object of area.objects) this.addObject(object);
    this.updateStory(heroine.x);
  }

  /** `aim`: in a procession vampires go for whoever is nearest, so that one stands for her in their context. */
  step(context: Omit<EnemyContext, 'pace'>, aim?: (enemy: Enemy) => { x: number; y: number }): void {
    // The haunted urn makes vampires faster: their time runs quicker.
    const pace = this.session.perks.enemyPace;
    const fast = { ...context, deltaMs: context.deltaMs * pace, pace };
    // Mothers append to the list while it is walked; newcomers start moving next frame.
    for (const enemy of [...this.enemies]) {
      if (enemy.stunLeft > 0) {
        enemy.stunLeft = Math.max(0, enemy.stunLeft - fast.deltaMs);
        continue;
      }
      const before = enemy.x;
      const target = aim?.(enemy);
      enemy.step(target ? { ...fast, heroineX: target.x, heroineY: target.y } : fast);
      this.keepOutOfLight(enemy, before, fast.deltaMs);
    }
    for (const hunter of this.hunters) hunter.step(context.deltaMs, this.enemies);
    this.updateCandles(context.heroineX, context.heroineY);
    this.updateStory(context.heroineX);
    this.gallerist?.step(context.deltaMs, context.heroineX);
    this.returnGarlic(context.deltaMs);
  }

  private returnGarlic(deltaMs: number): void {
    for (const item of [...this.returning]) {
      item.left -= deltaMs;
      if (item.left > 0) continue;
      this.returning.splice(this.returning.indexOf(item), 1);
      this.session.release(item.object.id);
      this.addObject(item.object);
    }
  }

  /** Shows what belongs to the story now. */
  private updateStory(heroineX: number): void {
    for (const { object, mark } of this.books) mark.setVisible(!this.session.hasSeen(object.bookId));
    for (const { object, sprite } of this.decors) sprite.setVisible(this.shownEarly.has(object.id) || this.session.allows(object));
    for (const { object, sprite } of this.items) sprite.setVisible(this.session.allows(object));
    for (const { object, sprite, mark } of this.vendors) {
      sprite.setFlipX(heroineX < object.x);
      mark.setVisible(this.session.hasNewsFrom(object.type as VendorType));
    }
    for (const npc of this.npcs) {
      npc.sprite.setVisible(npc.present && this.session.allows(npc.object));
      // A scene of this visit may have changed her, e.g. a bite.
      const look = this.looks(npc.object.characterId);
      if (look !== npc.look) npc.wear(look);
      const { sceneId } = npc.object;
      npc.step(heroineX, sceneId !== '' && this.session.awaits(sceneId));
    }
  }

  /** Enemies that fell into a hole are gone for good. */
  removeFallen(): void {
    const limit = areaSize(this.area).height + TILE * 2;
    for (const enemy of [...this.enemies]) {
      if (enemy.hitbox.top > limit) this.removeEnemy(enemy);
    }
  }

  /** `brushes`: how many a brush gave. */
  collectItems(heroine: Box): { id: string; type: ItemType; brushes: number }[] {
    const taken = this.items.filter(({ object, box }) => overlaps(box, heroine) && this.session.allows(object));
    const gains = new Map<string, number>();
    for (const { id, type, sprite, object } of taken) {
      gains.set(id, this.session.collect(id, type));
      if (type === 'garlic' && this.boss) this.returning.push({ object, left: BOSS.garlicReturn });
      sprite.destroy();
    }
    if (taken.length > 0) this.items = this.items.filter((item) => !taken.includes(item));
    return taken.map(({ id, type }) => ({ id, type, brushes: gains.get(id) ?? 0 }));
  }

  defeat(enemy: Enemy): void {
    const { left, right, top, bottom } = enemy.hitbox;
    emitSound(this.scene, 'stomp');
    pigmentBurst(this.scene, (left + right) / 2, (top + bottom) / 2);
    this.releaseSoul((left + right) / 2, top);
    if (enemy.levelId !== null) this.session.defeat(enemy.levelId);
    this.addStain((left + right) / 2, (top + bottom) / 2);
    this.removeEnemy(enemy);
    for (const hunter of this.hunters) if (hunter.drainedBy === enemy) hunter.rescue();
  }

  /** A defeated vampire does not die: its soul goes home, as a small light flying up. */
  private releaseSoul(x: number, y: number): void {
    if (!this.scene.textures.exists('wisp')) return;
    const wisp = this.scene.add.sprite(x, y, 'wisp').setDepth(3).setAlpha(0.9);
    this.scene.tweens.add({ targets: wisp, y: y - WISP.rise, x: x + (Math.random() * 2 - 1) * 12, alpha: 0, duration: WISP.time, ease: 'Sine.easeOut', onComplete: () => wisp.destroy() });
  }

  /** Lit candles: where the warm light keeps vampires out. */
  get litCandles(): { x: number; y: number }[] {
    return this.candles.filter(({ lit }) => lit).map(({ object }) => ({ x: object.x, y: object.y - 8 }));
  }

  /** Where the cats would run now. */
  get freshCatnip(): { x: number; y: number; big: boolean }[] {
    return this.catnip.filter(({ fresh }) => fresh);
  }

  /** Nothing but the pot is left. False when another cat was first. */
  eatCatnip({ x, y }: { x: number; y: number }): boolean {
    const found = this.catnip.find((one) => one.fresh && !one.eaten && one.x === x && one.y === y);
    if (!found) return false;
    found.eaten = true;
    // A big one is enough for both, when the other comes a little later.
    if (found.big) this.scene.time.delayedCall(CATNIP.share, () => (found.fresh = false));
    else found.fresh = false;
    found.sprite.play(animationKey(found.sprite.texture.key, 'eaten'));
    crumbs(this.scene, x, y - 8);
    return true;
  }

  /** Terrain or a grey block still standing. */
  solidAt(x: number, y: number): boolean {
    if (isSolid(this.area, Math.floor(x / TILE), Math.floor(y / TILE))) return true;
    return this.blocks.some(({ box }) => x >= box.left && x < box.right && y >= box.top && y < box.bottom);
  }

  /** She lights a candle by walking past it; a batling flying through the flame puts it out. */
  private updateCandles(heroineX: number, heroineY: number): void {
    for (const candle of this.candles) {
      const { object, sprite } = candle;
      if (!candle.lit && Math.abs(object.x - heroineX) < CANDLE.lightRange && Math.abs(object.y - heroineY) < TILE * 1.5) {
        candle.lit = true;
        sprite.play(animationKey(sprite.texture.key, 'lit'));
        emitSound(this.scene, 'checkpoint');
        continue;
      }
      if (!candle.lit) continue;
      const flame = boxAt(object.x, object.y - 8, 8, 8);
      if (this.enemies.some((enemy) => enemy.enemyType === 'batling' && overlaps(enemy.hitbox, flame))) {
        candle.lit = false;
        sprite.play(animationKey(sprite.texture.key, 'out'));
        crumbs(this.scene, object.x, object.y - 12);
      }
    }
  }

  /** A vampire that fears the light does not walk into it; one caught inside steps out. */
  private keepOutOfLight(enemy: Enemy, before: number, deltaMs: number): void {
    if (!enemy.fearsLight || enemy.enemyType === 'boss' || enemy.enemyType === 'arena') return;
    const lights = this.litCandles.map((light) => ({ ...light, radius: CANDLE.radius }));
    if (lights.length === 0) return;
    const { top, bottom } = enemy.hitbox;
    const y = (top + bottom) / 2;
    const inside = (x: number): { x: number; y: number } | undefined => lights.find((light) => Math.hypot(light.x - x, light.y - y) < light.radius);
    const light = inside(enemy.x);
    if (!light) return;
    if (enemy instanceof Vampling) {
      enemy.scare(light.x);
      return;
    }
    if (!inside(before)) enemy.setX(before);
    else enemy.setX(enemy.x + Math.sign(enemy.x - light.x || 1) * (30 * deltaMs) / 1000);
  }

  /** A boss's helper: it does not run from the breath. */
  spawnVampling(x: number, y: number): Vampling {
    const vampling = new Vampling(this.scene, this.place, x, y, null, true);
    this.addEnemy(vampling);
    return vampling;
  }

  /** Circles without colour, around every vampire. */
  get zones(): Circle[] {
    return this.enemies
      .filter(({ visible }) => visible)
      .flatMap(({ hitbox: { left, right, top, bottom }, enemyType, extraZones }) => [
        {
          x: (left + right) / 2,
          y: (top + bottom) / 2,
          radius: enemyType === 'vampireMother' || enemyType === 'boss' ? COLOR.motherZone : COLOR.zone,
        },
        ...extraZones,
      ]);
  }

  get stains(): Stain[] {
    return this.session.stainsIn(this.area.id);
  }

  /** The rangoli nearest to a place. */
  rangoliNear(x: number): Phaser.GameObjects.Sprite | undefined {
    return this.decors
      .filter(({ object, sprite }) => object.decorId === RANGOLI && sprite.visible)
      .map(({ sprite }) => sprite)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  }

  /** The shown Dziura we wspomnieniu nearest to a place. */
  memoryHoleNear(x: number): Phaser.GameObjects.Sprite | undefined {
    return this.decors
      .filter(({ object, sprite }) => object.decorId === MEMORY_HOLE && sprite.visible)
      .map(({ sprite }) => sprite)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  }

  /** The hidden torn mask nearest to a place, within reach of the one who lost it; shown from now on. */
  dropMask(x: number): Phaser.GameObjects.Sprite | undefined {
    const found = this.decors
      .filter(({ object, sprite }) => object.decorId === HALF_MASK && !sprite.visible && Math.abs(sprite.x - x) < MASK_REACH)
      .sort((a, b) => Math.abs(a.sprite.x - x) - Math.abs(b.sprite.x - x))[0];
    if (!found) return undefined;
    this.shownEarly.add(found.object.id);
    return found.sprite.setVisible(true);
  }

  /** Someone who has just noticed the heroine. */
  vampireNear(x: number, y: number): Enemy | undefined {
    return this.enemies.find(
      (enemy) => enemy.enemyType !== 'vampireMother' && enemy.enemyType !== 'boss' && enemy.harmful && enemy.taunts && Math.abs(enemy.x - x) < STORY.tauntRange && Math.abs(enemy.y - y) < STORY.sightY,
    );
  }

  addStain(x: number, y: number): void {
    const stain: Stain = { x, y, radius: 0, color: PIGMENTS[Math.floor(Math.random() * PIGMENTS.length)]! };
    this.session.addStain(this.area.id, stain);
    this.scene.tweens.add({ targets: stain, radius: COLOR.stain, duration: COLOR.growTime, ease: 'Back.easeOut' });
  }

  /** The dash breaks the grey blocks it reaches; they crumble into the colour they kept. Returns how many. */
  breakBlocks(reach: Box): number {
    const hit = this.blocks.filter(({ box }) => overlaps(box, reach));
    for (const { object, box, sprite } of hit) {
      const x = (box.left + box.right) / 2;
      const y = (box.top + box.bottom) / 2;
      this.session.breakBlock(object.id);
      this.obstacles.remove(sprite);
      sprite.destroy();
      this.things.splice(this.things.indexOf(object), 1);
      pigmentBurst(this.scene, x, y);
      this.addStain(x, y);
      if (object.type === 'dybukBlock') this.releaseDybuk(object);
    }
    if (hit.length > 0) this.blocks = this.blocks.filter((block) => !hit.includes(block));
    return hit.length;
  }

  /** Out of its broken block, where she is not. */
  private releaseDybuk(block: DybukBlockObject): void {
    const { x, y } = this.heroine;
    const home = { x: block.x, y: block.y - TILE / 2 };
    const start = dybukStart(home, block.radius * TILE, { x, y: y - TILE }, DYBUK.keepAway, Math.random);
    this.addEnemy(new Dybuk(this.scene, this.place, block, start));
  }

  /** Turpentine, or something a vampire threw. */
  touchesPuddle(heroine: Box): boolean {
    return this.puddles.some((puddle) => overlaps(puddle, heroine)) || this.enemies.some((enemy) => enemy.touches(heroine));
  }

  /** A vampire's light, which takes her garlic. */
  drains(heroine: Box): boolean {
    return this.enemies.some((enemy) => enemy.drains(heroine));
  }

  /** The breath blows away what vampires threw. */
  blow(area: Box): void {
    for (const enemy of this.enemies) enemy.blow(area);
  }

  checkpointAt(heroine: Box): LevelObject | undefined {
    return this.checkpoints.find(({ box }) => overlaps(box, heroine))?.object;
  }

  /** A vampire of a procession's wave; it belongs to no level object, so nothing remembers it. */
  spawnEnemy(type: WaveEnemy, x: number, y: number): Enemy {
    const object = { id: '', type, x, y } as const;
    const enemy =
      type === 'vampling'
        ? new Vampling(this.scene, this.place, x, y, null)
        : type === 'batling'
          ? new Batling(this.scene, this.place, object)
          : type === 'guardVampire'
            ? new GuardVampire(this.scene, this.place, object)
            : new SpecialVampire(this.scene, this.place, object);
    (enemy as { levelId: string | null }).levelId = null;
    this.addEnemy(enemy);
    pigmentBurst(this.scene, x, y - 12);
    return enemy;
  }

  /** Raises the flag of the active checkpoint only. */
  showCheckpoint(id: string | null): void {
    for (const { object, sprite } of [...this.checkpoints, ...this.stops]) {
      sprite.play(animationKey(sprite.texture.key, object.id === id ? 'reached' : 'idle'), true);
    }
  }

  touchesFinish(heroine: Box): boolean {
    return this.finish !== null && overlaps(this.finish, heroine);
  }

  portalAt(x: number, y: number): PortalObject | undefined {
    return this.portals.find(
      (portal) => Math.abs(portal.x - x) < PORTAL_RANGE && Math.abs(portal.y - y) < PORTAL_RANGE,
    );
  }

  bookAt(x: number, y: number): BookObject | undefined {
    return this.books.map(({ object }) => object).find((book) => Math.abs(book.x - x) < STORY.talkRange && Math.abs(book.y - y) < TILE);
  }

  vendorAt(x: number, y: number): SimpleObject | undefined {
    return this.vendors.map(({ object }) => object).find((artist) => Math.abs(artist.x - x) < STORY.talkRange && Math.abs(artist.y - y) < TILE);
  }

  /** Someone near enough to call out to the heroine. */
  vendorNear(x: number, y: number): SimpleObject | undefined {
    return this.vendors.map(({ object }) => object).find((artist) => Math.abs(artist.x - x) < STORY.tauntRange && Math.abs(artist.y - y) < STORY.sightY);
  }

  galleristAt(x: number, y: number): Gallerist | undefined {
    const { gallerist } = this;
    return gallerist?.present && Math.abs(gallerist.x - x) < STORY.talkRange && Math.abs(gallerist.y - y) < TILE ? gallerist : undefined;
  }

  /** Safed, near enough to call out to the heroine. */
  galleristNear(x: number, y: number): Gallerist | undefined {
    const { gallerist } = this;
    return gallerist?.present && Math.abs(gallerist.x - x) < STORY.tauntRange && Math.abs(gallerist.y - y) < STORY.sightY ? gallerist : undefined;
  }

  npcAt(x: number, y: number): NpcObject | undefined {
    return this.npcs
      .filter(({ sprite }) => sprite.visible)
      .map(({ object }) => object)
      .find((npc) => this.topicsOf(npc).length > 0 && Math.abs(npc.x - x) < STORY.talkRange && Math.abs(npc.y - y) < TILE);
  }

  /** The scenes this character can talk about now: her scene, then the topics whose conditions are met. */
  topicsOf(npc: NpcObject): string[] {
    const topics = (npc.topics ?? []).filter((topic) => this.session.allows(topic)).map(({ sceneId }) => sceneId);
    return [...new Set([npc.sceneId, ...topics])].filter((id) => id !== '');
  }

  /** The scene whose column the heroine has reached, even if she jumped over it and has only landed now. */
  reachTrigger(x: number, landed: boolean): TriggerObject | undefined {
    const from = Math.min(x, this.lastX ?? x) - STORY.triggerRange;
    const to = Math.max(x, this.lastX ?? x) + STORY.triggerRange;
    this.lastX = x;
    const near = new Set(this.triggers.filter((trigger) => trigger.x > from && trigger.x < to && this.isOpen(trigger)));
    for (const trigger of near) if (!this.near.has(trigger)) this.reached.add(trigger);
    this.near = near;
    if (!landed) return undefined;
    const next = [...this.reached].find(({ sceneId }) => this.session.awaits(sceneId));
    if (next) this.reached.delete(next);
    return next;
  }

  sceneWaitsAt(x: number): boolean {
    return this.triggers.some((trigger) => Math.abs(trigger.x - x) < STORY.triggerRange && this.isOpen(trigger));
  }

  private isOpen(trigger: TriggerObject): boolean {
    return this.session.awaits(trigger.sceneId) && this.session.allows(trigger);
  }

  /** Takes the nearby bubble: it is shown once per visit. */
  takeBubble(x: number, y: number): BubbleObject | undefined {
    const index = this.bubbles.findIndex(
      (bubble) => this.session.allows(bubble) && Math.abs(bubble.x - x) < STORY.bubbleRange && Math.abs(bubble.y - y) < STORY.bubbleRange,
    );
    return index < 0 ? undefined : this.bubbles.splice(index, 1)[0];
  }

  /** Two Mury Areny fall from the sky on both sides of the arena, the lowest block first; `onClosed` once they stand. */
  closeArena(boss: Boss, onClosed: () => void): void {
    const { left, right } = boss.arena;
    const floor = boss.object.y;
    const count = Math.max(1, Math.ceil(floor / TILE));
    const blocks: Phaser.GameObjects.Sprite[] = [];
    let falling = 2 * count;
    for (const x of [left - TILE / 2, right + TILE / 2]) {
      for (let i = 0; i < count; i++) {
        const y = floor - TILE / 2 - i * TILE;
        const block = this.scene.add.sprite(x, y - floor - ARENA_WALL.rise, 'grey-block').setTint(ARENA_WALL.tint).setDepth(1);
        blocks.push(block);
        this.sprites.push(block);
        this.scene.tweens.add({ targets: block, y, duration: ARENA_WALL.fall, delay: i * ARENA_WALL.stagger, ease: 'Quad.easeIn', onComplete: () => void (--falling === 0 && onClosed()) });
      }
    }
    this.walls.set(boss, blocks);
  }

  /** The mini-boss has run away: her arena is gone and its walls crumble. */
  endArena(boss: Boss): void {
    const index = this.arenas.findIndex((arena) => arena.boss === boss);
    if (index >= 0) this.arenas.splice(index, 1);
    if (boss.active) this.removeEnemy(boss);
    for (const [i, block] of (this.walls.get(boss) ?? []).entries()) {
      this.scene.time.delayedCall(i % 4 * 60, () => {
        if (!block.active) return;
        crumbs(this.scene, block.x, block.y);
        this.scene.tweens.add({ targets: block, y: block.y + TILE, alpha: 0, angle: (Math.random() * 2 - 1) * 30, duration: 420, ease: 'Quad.easeIn', onComplete: () => block.destroy() });
      });
    }
    this.walls.delete(boss);
  }

  /** The sprite of a character standing visible here, if any. */
  standing(characterId: string): Phaser.GameObjects.Sprite | undefined {
    return this.npcs.find(({ object, sprite }) => object.characterId === characterId && sprite.visible)?.sprite;
  }

  /** The visible character of that name, for scenes; the boss plays everyone else. */
  actor(characterId: string): Actor | undefined {
    const npc = this.npcs.find(({ object, sprite }) => object.characterId === characterId && sprite.visible);
    const arena = this.arenas.find(({ object, boss }) => object.characterId === characterId && boss.present);
    return npc ?? arena?.boss ?? this.boss ?? undefined;
  }

  /** The look of a thing in this theme. */
  themed(key: string): string {
    const own = `${key}-${this.theme}`;
    return this.painted(this.scene.textures.exists(own) ? own : key);
  }

  /** Puts an uploaded picture, framed (or on a Plakat) in this world's colours (the always-coloured ones in colour), in place of the decor's own sheet once it is ready. */
  private hangPicture(decor: Phaser.GameObjects.Sprite, url: string, decorId: string): void {
    const inColor = pictureInColor(decorId, this.inColor);
    const mount = mountOf(decorId);
    const key = pictureKey(url, inColor, mount);
    const show = (): void => {
      if (decor.active) decor.setTexture(key).setOrigin(0.5, 1);
    };
    if (this.scene.textures.exists(key)) return show();
    framedCanvas(url, inColor, mount)
      .then((canvas) => {
        if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, canvas);
        show();
      })
      .catch(() => console.warn('Nie wczytano wgranej grafiki.'));
  }

  /** Puts the board with its text, in this world's colours, in place of the empty board once it is drawn. */
  private writeSign(decor: Phaser.GameObjects.Sprite, text: string, decorId: string): void {
    const inColor = signInColor(decorId, this.inColor);
    const key = signKey(text, decorId, inColor);
    const show = (): void => {
      if (decor.active) decor.setTexture(key).setOrigin(0.5, 1);
    };
    if (this.scene.textures.exists(key)) return show();
    signCanvas(text, decorId, inColor)
      .then((canvas) => {
        if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, canvas);
        show();
      })
      .catch(() => console.warn('Nie narysowano tabliczki.'));
  }

  /** The coloured sheet of `key` while the world is in colour, when there is one. */
  private painted(key: string): string {
    const colored = coloredSprite(key);
    return this.inColor && this.scene.textures.exists(colored) ? colored : key;
  }

  /** Types of everything near the heroine. */
  typesNear(x: number, y: number): Set<ObjectType> {
    const near = (point: { x: number; y: number }): boolean =>
      Math.abs(point.x - x) < STORY.sightX && Math.abs(point.y - y) < STORY.sightY;
    return new Set<ObjectType>([
      ...this.things.filter((thing) => near(thing) && this.session.allows(thing as SimpleObject) && !this.session.isCollected(thing.id)).map(({ type }) => type),
      ...this.enemies.filter(near).map(({ enemyType }) => (enemyType === 'dybuk' ? 'dybukBlock' : enemyType)),
    ]);
  }

  destroy(): void {
    for (const npc of this.npcs) npc.destroy();
    for (const hunter of this.hunters) hunter.destroy();
    this.gallerist?.destroy();
    for (const collider of this.colliders) collider.destroy();
    for (const enemy of this.enemies) enemy.destroy();
    for (const sprite of this.sprites) sprite.destroy();
    this.obstacles.destroy(true);
    this.map.destroy();
    this.backdrop?.destroy();
    this.terrainOutline.destroy();
  }

  /** A black line along every terrain edge open to the air, so what blocks you reads apart from the backdrop behind it. */
  private paintTerrainOutline(area: Area): Phaser.GameObjects.Graphics {
    const graphics = this.scene.add.graphics();
    graphics.lineStyle(1, 0x000000, 1);
    graphics.beginPath();
    for (let row = 0; row < area.terrain.length; row++) {
      for (let column = 0; column < area.terrain[row]!.length; column++) {
        if (!isSolid(area, column, row)) continue;
        const frame = terrainFrame(area, column, row);
        if (frame === 0) continue;
        const left = column * TILE;
        const top = row * TILE;
        const right = left + TILE;
        const bottom = top + TILE;
        if (frame & 1) { graphics.moveTo(left, top); graphics.lineTo(right, top); }
        if (frame & 2) { graphics.moveTo(right, top); graphics.lineTo(right, bottom); }
        if (frame & 4) { graphics.moveTo(left, bottom); graphics.lineTo(right, bottom); }
        if (frame & 8) { graphics.moveTo(left, top); graphics.lineTo(left, bottom); }
      }
    }
    graphics.strokePath();
    return graphics;
  }

  /** Tiles of the theme first, then of every texture the level uses. */
  private paintTerrain(look: AreaLook): Phaser.Tilemaps.Tilemap {
    const { area } = this;
    const sheets = [this.themed('terrain'), ...look.textures.map((id) => this.textureSheet(look, id))];
    return this.makeMap(sheets, area.terrain, (c, r) => {
      if (!isSolid(area, c, r)) return -1;
      const id = textureAt(area.skin, look.textures, c, r);
      return (id === null ? 0 : look.textures.indexOf(id) + 1) * TERRAIN_FRAMES + terrainFrame(area, c, r);
    });
  }

  private paintBackdrop(look: AreaLook): Phaser.Tilemaps.Tilemap | null {
    const { backdrop } = this.area;
    if (!backdrop?.some((row) => /[^.]/.test(row))) return null;
    const sheets = look.textures.map((id) => this.textureSheet(look, id));
    const map = this.makeMap(sheets, backdrop, (c, r) => {
      const id = textureAt(backdrop, look.textures, c, r);
      if (id === null) return -1;
      return look.textures.indexOf(id) * TERRAIN_FRAMES + backdropFrame(backdrop, c, r, look.specs[id]?.inset === true);
    });
    const layer = map.createLayer(0, map.tilesets, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    layer.setDepth(-0.8);
    // Darker than the terrain, so it is clear what can be stood on.
    layer.forEachTile((tile) => (tile.tint = BACKDROP_TINT));
    this.cameras.sendBack(layer);
    return map;
  }

  private textureSheet(look: AreaLook, id: string): string {
    const sheet = look.specs[id]?.sheet;
    return sheet === undefined ? this.themed('terrain') : this.painted(sheet);
  }

  private makeMap(sheets: readonly string[], rows: readonly string[], tile: (column: number, row: number) => number): Phaser.Tilemaps.Tilemap {
    const data = rows.map((row, r) => Array.from(row, (_, c) => tile(c, r)));
    const map = this.scene.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    sheets.forEach((sheet, index) => map.addTilesetImage(`${index}`, sheet, TILE, TILE, 0, 0, index * TERRAIN_FRAMES));
    return map;
  }

  private collideWithWorld(sprite: Phaser.Physics.Arcade.Sprite): void {
    const { add } = this.scene.physics;
    this.colliders.push(add.collider(sprite, this.terrain), add.collider(sprite, this.obstacles));
  }

  private addEnemy(enemy: Enemy): void {
    this.enemies.push(enemy);
    if (enemy instanceof Vampling) this.collideWithWorld(enemy);
  }

  private removeEnemy(enemy: Enemy): void {
    this.enemies.splice(this.enemies.indexOf(enemy), 1);
    for (let index = this.colliders.length - 1; index >= 0; index--) {
      if (this.colliders[index]!.object1 === enemy) this.colliders.splice(index, 1)[0]!.destroy();
    }
    enemy.destroy();
  }

  /** Draws `key` at the bottom centre of (x, y); an obstacle also gets a black outline behind it. */
  private addSprite(x: number, y: number, key: string, outline: boolean): Phaser.GameObjects.Sprite {
    if (outline) {
      for (const [dx, dy] of OUTLINE_OFFSETS) {
        this.sprites.push(this.scene.add.sprite(x + dx, y + dy, key).setOrigin(0.5, 1).setTint(0x000000));
      }
    }
    const sprite = this.scene.add.sprite(x, y, key).setOrigin(0.5, 1);
    this.sprites.push(sprite);
    return sprite;
  }

  private addObject(object: LevelObject): void {
    const { id, type, x, y } = object;
    // The procession has its own members, hooks and waves, see Procession.
    if (type === 'marcher' || type === 'hook' || type === 'wave') return;
    if (type === 'stop') {
      this.stops.push({ object, sprite: this.addSprite(x, y, this.themed('checkpoint'), false) });
      return;
    }
    const { sprite: plainKey, width, height } = OBJECTS[type];
    const key = plainKey === null ? null : this.themed(plainKey);
    if (object.type === 'npc') {
      const npc = new Npc(this.scene, object, this.colored.has(object.characterId) || (this.inColor && !this.grey.has(object.characterId)), this.looks(object.characterId));
      if (this.echoes.has(object.characterId)) npc.sprite.setAlpha(0.85).setTint(0xffecb0);
      this.npcs.push(npc);
    }
    else if (object.type === 'trigger') this.triggers.push(object);
    else if (object.type === 'bubble') this.bubbles.push(object);
    if (object.type === 'decor') {
      const sheet = this.painted(decorKey(object.decorId, (one) => this.scene.textures.exists(one)));
      const decor = this.scene.add.sprite(x, y, sheet).setOrigin(0.5, 1).setDepth(-0.5);
      const alive = animationKey(decor.texture.key, 'loop');
      if (this.scene.anims.exists(alive)) decor.play(alive);
      this.cameras.sendBack(decor);
      this.sprites.push(decor);
      this.decors.push({ object, sprite: decor });
      if (object.image) this.hangPicture(decor, object.image, object.decorId);
      if (takesText(object.decorId) && object.text) this.writeSign(decor, object.text, object.decorId);
      return;
    }
    // A Klocek stands like terrain; its picture and size come from its spec.
    if (object.type === 'block') {
      const spec = this.blockSpecs[object.blockId];
      if (!spec || !this.scene.textures.exists(spec.sheet)) {
        console.warn(`No Klocek "${object.blockId}"`);
        return;
      }
      this.obstacles.add(this.addSprite(x, y, this.painted(spec.sheet), true));
      return;
    }
    // An arena has no sprite of its own: its mini-boss is the one drawn.
    if (object.type === 'arena') {
      // She fights at every meeting, but once a visit: gone once she has fled.
      if (object.fleeScene !== '' && !this.session.awaits(object.fleeScene)) return;
      const half = (object.width * TILE) / 2;
      const boss = new Boss(this.scene, this.place, object, { left: Math.max(0, x - half), right: Math.min(areaSize(this.area).width, x + half) });
      boss.standBy(object.characterId, object.masked === true);
      this.arenas.push({ object, boss });
      return this.addEnemy(boss);
    }
    // A Dybuk let out in this visit and not beaten comes out again after a death.
    if (object.type === 'dybukBlock' && this.session.isBroken(id) && !this.session.isDefeated(id)) return this.releaseDybuk(object);
    if (key === null || type === 'npc' || this.session.isDefeated(id) || this.session.isCollected(id) || this.session.isBroken(id)) return;
    if (object.type === 'gallerist') {
      // One per level; she does not come back once she has her painting.
      if (!this.gallerist && hasCommission(this.session.data, this.levelId)) this.gallerist = new Gallerist(this.scene, this.area, object);
      return;
    }

    if (object.type === 'boss') {
      const arena = { left: x - BOSS.arena.left, right: Math.min(areaSize(this.area).width, x + BOSS.arena.right) };
      this.boss = new Boss(this.scene, this.place, object, arena, object.checkpointId);
      return this.addEnemy(this.boss);
    }
    if (type === 'vampling') return this.addEnemy(new Vampling(this.scene, this.place, x, y, id));
    if (type === 'vampire') return this.addEnemy(new Vampire(this.scene, this.place, object));
    if (type === 'vampireMother') {
      return this.addEnemy(new VampireMother(this.scene, this.place, object, (child) => this.addEnemy(child)));
    }
    if (type === 'waterVampire') return this.addEnemy(new WaterVampire(this.scene, this.place, object));
    if (type === 'lightVampire') return this.addEnemy(new LightVampire(this.scene, this.place, object));
    if (type === 'hedgeVampire') return this.addEnemy(new HedgeVampire(this.scene, this.place, object));
    if (type === 'clerkVampire') return this.addEnemy(new ClerkVampire(this.scene, this.place, object));
    if (type === 'batling') return this.addEnemy(new Batling(this.scene, this.place, object));
    if (type === 'guardVampire') return this.addEnemy(new GuardVampire(this.scene, this.place, object));
    if (type === 'specialVampire') return this.addEnemy(new SpecialVampire(this.scene, this.place, object));
    if (object.type === 'hunter') {
      // Not every time: a resident who happens to be about.
      if (this.session.allows(object) && Math.random() < HUNTER.chance) this.hunters.push(new Hunter(this.scene, this.area, object, this.hunterHost));
      return;
    }
    if (type === 'candle') {
      const sprite = this.addSprite(x, y, key, false);
      sprite.play(animationKey(key, 'out'));
      this.candles.push({ object, sprite, lit: false });
      return;
    }

    // Not every time and not everywhere: which places have it is new in every visit.
    if (object.type === 'catnip') {
      const big = object.big === true;
      if (!this.cats || (!big && Math.random() >= CATNIP.chance)) return;
      const sprite = this.addSprite(x, y, big ? 'catnip-big' : key, false);
      sprite.play(animationKey(sprite.texture.key, 'loop'));
      this.things.push(object);
      this.catnip.push({ x, y, sprite, big, fresh: true, eaten: false });
      return;
    }

    const sprite = this.addSprite(x, y, key, OBSTACLE_TYPES.includes(type));
    this.things.push(object);
    // Objects are alive when their asset has a looped animation.
    const loop = animationKey(key, 'loop');
    if (this.scene.anims.exists(loop)) sprite.play(loop);
    const box = boxAt(x, y, width, height);
    if (type === 'brush' || type === 'garlic' || type === 'onion') this.items.push({ id, type, object: object as SimpleObject, box, sprite });
    else if (type === 'artist' || type === 'cook') {
      const idle = animationKey(key, 'idle');
      if (this.scene.anims.exists(idle)) sprite.play(idle);
      // Gone once spoken to, and for good once they have sold or given something here.
      const mark = this.scene.add.sprite(x, y - VENDOR_MARK_HEIGHT, 'mark').setOrigin(0.5, 1);
      mark.play(animationKey('mark', 'loop'));
      this.sprites.push(mark);
      this.vendors.push({ object: object as SimpleObject, sprite, mark });
    } else if (object.type === 'book') {
      const mark = this.scene.add.sprite(x, y - BOOK_MARK_HEIGHT, 'mark').setOrigin(0.5, 1);
      mark.play(animationKey('mark', 'loop'));
      this.sprites.push(mark);
      this.books.push({ object, mark });
    } else if (type === 'turpentine') this.puddles.push(box);
    else if (type === 'portal') this.portals.push(object);
    else if (type === 'checkpoint') this.checkpoints.push({ object, box, sprite });
    else if (type === 'finish') this.finish = box;
    else if (type === 'easel') {
      this.obstacles.add(sprite);
      this.paintEasel(object, sprite);
    } else if (type === 'greyBlock' || type === 'dybukBlock') {
      this.obstacles.add(sprite);
      this.blocks.push({ object, box, sprite });
      // Its eyes do not blink together with the other blocks'.
      if (type === 'dybukBlock' && sprite.anims.isPlaying) sprite.anims.setProgress(Math.random());
    }
  }

  private readonly hunterHost = {
    defeat: (enemy: Enemy): void => this.defeat(enemy),
    onDrained: (hunter: Hunter): void => void this.scene.events.emit(HUNTER_EVENT, 'drained', hunter),
    onRescued: (hunter: Hunter): void => {
      // His thanks: a clove of garlic left at his feet, once per hunter until the level starts again.
      this.addObject({ id: `${hunter.object.id}-gift`, type: 'garlic', x: hunter.sprite.x, y: hunter.object.y });
      this.scene.events.emit(HUNTER_EVENT, 'rescued', hunter);
    },
  };

  /** One of Lomdi's paintings on the canvas of the easel. */
  private paintEasel({ id }: LevelObject, easel: Phaser.GameObjects.Sprite): void {
    const index = drawingForEasel(this.drawings.length, this.levelId, `${this.area.id}/${id}`);
    if (index === null) return;
    const key = drawingTexture(this.scene.textures, this.drawings[index]!);
    const left = easel.x - easel.width / 2 + EASEL_CANVAS.x;
    const top = easel.y - easel.height + EASEL_CANVAS.y;
    this.sprites.push(this.scene.add.sprite(left, top, key).setOrigin(0, 0).setDepth(easel.depth));
  }
}

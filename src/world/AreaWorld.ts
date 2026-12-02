import Phaser from 'phaser';
import { COLOR, STORY, TILE } from '../config/gameplay';
import { animationKey } from '../core/assets';
import type { Circle, Stain } from '../core/zones';
import { boxAt, overlaps, type Box } from '../core/box';
import type { ItemType, Session } from '../core/session';
import type { Enemy, EnemyContext } from '../entities/Enemy';
import type { Heroine } from '../entities/Heroine';
import { Vampire } from '../entities/Vampire';
import { Npc } from '../entities/Npc';
import { VampireMother } from '../entities/VampireMother';
import { Vampling } from '../entities/Vampling';
import { OBJECTS } from '../level/objects';
import { areaSize, isSolid, terrainFrame } from '../level/terrain';
import type { Area, BubbleObject, LevelObject, NpcObject, ObjectType, PortalObject, TriggerObject } from '../level/types';
import type { Cameras } from './cameras';
import { emitSound, pigmentBurst, PIGMENTS } from './effects';

const PORTAL_RANGE = TILE;

interface Item {
  id: string;
  type: ItemType;
  box: Box;
  sprite: Phaser.GameObjects.Sprite;
}

/** Everything that exists in one area. Built on entry and destroyed on leaving. */
export class AreaWorld {
  readonly area: Area;
  readonly enemies: Enemy[] = [];
  private readonly scene: Phaser.Scene;
  private readonly session: Session;
  private readonly map: Phaser.Tilemaps.Tilemap;
  private readonly terrain: Phaser.Tilemaps.TilemapLayer;
  private readonly obstacles: Phaser.Physics.Arcade.StaticGroup;
  private readonly colliders: Phaser.Physics.Arcade.Collider[] = [];
  private readonly sprites: Phaser.GameObjects.Sprite[] = [];
  private readonly puddles: Box[] = [];
  private readonly portals: PortalObject[] = [];
  private readonly checkpoints: { object: LevelObject; box: Box; sprite: Phaser.GameObjects.Sprite }[] = [];
  private readonly npcs: Npc[] = [];
  private readonly triggers: TriggerObject[] = [];
  private readonly bubbles: BubbleObject[] = [];
  private readonly things: LevelObject[] = [];
  private finish: Box | null = null;
  private items: Item[] = [];

  constructor(scene: Phaser.Scene, area: Area, session: Session, heroine: Heroine, cameras: Cameras) {
    this.scene = scene;
    this.area = area;
    this.session = session;

    const { width, height } = areaSize(area);
    // The floor stays open: falling below the world is how a hole kills.
    scene.physics.world.setBounds(0, 0, width, height, true, true, false, false);

    const data = area.terrain.map((row, r) =>
      [...row].map((_, c) => (isSolid(area, c, r) ? terrainFrame(area, c, r) : -1)),
    );
    this.map = scene.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tileset = this.map.addTilesetImage('terrain', 'terrain', TILE, TILE)!;
    this.terrain = this.map.createLayer(0, tileset, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    this.terrain.setCollisionByExclusion([-1]);
    cameras.sendBack(this.terrain);
    this.obstacles = scene.physics.add.staticGroup();

    this.collideWithWorld(heroine);
    for (const object of area.objects) this.addObject(object);
  }

  step(context: EnemyContext): void {
    // Mothers append to the list while it is walked; newcomers start moving next frame.
    for (const enemy of [...this.enemies]) enemy.step(context);
    for (const npc of this.npcs) {
      const { sceneId } = npc.object;
      npc.step(context.heroineX, sceneId !== '' && !this.session.hasSeen(sceneId));
    }
  }

  /** Enemies that fell into a hole are gone for good. */
  removeFallen(): void {
    const limit = areaSize(this.area).height + TILE * 2;
    for (const enemy of [...this.enemies]) {
      if (enemy.hitbox.top > limit) this.removeEnemy(enemy);
    }
  }

  collectItems(heroine: Box): ItemType[] {
    const taken = this.items.filter(({ box }) => overlaps(box, heroine));
    for (const { id, type, sprite } of taken) {
      this.session.collect(id, type);
      sprite.destroy();
    }
    if (taken.length > 0) this.items = this.items.filter((item) => !taken.includes(item));
    return taken.map(({ type }) => type);
  }

  defeat(enemy: Enemy): void {
    const { left, right, top, bottom } = enemy.hitbox;
    emitSound(this.scene, 'stomp');
    pigmentBurst(this.scene, (left + right) / 2, (top + bottom) / 2);
    if (enemy.levelId !== null) this.session.defeat(enemy.levelId);
    this.addStain((left + right) / 2, (top + bottom) / 2);
    this.removeEnemy(enemy);
  }

  /** Circles without colour, around every vampire. */
  get zones(): Circle[] {
    return this.enemies.map(({ hitbox: { left, right, top, bottom }, enemyType }) => ({
      x: (left + right) / 2,
      y: (top + bottom) / 2,
      radius: enemyType === 'vampireMother' ? COLOR.motherZone : COLOR.zone,
    }));
  }

  get stains(): Stain[] {
    return this.session.stainsIn(this.area.id);
  }

  private addStain(x: number, y: number): void {
    const stain: Stain = { x, y, radius: 0, color: PIGMENTS[Math.floor(Math.random() * PIGMENTS.length)]! };
    this.session.addStain(this.area.id, stain);
    this.scene.tweens.add({ targets: stain, radius: COLOR.stain, duration: COLOR.growTime, ease: 'Back.easeOut' });
  }

  touchesPuddle(heroine: Box): boolean {
    return this.puddles.some((puddle) => overlaps(puddle, heroine));
  }

  checkpointAt(heroine: Box): LevelObject | undefined {
    return this.checkpoints.find(({ box }) => overlaps(box, heroine))?.object;
  }

  /** Raises the flag of the active checkpoint only. */
  showCheckpoint(id: string | null): void {
    for (const { object, sprite } of this.checkpoints) {
      sprite.play(animationKey('checkpoint', object.id === id ? 'reached' : 'idle'), true);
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

  npcAt(x: number, y: number): NpcObject | undefined {
    return this.npcs
      .map(({ object }) => object)
      .find((npc) => npc.sceneId !== '' && Math.abs(npc.x - x) < STORY.talkRange && Math.abs(npc.y - y) < TILE);
  }

  /** The scene whose column the heroine is crossing. */
  triggerAt(x: number): TriggerObject | undefined {
    return this.triggers.find((trigger) => Math.abs(trigger.x - x) < STORY.triggerRange && !this.session.hasSeen(trigger.sceneId));
  }

  /** Takes the nearby bubble: it is shown once per visit. */
  takeBubble(x: number, y: number): BubbleObject | undefined {
    const index = this.bubbles.findIndex(
      (bubble) => Math.abs(bubble.x - x) < STORY.bubbleRange && Math.abs(bubble.y - y) < STORY.bubbleRange,
    );
    return index < 0 ? undefined : this.bubbles.splice(index, 1)[0];
  }

  /** Types of everything near the heroine. */
  typesNear(x: number, y: number): Set<ObjectType> {
    const near = (point: { x: number; y: number }): boolean =>
      Math.abs(point.x - x) < STORY.sightX && Math.abs(point.y - y) < STORY.sightY;
    return new Set<ObjectType>([
      ...this.things.filter((thing) => near(thing) && !this.session.isCollected(thing.id)).map(({ type }) => type),
      ...this.enemies.filter(near).map(({ enemyType }) => enemyType),
    ]);
  }

  destroy(): void {
    for (const npc of this.npcs) npc.destroy();
    for (const collider of this.colliders) collider.destroy();
    for (const enemy of this.enemies) enemy.destroy();
    for (const sprite of this.sprites) sprite.destroy();
    this.obstacles.destroy(true);
    this.map.destroy();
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

  private addObject(object: LevelObject): void {
    const { id, type, x, y } = object;
    const { sprite: key, width, height } = OBJECTS[type];
    if (object.type === 'npc') this.npcs.push(new Npc(this.scene, object));
    else if (object.type === 'trigger') this.triggers.push(object);
    else if (object.type === 'bubble') this.bubbles.push(object);
    if (key === null || type === 'npc' || this.session.isDefeated(id) || this.session.isCollected(id)) return;

    if (type === 'vampling') return this.addEnemy(new Vampling(this.scene, this.area, x, y, id));
    if (type === 'vampire') return this.addEnemy(new Vampire(this.scene, this.area, object));
    if (type === 'vampireMother') {
      return this.addEnemy(new VampireMother(this.scene, this.area, object, (child) => this.addEnemy(child)));
    }

    const sprite = this.scene.add.sprite(x, y, key).setOrigin(0.5, 1);
    this.sprites.push(sprite);
    this.things.push(object);
    // Objects are alive when their asset has a looped animation.
    const loop = animationKey(key, 'loop');
    if (this.scene.anims.exists(loop)) sprite.play(loop);
    const box = boxAt(x, y, width, height);
    if (type === 'brush' || type === 'garlic' || type === 'onion') this.items.push({ id, type, box, sprite });
    else if (type === 'turpentine') this.puddles.push(box);
    else if (type === 'portal') this.portals.push(object);
    else if (type === 'checkpoint') this.checkpoints.push({ object, box, sprite });
    else if (type === 'finish') this.finish = box;
    else if (type === 'easel') this.obstacles.add(sprite);
  }
}

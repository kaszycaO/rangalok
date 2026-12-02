import Phaser from 'phaser';
import { CAMERA, MAX_FRAME_TIME, TILE } from '../config/gameplay';
import type { InputState } from '../core/input';
import { Heroine } from '../entities/Heroine';
import { OBJECTS } from '../level/objects';
import { areaSize, isSolid } from '../level/terrain';
import type { Area, Level, Point } from '../level/types';
import type { TouchControls } from '../ui/touchControls';

const TERRAIN_TOP = 0;
const TERRAIN_FILL = 1;

export class GameScene extends Phaser.Scene {
  private readonly controls: InputState;
  private readonly touch: TouchControls;
  private level!: Level;
  private area!: Area;
  private heroine!: Heroine;
  private portals: Phaser.GameObjects.Sprite[] = [];

  constructor(controls: InputState, touch: TouchControls) {
    super('game');
    this.controls = controls;
    this.touch = touch;
  }

  init(level: Level): void {
    this.level = level;
    this.area = level.main;
    this.portals = [];
  }

  create(): void {
    const terrain = this.createTerrain();
    this.createObjects();
    const { x, y } = this.start;
    this.heroine = new Heroine(this, x, y);
    this.physics.add.collider(this.heroine, terrain);

    // The floor stays open: falling below the world is how a hole kills.
    const { width, height } = areaSize(this.area);
    this.physics.world.setBounds(0, 0, width, height, true, true, false, false);
    this.heroine.setCollideWorldBounds(true);

    this.cameras.main.setBackgroundColor('#ffad70');
    this.cameras.main.startFollow(this.heroine, true, CAMERA.lerp, CAMERA.lerp);
    this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    });
  }

  override update(time: number, rawDelta: number): void {
    const delta = Math.min(rawDelta, MAX_FRAME_TIME);
    this.heroine.step(this.controls, delta);
    this.physics.world.update(time, delta);
    this.cameras.main.setFollowOffset(-this.heroine.facing * CAMERA.lookAhead, 0);

    if (this.heroine.y > areaSize(this.area).height + this.heroine.height) {
      this.heroine.respawn(this.start.x, this.start.y);
    }

    const portal = this.heroine.body.blocked.down
      ? this.portals.find(({ x, y }) => Math.abs(this.heroine.x - x) < TILE && Math.abs(this.heroine.y - y) < TILE)
      : undefined;
    this.touch.setInteractVisible(portal !== undefined);
    if (this.controls.consume('interact') && portal) {
      this.tweens.add({ targets: portal, alpha: 0.2, duration: 120, yoyo: true, repeat: 2 });
    }
    this.controls.consume('breath');
  }

  /** Read by end-to-end tests. */
  get heroineState(): { x: number; y: number; velocityX: number; velocityY: number; onGround: boolean } {
    const { x, y, body } = this.heroine;
    return { x, y, velocityX: body.velocity.x, velocityY: body.velocity.y, onGround: body.blocked.down };
  }

  private get start(): Point {
    // Validation guarantees exactly one start.
    return this.level.main.objects.find(({ type }) => type === 'start')!;
  }

  private createTerrain(): Phaser.Tilemaps.TilemapLayer {
    const data = this.area.terrain.map((row, r) =>
      [...row].map((_, c) => {
        if (!isSolid(this.area, c, r)) return -1;
        return isSolid(this.area, c, r - 1) ? TERRAIN_FILL : TERRAIN_TOP;
      }),
    );
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tileset = map.addTilesetImage('terrain', 'terrain', TILE, TILE)!;
    const layer = map.createLayer(0, tileset, 0, 0) as Phaser.Tilemaps.TilemapLayer;
    layer.setCollisionByExclusion([-1]);
    return layer;
  }

  /** Objects are only drawn for now; stage 3 gives them behaviour. */
  private createObjects(): void {
    for (const { type, x, y } of this.area.objects) {
      const { sprite } = OBJECTS[type];
      if (sprite === null) continue;
      const image = this.add.sprite(x, y, sprite).setOrigin(0.5, 1);
      if (type === 'portal') this.portals.push(image);
    }
  }

  /** Keeps the view inside the area; a view larger than the area is centred and rests on its floor. */
  private fitCamera(): void {
    const camera = this.cameras.main;
    const { width, height } = areaSize(this.area);
    const viewWidth = Math.max(width, camera.width);
    const viewHeight = Math.max(height, camera.height);
    camera.setBounds((width - viewWidth) / 2, height - viewHeight, viewWidth, viewHeight);
  }
}

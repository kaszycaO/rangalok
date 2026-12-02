import Phaser from 'phaser';
import { CAMERA, MAX_FRAME_TIME, TILE } from '../config/gameplay';
import type { InputState } from '../core/input';
import { Heroine } from '../entities/Heroine';
import { createTestLevel } from '../levels/testLevel';
import type { TouchControls } from '../ui/touchControls';

const TERRAIN_TOP = 0;
const TERRAIN_FILL = 1;

export class GameScene extends Phaser.Scene {
  private heroine!: Heroine;
  private portal!: Phaser.GameObjects.Sprite;
  private worldHeight = 0;
  private readonly level = createTestLevel();

  constructor(
    private readonly controls: InputState,
    private readonly touch: TouchControls,
  ) {
    super('game');
  }

  create(): void {
    const { solid, spawn, portal } = this.level;
    const worldWidth = solid[0]!.length * TILE;
    this.worldHeight = solid.length * TILE;

    const data = solid.map((row, r) =>
      row.map((filled, c) => (!filled ? -1 : solid[r - 1]?.[c] ? TERRAIN_FILL : TERRAIN_TOP)),
    );
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tileset = map.addTilesetImage('terrain', 'terrain', TILE, TILE)!;
    const terrain = map.createLayer(0, tileset, 0, 0)!;
    terrain.setCollisionByExclusion([-1]);

    this.portal = this.add.sprite(portal.x, portal.y, 'portal').setOrigin(0.5, 1);
    this.heroine = new Heroine(this, spawn.x, spawn.y);
    this.physics.add.collider(this.heroine, terrain as Phaser.Tilemaps.TilemapLayer);

    // The floor stays open: falling below the world is how a hole kills.
    this.physics.world.setBounds(0, 0, worldWidth, this.worldHeight, true, true, false, false);
    this.heroine.setCollideWorldBounds(true);

    const camera = this.cameras.main;
    camera.setBackgroundColor('#ffad70');
    camera.setBounds(0, 0, worldWidth, this.worldHeight);
    camera.startFollow(this.heroine, true, CAMERA.lerp, CAMERA.lerp);
  }

  override update(time: number, rawDelta: number): void {
    const delta = Math.min(rawDelta, MAX_FRAME_TIME);
    this.heroine.step(this.controls, delta);
    this.physics.world.update(time, delta);
    this.cameras.main.setFollowOffset(-this.heroine.facing * CAMERA.lookAhead, 0);

    const { spawn } = this.level;
    if (this.heroine.y > this.worldHeight + this.heroine.height) this.heroine.respawn(spawn.x, spawn.y);

    const atPortal = Math.abs(this.heroine.x - this.portal.x) < TILE && this.heroine.body.blocked.down;
    this.touch.setInteractVisible(atPortal);
    if (this.controls.consume('interact') && atPortal) {
      this.tweens.add({ targets: this.portal, alpha: 0.2, duration: 120, yoyo: true, repeat: 2 });
    }
    this.controls.consume('breath');
  }

  /** Read by end-to-end tests. */
  get heroineState(): { x: number; y: number; velocityX: number; velocityY: number; onGround: boolean } {
    const { x, y, body } = this.heroine;
    return { x, y, velocityX: body.velocity.x, velocityY: body.velocity.y, onGround: body.blocked.down };
  }
}

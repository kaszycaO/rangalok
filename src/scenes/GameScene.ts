import Phaser from 'phaser';
import { BREATH, CAMERA, MAX_FRAME_TIME, STOMP, TILE } from '../config/gameplay';
import { animationKey } from '../core/assets';
import { isStomp, overlaps, type Box } from '../core/box';
import { BreathController } from '../core/breath';
import type { InputState } from '../core/input';
import { Session, type DeathResult } from '../core/session';
import { Heroine } from '../entities/Heroine';
import { areaSize, isSolid } from '../level/terrain';
import type { Area, Level, Point, PortalObject } from '../level/types';
import type { Hud } from '../ui/hud';
import type { TouchControls } from '../ui/touchControls';
import { AreaWorld } from '../world/AreaWorld';

const FADE_TIME = 250;

export class GameScene extends Phaser.Scene {
  session!: Session;
  private readonly controls: InputState;
  private readonly touch: TouchControls;
  private readonly createHud: () => Hud;
  private level!: Level;
  private currentWorld: AreaWorld | null = null;
  private heroine!: Heroine;
  private hud!: Hud;
  private breath!: BreathController;
  private cloud!: Phaser.GameObjects.Sprite;
  private inTransition = false;

  constructor(controls: InputState, touch: TouchControls, createHud: () => Hud) {
    super('game');
    this.controls = controls;
    this.touch = touch;
    this.createHud = createHud;
  }

  init(level: Level): void {
    this.level = level;
    this.session = new Session();
    this.breath = new BreathController();
    this.inTransition = false;
    // Phaser has already destroyed the objects of a previous run.
    this.currentWorld = null;
  }

  create(): void {
    this.hud = this.createHud();
    this.heroine = new Heroine(this, this.start.x, this.start.y);
    this.heroine.setDepth(1);
    this.heroine.setCollideWorldBounds(true);
    this.cloud = this.add.sprite(0, 0, 'breath').setDepth(2).setVisible(false);
    this.cloud.play(animationKey('breath', 'loop'));
    this.cameras.main.startFollow(this.heroine, true, CAMERA.lerp, CAMERA.lerp);
    this.enter(this.level.main, this.start);

    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    });
  }

  override update(time: number, rawDelta: number): void {
    if (this.inTransition) {
      this.controls.discardPresses();
      return;
    }
    const delta = Math.min(rawDelta, MAX_FRAME_TIME);
    this.session.update(delta);
    this.updateBreath(delta);

    const previousBottom = this.heroine.body.bottom;
    this.heroine.step(this.controls, delta, {
      breathing: this.breath.active,
      stakes: this.enemyBelow(),
      invulnerable: this.session.invulnerable,
    });
    const { worldView } = this.cameras.main;
    this.world.step({
      deltaMs: delta,
      heroineX: this.heroine.x,
      view: { left: worldView.left, right: worldView.right, top: worldView.top, bottom: worldView.bottom },
    });
    this.physics.world.update(time, delta);
    this.world.removeFallen();
    this.cameras.main.setFollowOffset(-this.heroine.facing * CAMERA.lookAhead, 0);

    this.world.collectItems(this.heroine.box);
    this.breatheOnEnemies();
    this.resolveContacts(previousBottom);
    if (!this.inTransition) this.updatePortal();

    this.hud.update(this.session);
    this.touch.setBreath(this.session.hasGarlic && !this.breath.active, this.breath.cooldownFraction);
  }

  /** Read by end-to-end tests. */
  get heroineState() {
    const { x, y, body } = this.heroine;
    return {
      x,
      y,
      velocityX: body.velocity.x,
      velocityY: body.velocity.y,
      onGround: body.blocked.down,
      area: this.world.area.id,
      animation: this.heroine.anims.getName(),
      breathing: this.breath.active,
      invulnerable: this.session.invulnerable,
      lives: this.session.lives,
      brushes: this.session.brushes,
      hasGarlic: this.session.hasGarlic,
      enemies: this.world.enemies.map(({ enemyType, harmful, x: enemyX, y: enemyY }) => ({
        type: enemyType,
        harmful,
        x: enemyX,
        y: enemyY,
      })),
    };
  }

  private get world(): AreaWorld {
    return this.currentWorld!;
  }

  private get start(): Point {
    // Validation guarantees exactly one start.
    return this.level.main.objects.find(({ type }) => type === 'start')!;
  }

  private enter(area: Area, { x, y }: Point): void {
    this.currentWorld?.destroy();
    this.heroine.respawn(x, y);
    this.currentWorld = new AreaWorld(this, area, this.session, this.heroine);
    this.cameras.main.setBackgroundColor(area === this.level.main ? '#ffad70' : '#331a5c');
    this.fitCamera();
    this.cameras.main.centerOn(x, y);
  }

  private transition(action: () => void): void {
    this.inTransition = true;
    this.breath.reset();
    this.cloud.setVisible(false);
    this.touch.setInteractVisible(false);
    const camera = this.cameras.main;
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      action();
      this.inTransition = false;
      camera.fadeIn(FADE_TIME);
    });
    camera.fadeOut(FADE_TIME);
  }

  private updateBreath(delta: number): void {
    this.breath.update(delta, this.session.hasGarlic);
    if (this.controls.consume('breath')) this.breath.start(this.session.hasGarlic);
    this.cloud.setVisible(this.breath.active);
  }

  private breatheOnEnemies(): void {
    if (!this.breath.active) return;
    const { x, y } = this.heroine.feet;
    const { facing } = this.heroine;
    const mouthX = x + facing * 6;
    const mouthY = y - BREATH.mouth;
    const reach = this.breathReach(mouthX, mouthY, facing);
    this.cloud
      .setPosition(mouthX, mouthY)
      .setOrigin(facing > 0 ? 0 : 1, 0.5)
      .setFlipX(facing < 0)
      .setScale(reach / this.cloud.width, 1);
    const area: Box = {
      left: facing > 0 ? mouthX : mouthX - reach,
      right: facing > 0 ? mouthX + reach : mouthX,
      top: mouthY - BREATH.height / 2,
      bottom: mouthY + BREATH.height / 2,
    };
    for (const enemy of this.world.enemies.filter(({ hitbox }) => overlaps(hitbox, area))) this.world.defeat(enemy);
  }

  /** Walls stop the breath. */
  private breathReach(x: number, y: number, facing: -1 | 1): number {
    const row = Math.floor(y / TILE);
    for (let distance = 0; distance < BREATH.reach; distance++) {
      if (isSolid(this.world.area, Math.floor((x + facing * distance) / TILE), row)) return Math.max(1, distance);
    }
    return BREATH.reach;
  }

  private enemyBelow(): boolean {
    const { box, body } = this.heroine;
    if (body.blocked.down || body.velocity.y <= 0) return false;
    const below = { ...box, bottom: box.bottom + STOMP.stakesRange };
    return this.world.enemies.some(({ hitbox }) => hitbox.top >= box.top && overlaps(hitbox, below));
  }

  private resolveContacts(previousBottom: number): void {
    const { box } = this.heroine;
    if (box.top > areaSize(this.world.area).height) {
      this.die(this.session.die());
      return;
    }
    const stomped = this.world.enemies.filter(({ hitbox }) => isStomp(previousBottom, box, hitbox));
    if (stomped.length > 0) {
      for (const enemy of stomped) this.world.defeat(enemy);
      this.heroine.bounce(this.controls.isHeld('jump') ? STOMP.highBounceSpeed : STOMP.bounceSpeed);
      return;
    }
    const hurt =
      this.world.touchesPuddle(box) ||
      this.world.enemies.some((enemy) => enemy.harmful && overlaps(enemy.hitbox, box));
    if (!hurt) return;
    const result = this.session.hit();
    if (result === 'died' || result === 'gameOver') this.die(result);
  }

  private die(result: DeathResult): void {
    this.hud.update(this.session);
    if (result === 'gameOver') this.hud.toast('Koniec żyć. Zaczynasz Poziom od nowa.');
    this.transition(() => this.enter(this.level.main, this.start));
  }

  private updatePortal(): void {
    const { x, y } = this.heroine.feet;
    const portal = this.heroine.body.blocked.down ? this.world.portalAt(x, y) : undefined;
    this.touch.setInteractVisible(portal !== undefined);
    if (this.controls.consume('interact') && portal) this.usePortal(portal);
  }

  private usePortal({ targetPortalId }: PortalObject): void {
    for (const area of [this.level.main, ...this.level.hiddenRooms]) {
      const target = area.objects.find(({ id }) => id === targetPortalId);
      if (target) this.transition(() => this.enter(area, target));
    }
  }

  /** Keeps the view inside the area; a view larger than the area is centred and rests on its floor. */
  private fitCamera(): void {
    const camera = this.cameras.main;
    const { width, height } = areaSize(this.world.area);
    const viewWidth = Math.max(width, camera.width);
    const viewHeight = Math.max(height, camera.height);
    camera.setBounds((width - viewWidth) / 2, height - viewHeight, viewWidth, viewHeight);
  }
}

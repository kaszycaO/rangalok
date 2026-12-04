import Phaser from 'phaser';
import { BOSS } from '../config/gameplay';
import { animationKey } from '../core/assets';
import { boxAt, type Box } from '../core/box';
import { BossBrain, isWarning, type BossId, type BossMove } from '../core/bossBrain';
import { npcSprite, OBJECTS } from '../level/objects';
import type { BossObject } from '../level/types';
import { emitSound, pigmentBurst } from '../world/effects';
import type { Actor } from './Npc';
import { Enemy, type EnemyContext, type EnemyPlace } from './Enemy';

export const BOSS_PHASES: readonly BossId[] = ['izabela', 'vladimir'];
const BLINK_TIME = 90;
/** Izabela is in the air for these: she rises, calls her helpers and floats above them. */
const ALOFT: readonly BossMove[] = ['summonWarning', 'summon', 'hover', 'land'];
/** Tint of Vladimir while he charges and nothing can hurt him. */
const UNSTOPPABLE_TINT = 0xff8a8a;

/** What a boss does to the world. */
export interface BossHost {
  onThrow(boss: Boss): void;
  onSummon(boss: Boss): void;
  onFlash(boss: Boss): void;
  onAttack(boss: Boss): void;
  onBurst(): void;
}

/** The two bosses of the chapter, one after another, in one place. They do nothing before the fight begins. */
export class Boss extends Enemy implements Actor {
  readonly object: BossObject;
  readonly arena: { left: number; right: number };
  phase = 0;
  fighting = false;
  hitsLeft: number = BOSS.hits;
  present = true;
  host: BossHost | null = null;
  private brain!: BossBrain;
  private fromX = 0;
  private fromY = 0;
  private toX = 0;
  private spot = 0;
  private thrown = 0;
  private direction: -1 | 1 = -1;

  constructor(scene: Phaser.Scene, place: EnemyPlace, object: BossObject, worldWidth: number) {
    super(scene, place, 'boss', object.x, object.y, object.id);
    this.object = object;
    this.arena = { left: object.x - BOSS.arena.left, right: Math.min(worldWidth, object.x + BOSS.arena.right) };
  }

  get sprite(): this {
    return this;
  }

  get bossId(): BossId {
    return BOSS_PHASES[this.phase]!;
  }

  get move(): BossMove {
    return this.brain.move;
  }

  get progress(): number {
    return this.brain.progress;
  }

  get beaten(): boolean {
    return this.hitsLeft <= 0;
  }

  private get flying(): boolean {
    return this.bossId === 'vladimir' && (this.move === 'fly' || this.move === 'escape');
  }

  private get aloft(): boolean {
    return this.bossId === 'izabela' && ALOFT.includes(this.move);
  }

  /** Vladimir's charge cannot be stopped: he can be hurt only while he warns of it and after it. */
  private get unstoppable(): boolean {
    return this.bossId === 'vladimir' && this.move === 'dash';
  }

  private get perch(): { x: number; y: number } {
    const { left, right } = this.arena;
    return { x: Phaser.Math.Linear(left, right, BOSS.perch.at), y: this.object.y - BOSS.perch.height };
  }

  /** Ready to fight; `patience` makes its warnings longer. */
  startPhase(phase: number, patience: number): void {
    this.phase = phase;
    this.hitsLeft = BOSS.hits;
    this.fighting = false;
    this.brain = new BossBrain(this.bossId, patience);
    this.spot = 0;
    this.dress(this.bossId);
    this.appear(this.object.x);
  }

  /** The boss plays everyone its scenes need. */
  dress(characterId: string): void {
    const key = `boss-${characterId}`;
    this.setTexture(this.scene.textures.exists(key) ? key : npcSprite(characterId), 0);
    const idle = animationKey(this.texture.key, 'idle');
    if (this.scene.anims.exists(idle)) this.play(idle, true);
  }

  appear(x: number): void {
    this.present = true;
    this.scene.tweens.killTweensOf(this);
    this.setPosition(x, this.object.y).setAlpha(1).setVisible(true).setFlipX(true).clearTint();
  }

  override get hitbox(): Box {
    const { width, height } = OBJECTS.boss;
    if (this.flying) return boxAt(this.x, this.y - 12, 32, 18);
    return boxAt(this.x, this.y, width, height);
  }

  override get harmful(): boolean {
    return this.fighting && !this.beaten && !this.brain.shaken && this.move !== 'glide' && !this.flying && !this.aloft;
  }

  /** She must be able to land next to a beaten one. */
  override get solid(): boolean {
    return this.fighting;
  }

  /** True when the hit counted. */
  strike(): boolean {
    if (!this.fighting || this.beaten || this.brain.shaken || this.unstoppable) return false;
    this.hitsLeft--;
    const { left, right, top, bottom } = this.hitbox;
    pigmentBurst(this.scene, (left + right) / 2, (top + bottom) / 2);
    emitSound(this.scene, 'stomp');
    this.setY(this.object.y);
    if (this.beaten) {
      this.fighting = false;
      this.clearTint();
      this.setAlpha(1);
      this.animate('hurt');
      return true;
    }
    this.brain.hurt();
    this.begin(this.x);
    return true;
  }

  step({ deltaMs, heroineX }: EnemyContext): void {
    if (!this.fighting) return;
    if (this.brain.update(deltaMs)) this.begin(heroineX);
    const { progress, move } = this.brain;
    const { y } = this.object;
    const facesHer = ['rest', 'throwWarning', 'throw', 'summonWarning', 'summon', 'flashWarning', 'flash', 'dashWarning', 'hover'];
    if (facesHer.includes(move)) this.setFlipX(heroineX < this.x);
    switch (move) {
      case 'throw':
        while (this.thrown < BOSS.folders && progress >= this.thrown / BOSS.folders) {
          this.thrown++;
          this.host?.onThrow(this);
        }
        break;
      case 'dash':
        this.setX(Phaser.Math.Clamp(this.x + (this.direction * BOSS.dashSpeed * deltaMs) / 1000, this.leftEdge, this.rightEdge));
        if (this.x === this.leftEdge || this.x === this.rightEdge) {
          emitSound(this.scene, 'slam');
          this.brain.next();
          this.begin(heroineX);
        }
        break;
      case 'summonWarning':
      case 'land': {
        const to = move === 'land' ? { x: this.toX, y } : this.perch;
        const eased = Phaser.Math.Easing.Sine.InOut(progress);
        this.setPosition(Phaser.Math.Linear(this.fromX, to.x, eased), Phaser.Math.Linear(this.fromY, to.y, eased));
        break;
      }
      case 'summon':
      case 'hover': {
        const { x, y: high } = this.perch;
        this.setPosition(x, high + Math.sin(this.scene.time.now / 300) * 2);
        break;
      }
      case 'glide':
      case 'fly':
      case 'escape': {
        const height = this.flying ? BOSS.flightArc : BOSS.glideArc;
        const eased = Phaser.Math.Easing.Sine.InOut(progress);
        this.setPosition(Phaser.Math.Linear(this.fromX, this.toX, eased), y - Math.sin(progress * Math.PI) * height);
        break;
      }
      default:
        this.setY(y);
    }
    if (this.unstoppable) this.setTint(UNSTOPPABLE_TINT);
    else this.clearTint();
    this.setAlpha((move === 'hurt' || move === 'escape') && this.scene.time.now % (2 * BLINK_TIME) < BLINK_TIME ? 0.35 : 1);
    this.show();
  }

  private get leftEdge(): number {
    return this.arena.left + BOSS.margin;
  }

  private get rightEdge(): number {
    return this.arena.right - BOSS.margin;
  }

  /** A move has just begun. */
  private begin(heroineX: number): void {
    const { move } = this.brain;
    this.fromX = this.x;
    this.fromY = this.y;
    if (move === 'burst') this.host?.onBurst();
    if (isWarning(move) && move !== 'burstWarning') {
      this.host?.onAttack(this);
      if (move === 'dashWarning') this.direction = heroineX < this.x ? -1 : 1;
    }
    if (move === 'throw') this.thrown = 0;
    else if (move === 'summon') this.host?.onSummon(this);
    else if (move === 'flash') this.host?.onFlash(this);
    else if (move === 'dash') {
      this.direction = heroineX < this.x ? -1 : 1;
      this.setFlipX(this.direction < 0);
    } else if (move === 'glide' || move === 'land' || (move === 'escape' && this.bossId === 'izabela')) {
      const { left, right } = this.arena;
      this.spot = (this.spot + 1) % BOSS.spots.length;
      this.toX = Phaser.Math.Linear(left, right, BOSS.spots[this.spot]!);
    } else if (move === 'fly' || move === 'escape') {
      emitSound(this.scene, 'bat');
      const { left, right } = this.arena;
      this.toX = this.x < (left + right) / 2 ? this.rightEdge : this.leftEdge;
    }
    if (move === 'glide' || move === 'land' || move === 'fly' || move === 'escape') this.setFlipX(this.toX < this.x);
  }

  private show(): void {
    const { move } = this.brain;
    if (move === 'burstWarning' || move === 'burst') this.animate(this.bossId === 'izabela' ? 'summon' : 'crouch');
    else if (move === 'hurt') this.animate('hurt');
    else if (this.flying) this.animate('bat');
    else if (move === 'throwWarning' || move === 'throw') this.animate('throw');
    else if (move === 'summonWarning' || move === 'summon') this.animate('summon');
    else if (move === 'dashWarning' || move === 'flyWarning') this.animate('crouch');
    else if (move === 'flashWarning' || move === 'flash') this.animate('camera');
    else if (move === 'dash') this.animate('run');
    else this.animate('idle');
  }
}

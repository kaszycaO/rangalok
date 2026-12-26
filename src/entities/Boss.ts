import Phaser from 'phaser';
import { BOSS, TILE } from '../config/gameplay';
import { animationKey } from '../core/assets';
import { boxAt, type Box } from '../core/box';
import { BossBrain, isWarning, type Beat, type BossId, type BossMove } from '../core/bossBrain';
import { npcSprite, OBJECTS } from '../level/objects';
import { clearX, overlapsTerrain } from '../level/terrain';
import type { Area } from '../level/types';
import { emitSound, pigmentBurst } from '../world/effects';
import type { Actor } from './Npc';
import { Enemy, type EnemyContext, type EnemyPlace, type HitKind } from './Enemy';

const BLINK_TIME = 90;
/** How high above the floor terrain stands in her way: a platform higher up she passes under. */
const BLOCK_HEIGHT = 2 * TILE;
/** Izabela is in the air for these: she rises, calls her helpers and floats above them. */
const TRAVEL_AS_BAT: readonly string[] = ['trytytka', 'ruti'];
const ALOFT: readonly BossMove[] = ['summonWarning', 'summon', 'hover', 'land'];
/** Tint of Vladimir while he charges and nothing can hurt him. */
const UNSTOPPABLE_TINT = 0xff8a8a;
/** Knocked down from the air by the breath: a moment to hit her. */
const STUNNED: readonly Beat[] = [['stunned', 2000]];
/** A mini-boss only blinks and moves away after a hit; it blinks on until its next attack, which cannot be stopped. */
const ARENA_HURT: readonly Beat[] = [['hurt', 600], ['escape', 1100]];
/** How a sheet without the animation of a move shows it. */
const SHOWN_AS: Partial<Record<BossMove, string>> = {
  throwWarning: 'throw',
  summonWarning: 'summon',
  dashWarning: 'crouch',
  flyWarning: 'crouch',
  flashWarning: 'camera',
  flash: 'camera',
  dash: 'run',
  fly: 'bat',
  shieldWarning: 'shield',
  batWarning: 'bat',
  dive: 'bat',
  stunned: 'hurt',
  jokeWarning: 'throwWarning',
  joke: 'throw',
};

/** One phase of a fight: who, how many hits, and when it stops. */
export interface PhaseSetup {
  character: BossId;
  hits: number;
  /** The fight stops when this many hits are left, e.g. for a scene. */
  stopAt?: number;
  /** For a mini-boss: its own pattern instead of the character's. */
  pattern?: readonly Beat[];
  /** The sheet in a mask, `boss-<character>-mask`. */
  masked?: boolean;
}

/** What a boss does to the world. */
export interface BossHost {
  onThrow(boss: Boss): void;
  onSummon(boss: Boss): void;
  onFlash(boss: Boss): void;
  onAttack(boss: Boss): void;
  onBurst(): void;
  onScream(boss: Boss): void;
}

/** A place to fight: the boss of a level, or a mini-boss of an arena. They do nothing before the fight begins. */
export class Boss extends Enemy implements Actor {
  readonly object: { id: string; x: number; y: number };
  readonly arena: { left: number; right: number };
  /** The checkpoint between the phases; empty for an arena. */
  readonly checkpointId: string;
  /** A mini-boss in the middle of a level. */
  readonly mini: boolean;
  phase = 0;
  fighting = false;
  hitsLeft: number = BOSS.hits;
  hits: number = BOSS.hits;
  present = true;
  host: BossHost | null = null;
  private stopAt = 0;
  private character: BossId = 'izabela';
  private masked = false;
  private brain!: BossBrain;
  private fromX = 0;
  private fromY = 0;
  private toX = 0;
  private spot = 0;
  private thrown = 0;
  private direction: -1 | 1 = -1;
  private readonly area: Area;

  constructor(scene: Phaser.Scene, place: EnemyPlace, object: { id: string; x: number; y: number }, arena: { left: number; right: number }, checkpointId = '') {
    super(scene, place, 'boss', object.x, object.y, object.id);
    this.object = object;
    this.area = place.area;
    this.arena = arena;
    this.checkpointId = checkpointId;
    this.mini = checkpointId === '';
  }

  get sprite(): this {
    return this;
  }

  get bossId(): BossId {
    return this.character;
  }

  get move(): BossMove {
    return this.brain.move;
  }

  get progress(): number {
    return this.brain.progress;
  }

  get beaten(): boolean {
    return this.hitsLeft <= this.stopAt;
  }

  /** Where her hair reaches while she whips it. */
  get whip(): Box | null {
    if (!this.fighting || this.move !== 'hair') return null;
    const front = this.flipX ? -1 : 1;
    return boxAt(this.x + front * 22, this.y - 6, 36, 14);
  }

  /** A bat of her own, that bites; not Vladimir's flight. */
  get batting(): boolean {
    return this.move === 'bat' || this.move === 'dive';
  }

  private get flying(): boolean {
    return this.bossId === 'vladimir' && (this.move === 'fly' || this.move === 'escape');
  }

  /** Trytytka and Ruti cross the arena as bats. */
  private get travelling(): boolean {
    return TRAVEL_AS_BAT.includes(this.bossId) && (this.move === 'glide' || this.move === 'escape');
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
  startPhase(phase: number, setup: PhaseSetup, patience: number): void {
    this.phase = phase;
    this.character = setup.character;
    this.masked = setup.masked === true;
    this.hits = setup.hits;
    this.hitsLeft = setup.hits;
    this.stopAt = setup.stopAt ?? 0;
    this.fighting = false;
    this.brain = new BossBrain(setup.pattern ?? setup.character, patience, this.mini ? ARENA_HURT : undefined, this.mini);
    this.spot = 0;
    this.dress(this.bossId);
    this.appear(this.object.x);
  }

  /** The boss plays everyone its scenes need. */
  dress(characterId: string): void {
    const own = `boss-${characterId}`;
    const key = this.masked && characterId === this.character && this.scene.textures.exists(`${own}-mask`) ? `${own}-mask` : own;
    this.setTexture(this.scene.textures.exists(key) ? key : npcSprite(characterId), 0);
    const idle = animationKey(this.texture.key, 'idle');
    if (this.scene.anims.exists(idle)) this.play(idle, true);
  }

  /** A mini-boss waits in her arena before the fight, in her own look, doing nothing. */
  standBy(character: BossId, masked: boolean): void {
    this.character = character;
    this.masked = masked;
    this.fighting = false;
    // At rest until the fight gives her a pattern.
    this.brain = new BossBrain(character, 1);
    this.dress(character);
    this.appear(this.object.x);
  }

  /** Her mask has fallen: the other sheet from now on. */
  unmask(): void {
    this.masked = false;
    this.dress(this.character);
  }

  /** Kosma is in her hair: the sheet with the cat, when there is one. */
  tangle(): void {
    const key = `boss-${this.character}-tangled`;
    if (!this.scene.textures.exists(key)) return;
    this.setTexture(key, 0).play(animationKey(key, 'idle'), true);
  }

  appear(x: number): void {
    this.present = true;
    this.scene.tweens.killTweensOf(this);
    this.setPosition(x, this.object.y).setAlpha(1).setVisible(true).setFlipX(true).clearTint().setAngle(0);
  }

  override get hitbox(): Box {
    const { width, height } = OBJECTS.boss;
    if (this.flying) return boxAt(this.x, this.y - 12, 32, 18);
    if (this.batting) return boxAt(this.x, this.y - 6, 22, 14);
    return boxAt(this.x, this.y, width, height);
  }

  override get harmful(): boolean {
    if (!this.fighting || this.beaten || this.brain.shaken) return false;
    return this.move !== 'glide' && this.move !== 'stunned' && !this.flying && !this.aloft;
  }

  /** She must be able to land next to a beaten one. */
  override get solid(): boolean {
    return this.fighting && !this.batting;
  }

  /** True when the hit counted. `fromX` is where it came from: the shield stops what comes from the front. */
  strike(kind: HitKind = 'stomp', fromX = this.x): boolean {
    if (!this.fighting || this.beaten || this.brain.shaken || this.unstoppable) return false;
    if (this.batting) {
      // Stakes cannot reach a bat; the breath brings her down.
      if (kind === 'stomp') return false;
      emitSound(this.scene, 'slam');
      this.brain.interrupt(STUNNED);
      this.begin(this.x);
      return false;
    }
    if (this.move === 'shield' && kind !== 'stomp' && (fromX < this.x) === this.flipX) {
      emitSound(this.scene, 'page');
      return false;
    }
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
    const facesHer: BossMove[] = ['rest', 'throwWarning', 'throw', 'summonWarning', 'summon', 'flashWarning', 'flash', 'dashWarning', 'hover', 'screamWarning', 'shieldWarning', 'hairWarning', 'jokeWarning', 'joke'];
    if (facesHer.includes(move)) this.setFlipX(heroineX < this.x);
    switch (move) {
      case 'throw':
      case 'joke':
        while (this.thrown < BOSS.folders && progress >= this.thrown / BOSS.folders) {
          this.thrown++;
          this.host?.onThrow(this);
        }
        break;
      case 'dash': {
        const to = Phaser.Math.Clamp(this.x + (this.direction * BOSS.dashSpeed * deltaMs) / 1000, this.leftEdge, this.rightEdge);
        // A block on the floor stops the charge like the edge of the arena.
        const blocked = this.inBlock(to);
        if (!blocked) this.setX(to);
        if (blocked || this.x === this.leftEdge || this.x === this.rightEdge) {
          emitSound(this.scene, 'slam');
          this.brain.next();
          this.begin(heroineX);
        }
        break;
      }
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
      case 'bat': {
        // Circles over the arena, high enough to pass over her.
        const { left, right } = this.arena;
        const middle = (left + right) / 2;
        const reach = (right - left) / 2 - BOSS.margin;
        const angle = progress * Math.PI * 2;
        this.setPosition(middle + Math.sin(angle) * reach, y - BOSS.flightArc - Math.cos(angle * 2) * 8);
        this.setFlipX(Math.cos(angle) < 0);
        break;
      }
      case 'dive': {
        const eased = Phaser.Math.Easing.Quadratic.In(progress);
        this.setPosition(Phaser.Math.Linear(this.fromX, this.toX, eased), Phaser.Math.Linear(this.fromY, y, eased));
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
      case 'stunned':
        // Knocked down over a block, she falls beside it.
        this.setPosition(Phaser.Math.Linear(this.fromX, this.toX, Math.min(1, progress * 3)), Math.min(y, this.y + (deltaMs / 1000) * 400));
        break;
      default:
        this.setY(y);
    }
    if (this.unstoppable) this.setTint(UNSTOPPABLE_TINT);
    else if (move === 'shield' && progress > 0.75) this.setTint(this.scene.time.now % (2 * BLINK_TIME) < BLINK_TIME ? 0xffffff : 0xb0c4ff);
    else if (move === 'shield') this.setTint(0xb0c4ff);
    else this.clearTint();
    this.setAlpha((move === 'hurt' || move === 'escape' || (this.mini && this.brain.shaken)) && this.scene.time.now % (2 * BLINK_TIME) < BLINK_TIME ? 0.35 : 1);
    this.show();
  }

  private get leftEdge(): number {
    return this.arena.left + BOSS.margin;
  }

  private get rightEdge(): number {
    return this.arena.right - BOSS.margin;
  }

  /** Whether standing on the floor at x she would be inside a block standing on it; platforms above her head do not count. */
  private inBlock(x: number): boolean {
    return overlapsTerrain(this.area, x, this.object.y, OBJECTS.boss.width, BLOCK_HEIGHT);
  }

  /** The place on the floor nearest to x where no block stands. */
  private onFloor(x: number): number {
    return clearX(this.area, x, this.object.y, OBJECTS.boss.width, BLOCK_HEIGHT, this.leftEdge, this.rightEdge);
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
    if (move === 'throw' || move === 'joke') this.thrown = 0;
    else if (move === 'summon') this.host?.onSummon(this);
    else if (move === 'flash') this.host?.onFlash(this);
    else if (move === 'scream') this.host?.onScream(this);
    else if (move === 'hair') emitSound(this.scene, 'slam');
    else if (move === 'bat') emitSound(this.scene, 'bat');
    else if (move === 'dive') {
      this.toX = this.onFloor(heroineX);
      this.setFlipX(this.toX < this.x);
    } else if (move === 'dash') {
      this.direction = heroineX < this.x ? -1 : 1;
      this.setFlipX(this.direction < 0);
    } else if (move === 'glide' || move === 'land' || (move === 'escape' && this.bossId !== 'vladimir')) {
      const { left, right } = this.arena;
      this.spot = (this.spot + 1) % BOSS.spots.length;
      this.toX = this.onFloor(Phaser.Math.Linear(left, right, BOSS.spots[this.spot]!));
    } else if (move === 'fly' || move === 'escape') {
      emitSound(this.scene, 'bat');
      const { left, right } = this.arena;
      this.toX = this.onFloor(this.x < (left + right) / 2 ? this.rightEdge : this.leftEdge);
    } else if (move === 'stunned') {
      this.toX = this.onFloor(this.x);
    }
    if (move === 'glide' || move === 'land' || move === 'fly' || move === 'escape') this.setFlipX(this.toX < this.x);
  }

  private show(): void {
    const { move } = this.brain;
    const has = (name: string): boolean => this.scene.anims.exists(animationKey(this.texture.key, name));
    if ((move === 'burstWarning' || move === 'burst') && !has(move)) {
      this.animate(this.bossId === 'izabela' ? 'summon' : 'crouch');
      return;
    }
    if (this.flying || this.travelling) {
      this.animate('bat');
      return;
    }
    const name = [move, SHOWN_AS[move]].find((candidate) => candidate !== undefined && has(candidate));
    this.animate(name ?? 'idle');
  }

  /** A sheet without that animation shows its first frame. */
  protected override animate(name: string): void {
    const key = animationKey(this.texture.key, name);
    if (this.scene.anims.exists(key)) this.play(key, true);
    else if (this.anims.currentAnim?.key !== animationKey(this.texture.key, 'idle') && this.scene.anims.exists(animationKey(this.texture.key, 'idle'))) {
      this.play(animationKey(this.texture.key, 'idle'), true);
    }
  }
}

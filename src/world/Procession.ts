import Phaser from 'phaser';
import { TILE } from '../config/gameplay';
import { animationKey } from '../core/assets';
import { boxAt, overlaps } from '../core/box';
import { fallsApart, PROCESSION, ProcessionClock, routeGround, stopsOf, wavesAtHook, type ProcessionEvents } from '../core/procession';
import type { Enemy } from '../entities/Enemy';
import { coloredSprite, npcSprite, OBJECTS } from '../level/objects';
import type { Level, MarcherObject, SimpleObject, WaveObject } from '../level/types';
import type { AreaWorld } from './AreaWorld';
import { emitSound, pigmentBurst } from './effects';

const GREY = 0x8a8a8a;
const SIT = 6;
const BAR = { width: 16, height: 3, above: 36 } as const;
/** Pianisty talks a vampire into standing still for a moment: no help in the fight, only a joke. */
const CHAT = { range: 2 * TILE, time: 900, lines: ['W Stradamiu pałace mają po sto okien…', 'A czy pan zna pałac w Stradamiu?', 'Proszę chwilę poczekać, opowiem o kolumnadzie.'] } as const;
const RESIDENTS = 3;

interface Member {
  object: MarcherObject;
  sprite: Phaser.GameObjects.Sprite;
  /** Its place behind the head of the procession. */
  offset: number;
  biteable: boolean;
  drainedBy: Enemy | null;
  biter: Enemy | null;
  biteLeft: number;
  /** Drained at least once in this visit. */
  wasDrained: boolean;
  bar: Phaser.GameObjects.Graphics;
}

interface Hook {
  object: SimpleObject;
  sprite: Phaser.GameObjects.Sprite;
  wreath: Phaser.GameObjects.Sprite | null;
  /** The waves a wreath here stops for good. */
  waves: WaveObject[];
  /** Over a hook where a wreath would still help, while she has one. */
  mark: Phaser.GameObjects.Text;
}

export interface ProcessionStep extends ProcessionEvents {
  /** Half of those who can be bitten are drained: back to the last stop. */
  fellApart?: boolean;
}

/** Pochód in the world: members walking behind the head, hooks with wreaths, waves of vampires. See ProcessionClock. */
export class Procession {
  readonly clock: ProcessionClock;
  /** It set out from its first stop in this visit, not from a later checkpoint. */
  readonly wholeWay: boolean;
  private readonly scene: Phaser.Scene;
  private readonly members: Member[] = [];
  private readonly hooks: Hook[] = [];
  private readonly ground: (x: number) => number;
  private readonly chatted = new WeakSet<Enemy>();
  private world: AreaWorld;

  /** `wreaths`: her stock as the procession sets out from `fromStopId`. */
  constructor(scene: Phaser.Scene, level: Level, world: AreaWorld, fromStopId: string | null, echoes: ReadonlySet<string>, wreaths: number) {
    this.scene = scene;
    this.world = world;
    const { objects } = level.main;
    const stops = stopsOf(objects, level.procession!);
    const waves = objects.filter((object): object is WaveObject => object.type === 'wave');
    // A checkpoint past the last stop: the procession has arrived already.
    const from = fromStopId !== null && !stops.some(({ id }) => id === fromStopId) ? (stops.at(-1)?.id ?? null) : fromStopId;
    this.clock = new ProcessionClock(stops, waves, from, wreaths);
    const first = stops[0];
    this.wholeWay = from === null || from === first?.id;
    this.ground = routeGround(level.main, first ?? { x: 0, y: 0 });
    const marchers = objects.filter((object): object is MarcherObject => object.type === 'marcher');
    const lead = Math.max(...marchers.map(({ x }) => x), first?.x ?? 0);
    marchers.forEach((object, index) => {
      const offset = object.x - lead;
      const x = this.clock.head + offset;
      const plain = object.characterId !== undefined && scene.textures.exists(npcSprite(object.characterId)) ? npcSprite(object.characterId) : `npc-resident-${(index % RESIDENTS) + 1}`;
      const key = object.colored === true && scene.textures.exists(coloredSprite(plain)) ? coloredSprite(plain) : plain;
      const sprite = scene.add.sprite(x, this.ground(x), key).setOrigin(0.5, 1).setDepth(0.5);
      if (object.characterId !== undefined && echoes.has(object.characterId)) sprite.setAlpha(0.85).setTint(0xffecb0);
      const idle = animationKey(key, 'idle');
      if (scene.anims.exists(idle)) sprite.play(idle);
      const bar = scene.add.graphics().setDepth(3);
      this.members.push({ object, sprite, offset, biteable: object.untargetable !== true, drainedBy: null, biter: null, biteLeft: 0, wasDrained: false, bar });
    });
    for (const object of objects) {
      if (object.type !== 'hook') continue;
      const sprite = scene.add.sprite(object.x, object.y, 'hook').setOrigin(0.5, 1).setDepth(-0.4);
      const mark = scene.add
        .text(object.x, object.y - 22, '!', { fontFamily: 'system-ui, sans-serif', fontSize: '12px', fontStyle: 'bold', color: '#ffd84a', stroke: '#3a0f35', strokeThickness: 3 })
        .setOrigin(0.5, 1).setDepth(3).setResolution(4).setVisible(false);
      scene.tweens.add({ targets: mark, y: mark.y - 3, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.hooks.push({ object: object as SimpleObject, sprite, wreath: null, waves: wavesAtHook(object, waves), mark });
    }
  }

  /** The main map was built anew, e.g. on coming back from a hidden room. */
  rebind(world: AreaWorld): void {
    this.world = world;
    this.setVisible(true);
  }

  /** Hidden while she is in a hidden room; it waits for her there. */
  setVisible(visible: boolean): void {
    for (const { sprite, bar } of this.members) {
      sprite.setVisible(visible);
      bar.setVisible(visible);
    }
    for (const { sprite, wreath, mark } of this.hooks) {
      sprite.setVisible(visible);
      wreath?.setVisible(visible);
      if (!visible) mark.setVisible(false);
    }
  }

  /** The choice is known once its scene has played in this visit. */
  begin(ahead: boolean): void {
    this.clock.begin(ahead);
  }

  step(deltaMs: number): ProcessionStep {
    const events: ProcessionStep = this.clock.step(deltaMs);
    for (const wave of events.spawns) this.world.spawnEnemy(wave.enemy, wave.x, wave.y);
    const marching = this.clock.phase === 'march';
    for (const member of this.members) this.walk(member, deltaMs, marching);
    for (const hook of this.hooks) hook.mark.setVisible(this.useful(hook));
    const drained = this.members.filter(({ biteable, drainedBy }) => biteable && drainedBy !== null).length;
    if (fallsApart(drained, this.members.filter(({ biteable }) => biteable).length)) events.fellApart = true;
    return events;
  }

  /** In a procession vampires go for whoever is nearest: her or a member they can bite. */
  aim = (enemy: Enemy, heroine: { x: number; y: number }): { x: number; y: number } => {
    let best = heroine;
    let distance = Math.abs(heroine.x - enemy.x);
    for (const { sprite, biteable, drainedBy } of this.members) {
      if (!biteable || drainedBy !== null || Math.abs(sprite.x - enemy.x) >= distance) continue;
      best = { x: sprite.x, y: sprite.y };
      distance = Math.abs(sprite.x - enemy.x);
    }
    return best;
  };

  /** How far she may go: one screen behind the last member, and one ahead of the head while it marches. */
  limits(viewWidth: number): { left: number; right: number | null } {
    const xs = this.members.map(({ sprite }) => sprite.x);
    const rear = xs.length > 0 ? Math.min(...xs) : this.clock.head;
    return { left: rear - viewWidth, right: this.clock.phase === 'march' ? this.clock.head + viewWidth : null };
  }

  /** A hook in reach where a wreath would still stop a wave, while she has one. */
  hookAt(x: number, y: number): Hook | undefined {
    return this.hooks.find((hook) => this.useful(hook) && Math.abs(hook.object.x - x) < PROCESSION.hookRange && Math.abs(hook.object.y - 8 - y) < TILE * 2.5);
  }

  /** The wreath stays for good, and so do the waves it stopped. */
  hang(hook: Hook): void {
    this.clock.block(hook.waves);
    hook.mark.setVisible(false);
    hook.wreath = this.scene.add.sprite(hook.object.x, hook.object.y - 2, 'wreath').setOrigin(0.5, 1).setDepth(-0.3);
    emitSound(this.scene, 'garlic');
  }

  /** Near the head during Zapas czasu: she can tell them to go. */
  canCall(x: number): boolean {
    return this.clock.phase === 'prep' && Math.abs(this.clock.head - x) < PROCESSION.callRange;
  }

  call(): void {
    this.clock.call();
  }

  /** Those a vampire can bite who are not drained: they have arrived with her. */
  get arrived(): number {
    return this.members.filter(({ biteable, drainedBy }) => biteable && drainedBy === null).length;
  }

  /** It went the whole way and arrived, and no member was ever drained on it. */
  get nobodyLeftBehind(): boolean {
    return this.wholeWay && this.clock.phase === 'done' && this.members.every(({ drainedBy, wasDrained }) => drainedBy === null && !wasDrained);
  }

  /** What the HUD shows: Zapas czasu in seconds, and the wreaths she carries. */
  get state(): { time: number | null; wreaths: number } | null {
    const { phase, timeLeft, wreaths } = this.clock;
    if (phase === 'waiting' || phase === 'done') return null;
    return { time: phase === 'prep' ? Math.ceil(timeLeft / 1000) : null, wreaths };
  }

  destroy(): void {
    for (const { sprite, bar } of this.members) {
      sprite.destroy();
      bar.destroy();
    }
    for (const { sprite, wreath, mark } of this.hooks) {
      sprite.destroy();
      wreath?.destroy();
      mark.destroy();
    }
  }

  /** Free, with a wave by it that could still come out, and she has a wreath; only while the procession is under way. */
  private useful(hook: Hook): boolean {
    const { phase, wreaths } = this.clock;
    if (wreaths === 0 || hook.wreath !== null || phase === 'waiting' || phase === 'done' || !hook.sprite.visible) return false;
    return hook.waves.some((wave) => this.clock.open(wave));
  }

  private walk(member: Member, deltaMs: number, marching: boolean): void {
    const { sprite } = member;
    if (member.drainedBy) {
      // Free again once the vampire is gone, however it went.
      if (!member.drainedBy.active) this.standUp(member);
      return;
    }
    const slot = this.clock.head + member.offset;
    const behind = slot - sprite.x;
    const speed = PROCESSION.speed * (behind > TILE ? PROCESSION.catchUp : 1);
    const moving = behind > 0.5 && (marching || behind > TILE);
    if (moving && !member.biter) sprite.setX(Math.min(slot, sprite.x + (speed * deltaMs) / 1000));
    sprite.setY(this.ground(sprite.x));
    const animation = animationKey(sprite.texture.key, moving ? 'walk' : 'idle');
    if (this.scene.anims.exists(animation)) sprite.play(animation, true);
    if (member.object.characterId === 'pianisty') this.chat(member);
    if (member.biteable) this.bite(member, deltaMs);
  }

  /** A vampire on a member bites for a while, standing still; a hit on it, or her breath, ends the bite. */
  private bite(member: Member, deltaMs: number): void {
    const { width, height } = OBJECTS.marcher;
    const box = boxAt(member.sprite.x, member.sprite.y, width, height);
    const biter = this.world.enemies.find((enemy) => enemy.active && enemy.harmful && enemy.enemyType !== 'boss' && enemy.enemyType !== 'arena' && overlaps(enemy.hitbox, box));
    member.bar.clear();
    if (!biter) {
      member.biter = null;
      return;
    }
    if (member.biter !== biter) {
      member.biter = biter;
      member.biteLeft = PROCESSION.biteTime;
    }
    biter.stunLeft = Math.max(biter.stunLeft, 120);
    // A stunned vampire is not stepped, but one with a body would slide on.
    (biter.body as Phaser.Physics.Arcade.Body | null)?.setVelocityX(0);
    member.biteLeft -= deltaMs;
    const { x, y } = member.sprite;
    member.bar.fillStyle(0x1b0b1e, 0.8).fillRect(x - BAR.width / 2 - 1, y - BAR.above - 1, BAR.width + 2, BAR.height + 2);
    member.bar.fillStyle(0xe0122f, 1).fillRect(x - BAR.width / 2, y - BAR.above, BAR.width * (1 - Math.max(0, member.biteLeft) / PROCESSION.biteTime), BAR.height);
    if (member.biteLeft > 0) return;
    member.bar.clear();
    member.biter = null;
    member.drainedBy = biter;
    member.wasDrained = true;
    emitSound(this.scene, 'bite');
    member.sprite.setTint(GREY).setY(member.sprite.y + SIT);
    member.sprite.anims.stop();
  }

  private standUp(member: Member): void {
    member.drainedBy = null;
    member.sprite.clearTint();
    if (member.object.characterId !== undefined && member.sprite.alpha < 1) member.sprite.setTint(0xffecb0);
    pigmentBurst(this.scene, member.sprite.x, member.sprite.y - 16);
  }

  private chat(member: Member): void {
    const near = this.world.enemies.find((enemy) => enemy.active && !this.chatted.has(enemy) && enemy.enemyType !== 'boss' && Math.abs(enemy.x - member.sprite.x) < CHAT.range);
    if (!near) return;
    this.chatted.add(near);
    near.stunLeft = Math.max(near.stunLeft, CHAT.time);
    const { x, y } = member.sprite;
    const text = this.scene.add.text(x, y - 34, CHAT.lines[Math.floor(Math.random() * CHAT.lines.length)]!, { fontFamily: 'system-ui, sans-serif', fontSize: '8px', color: '#fff', stroke: '#3a0f35', strokeThickness: 2 }).setOrigin(0.5, 1).setDepth(3).setResolution(4);
    this.scene.tweens.add({ targets: text, y: text.y - 10, alpha: { from: 1, to: 0 }, delay: 1200, duration: 500, onComplete: () => text.destroy() });
  }
}

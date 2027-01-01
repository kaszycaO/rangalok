import Phaser from 'phaser';
import { BITE, BOSS, BREATH, CAMERA, CAT, HEROINE, MAX_FRAME_TIME, MAX_PHYSICS_STEP, STOMP, STORY, TILE } from '../config/gameplay';
import type { SoundKey } from '../config/sounds';
import { FULL_COLOR, RED_STEP, YELLOW_STEP } from '../core/colorMask';
import { animationKey, backgroundKey, type AssetManifest } from '../core/assets';
import { isStomp, overlaps, type Box } from '../core/box';
import { BreathController } from '../core/breath';
import { seesBreath } from '../core/scare';
import { FollowAxis } from '../core/follow';
import { InputState } from '../core/input';
import type { Session, DeathResult } from '../core/session';
import { Boss, type PhaseSetup } from '../entities/Boss';
import { Npc, type Actor } from '../entities/Npc';
import { patternOf } from '../core/bossBrain';
import type { ArenaObject } from '../level/types';
import type { Enemy, HitKind } from '../entities/Enemy';
import { Heroine } from '../entities/Heroine';
import { areaSize, isSolid } from '../level/terrain';
import type { Area, Level, LevelObject, Point, PortalObject } from '../level/types';
import { castOf, chapterOfScene, chapterScenes, coloredCharacters, friendsOf, greyCharacters, lookOf, nameOf, seenBefore, unmaskedLook, worldInColor } from '../story/relations';
import { bossOf, HEROINE_ID, type BossPhase, type ColorId, type BossStory, type StageStep, type Story } from '../story/types';
import type { SpeechBubble } from '../ui/bubble';
import type { SmallBubbles } from '../ui/lines';
import type { Hud } from '../ui/hud';
import type { TouchControls } from '../ui/touchControls';
import { AreaWorld, HUNTER_EVENT } from '../world/AreaWorld';
import { Procession } from '../world/Procession';
import { PROCESSION } from '../core/procession';
import { BossFight } from '../world/BossFight';
import { DANCE_BEAT, Holi } from '../world/holi';
import { CatWalk } from '../world/CatWalk';
import { Night } from '../world/night';
import type { Hunter } from '../entities/Hunter';
import { Cameras } from '../world/cameras';
import { WorldColorFilter } from '../world/colorFilter';
import { Background } from '../world/Background';
import { coloredSprite, npcSprite } from '../level/objects';
import { ownBlockSpecs, ownTextureSpecs } from '../level/own';
import type { Drawing } from '../paint/drawing';
import { crumbs, pigmentBurst, redRain, SOUND_EVENT, snapFangs } from '../world/effects';
import { LINE_EVENT, sayAbove, type Speaker } from '../world/lines';

const FADE_TIME = 250;
const FINISH_TIME = 900;
const LEAP_TIME = 260;
const HAND_TIME = 500;
const BITE_TIME = 420;
const LEAVE_TIME = 900;
const LEAVE_DISTANCE = 120;
const VANISH_TIME = 600;
/** She stands and watches. */
const STANDING: readonly StageStep['stage'][] = ['draw', 'bloom', 'flash', 'retreat', 'leave', 'vanish', 'ambush', 'appear', 'flee', 'burst', 'regain', 'holi', 'dance', 'glimpse', 'collapse', 'come', 'laugh', 'recolor', 'shield', 'face', 'crumble', 'scream', 'kneel', 'unmask', 'release', 'diwali', 'lamp', 'redEyes', 'recall'];
/** The colours of a streak, of a rain of colour: dark and light. */
const PAINT: Record<ColorId, readonly [number, number]> = { red: [0xe0122f, 0xff5a6e], yellow: [0xf2a516, 0xffd23f], blue: [0x2f7fd8, 0x7cc4ff] };
/** Where the colours come back on the mask of the heroine. */
const COLOR_STEPS: Record<ColorId, number> = { red: RED_STEP, yellow: YELLOW_STEP, blue: FULL_COLOR };
/** Nothing is pressed. */
const NO_INPUT = new InputState();
/** How often a boss says something when attacking. */
const BOSS_TALK = 0.5;
const HOLI_TIME = 2200;
const DANCE_BEATS = 8;
/** Lomdi at a shut arena, and how long before she says it again. */
const ARENA_WAIT = 'Najpierw pochód. Poczekam, aż dojdą.';
const MARCH_WAIT = 'Muszę poczekać na pochód.';
/** Before she says either of them again. */
const WAIT_SAY = 4000;
const HUNTER_THANKS = ['Dzięki, Lomdi!', 'Znowu widzę kolory!', 'Ratunku… a, już po wszystkim.', 'Czosnek, nie zawodzi!'];
/** Lomdi about the cats. */
const KOSMA_FURY = 'Kosma!';
const CATNIP_FOUND = 'No pięknie. Kocimiętka.';
const TANGLE_TIME = 520;
/** He leaps from this far. */
const TANGLE_RUN = 56;
const RETREAT_DISTANCE = 22;
const COLLAPSE_TIME = 500;
const COME_TIME = 1800;
/** How far from the heroine lying on the ground. */
const COME_DISTANCE = 20;
const LAUGHS = 6;
const FEAT = 2;
const DRAW_TIME = 450;
const AMBUSH_TIME = 1000;
const DRAIN_TIME = 1200;
const WHITE_TIME = 1600;
/** She stays in the white light a while before the new world. */
const WHITE_HOLD = 1000;
/** Half of the white flash in which the world turns colourful. */
const RECOLOR_TIME = 450;

/** What the scene reports; the app decides about saving and screens. */
export interface GameEvents {
  onCheckpoint(): void;
  /** Scenes to play one after another while the game stands still; `insist` plays them whatever the Relation. */
  onScenes(ids: string[], insist?: boolean): void;
  /** Several conversations to choose from; see NpcObject.topics. */
  onTopics(characterId: string, ids: string[]): void;
  onBook(id: string): void;
  /** The heroine has come to look at the street artist's paintings. */
  onArtist(): void;
  /** The heroine has come to Hulia. */
  onCook(): void;
  /** The heroine has come to Safed, who wants a painting. */
  onGallerist(): void;
  /** Two vampires in one jump or in one breath. */
  onFeat(feat: 'combo' | 'breath' | 'nobodyLeft'): void;
  /** A hunter has been saved from the vampire that drained him. */
  onRescue(): void;
  onHurt(deadly: boolean): void;
  onDeath(): void;
  onGameOver(): void;
  onFinish(): void;
  /** The heroine has regained colours. */
  onColor(step: number): void;
  /** The first of these with a track plays. */
  onMusic(...keys: (string | undefined)[]): void;
}

export interface Sounds {
  play(key: SoundKey): void;
}

export interface GameStart {
  level: Level;
  session: Session;
  /** Begins in a white light, as the prologue ended. */
  fromWhite?: boolean;
}

export class GameScene extends Phaser.Scene {
  session!: Session;
  private readonly controls: InputState;
  private readonly touch: TouchControls;
  private level!: Level;
  private currentWorld: AreaWorld | null = null;
  private heroine!: Heroine;
  private hud!: Hud;
  private app!: GameEvents;
  private audio!: Sounds;
  private bubble!: SpeechBubble;
  private lines!: SmallBubbles;
  private story!: Story;
  private drawings!: { readonly all: readonly Drawing[] };
  /** Where the bubble points; null is the heroine. */
  private bubbleAt: Point | null = null;
  private taunter: Enemy | null = null;
  private tauntLeft = 0;
  /** Until the street artist calls out again. */
  private callLeft = 0;
  /** Vampires of an ambush: only in a scene, they cannot hurt. */
  private ambushers: Phaser.GameObjects.Sprite[] = [];
  /** Tutorials of things done, waiting for the heroine to land. */
  private pendingTutorials: string[] = [];
  /** Tutorials played on this run: one refused for a low Relation waits for the next run. */
  private askedTutorials = new Set<string>();
  /** A breath between arriving and the first scene. */
  private settleLeft = 0;
  private breath!: BreathController;
  private fight: BossFight | null = null;
  /** A mini-boss fight going on in an arena. */
  private arenaFight: { object: ArenaObject; boss: Boss; fight: BossFight; ended: boolean; closing: boolean } | null = null;
  private stunLeft = 0;
  /** Vampires defeated in this jump and in this breath. */
  private stompedNow = 0;
  private blownNow = 0;
  /** Someone who came in a scene. */
  private visitor: Phaser.GameObjects.Sprite | null = null;
  private holi: Holi | null = null;
  private night: Night | null = null;
  /** Kosma and Roma, in a level with cats. */
  private cats: CatWalk | null = null;
  /** Pochód of this level; it outlives a visit to a hidden room, not a return to a stop. */
  private procession: Procession | null = null;
  /** Her wreaths as the procession reached a stop: what she has again when it begins there anew. */
  private wreathsAt: { stopId: string; wreaths: number } | null = null;
  /** Until the finish may say again that the procession is not there yet. */
  private waitToastLeft = 0;
  /** Diwali has been lit in this area. */
  private diwali = false;
  private cloud!: Phaser.GameObjects.Sprite;
  private background: Background | null = null;
  private view!: Cameras;
  private colorFilter: WorldColorFilter | null = null;
  private inTransition = false;
  /** Something of a scene is being played. */
  private staging = false;
  private fromWhite = false;
  /** A recolor has been played, before its scene counts as seen. */
  private recolored = false;
  private readonly followX = new FollowAxis(CAMERA.lerp);
  private readonly followY = new FollowAxis(CAMERA.lerp);

  constructor(controls: InputState, touch: TouchControls) {
    super('game');
    this.controls = controls;
    this.touch = touch;
  }

  /** Safed has her painting and goes on. */
  galleristLeaves(): void {
    this.currentWorld?.gallerist?.leave();
  }

  connect(hud: Hud, app: GameEvents, audio: Sounds, bubble: SpeechBubble, lines: SmallBubbles, story: Story, drawings: { readonly all: readonly Drawing[] }): void {
    this.drawings = drawings;
    this.bubble = bubble;
    this.lines = lines;
    this.story = story;
    this.hud = hud;
    this.app = app;
    this.audio = audio;
  }

  /** During a death, portal or finish the game cannot be paused. */
  get busy(): boolean {
    return this.inTransition;
  }

  init({ level, session, fromWhite = false }: GameStart): void {
    this.fromWhite = fromWhite;
    this.recolored = false;
    this.staging = false;
    this.level = level;
    this.session = session;
    this.breath = new BreathController(BREATH.duration + session.perks.breathBonus);
    this.inTransition = false;
    // Phaser has already destroyed the objects of a previous run.
    this.currentWorld = null;
    this.background = null;
    this.pendingTutorials = [];
    this.askedTutorials = new Set();
    this.taunter = null;
    this.tauntLeft = 0;
    this.callLeft = 0;
    this.ambushers = [];
    this.fight = null;
    this.arenaFight = null;
    this.holi = null;
    this.night = null;
    this.cats = null;
    this.procession = null;
    this.wreathsAt = null;
    this.waitToastLeft = 0;
    this.diwali = false;
    this.visitor = null;
    this.stompedNow = 0;
    this.blownNow = 0;
  }

  create(): void {
    const { x, y } = this.returnPoint;
    this.heroine = new Heroine(this, x, y, this.level.prologue, this.level.player, this.level.sari);
    this.heroine.runFactor = this.session.perks.runFactor;
    this.heroine.canDash = this.session.data.dash && !this.level.prologue;
    // Dadi explains the dash the first time she has it.
    if (this.heroine.canDash) this.pendingTutorials.push('dash');
    // Not in the prologue, nor while someone else is played.
    this.heroine.canDoubleJump = this.session.data.joy && !this.level.prologue && this.level.player === undefined;
    if (this.heroine.canDoubleJump) this.pendingTutorials.push('doubleJump');
    this.heroine.setDepth(1);
    this.heroine.setCollideWorldBounds(true);
    if (this.inColor) this.heroine.recolor();
    this.cloud = this.add.sprite(0, 0, 'breath').setDepth(2).setAlpha(0.85).setVisible(false);
    this.cloud.play(animationKey('breath', 'loop'));
    this.view = new Cameras(this);
    this.colorFilter = WorldColorFilter.add(this.view.back);
    this.enter(this.level.main, this.returnPoint);
    if (this.fromWhite) {
      this.settleLeft = STORY.whiteTime;
      this.view.front.fadeIn(STORY.whiteTime, 255, 255, 255);
    }

    this.events.on(SOUND_EVENT, this.playSound, this);
    this.events.on(LINE_EVENT, this.sayLine, this);
    this.events.on(HUNTER_EVENT, this.onHunter, this);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.bubble.clear();
      this.lines.clear();
      this.hud.showBoss(null);
      this.events.off(SOUND_EVENT, this.playSound, this);
      this.events.off(LINE_EVENT, this.sayLine, this);
      this.events.off(HUNTER_EVENT, this.onHunter, this);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this);
    });
  }

  override update(time: number, rawDelta: number): void {
    if (this.inTransition || this.staging) {
      this.controls.discardPresses();
      return;
    }
    const delta = Math.min(rawDelta, MAX_FRAME_TIME);
    if (this.session.update(delta)) this.playSound('garlic');
    this.stunLeft = Math.max(0, this.stunLeft - delta);
    if (this.stunLeft > 0) this.controls.discardPresses();
    this.updateBreath(delta);

    const previousBottom = this.heroine.body.bottom;
    this.heroine.step(this.stunLeft > 0 ? NO_INPUT : this.controls, delta, {
      breathing: this.breath.active,
      stakes: this.enemyBelow(),
      invulnerable: this.session.invulnerable,
    });
    if (this.heroine.dashing) this.breakBlocks(delta);
    const { worldView } = this.cameras.main;
    const marching = this.marching;
    this.world.step(
      {
        deltaMs: delta,
        heroineX: this.heroine.x,
        heroineY: this.heroine.feet.y,
        view: { left: worldView.left, right: worldView.right, top: worldView.top, bottom: worldView.bottom },
      },
      marching ? (enemy) => marching.aim(enemy, this.heroine.feet) : undefined,
    );
    this.cats?.step(delta, this.heroine.feet, this.heroine.body.blocked.down);
    this.updateProcession(delta);
    this.fight?.step(delta * this.session.perks.enemyPace, this.heroine.feet);
    this.arenaFight?.fight.step(delta * this.session.perks.enemyPace, this.heroine.feet);
    this.stepPhysics(time, delta);
    this.keepNearProcession();
    this.world.removeFallen();
    this.followHeroine(delta);
    if (this.night) {
      const { x, y } = this.heroine;
      this.night.draw(this.view, { x, y: y - HEROINE.body.height / 2 }, this.world.litCandles, this.world.enemies, time);
    }

    for (const { type, brushes } of this.world.collectItems(this.heroine.box)) {
      this.playSound(type);
      if (brushes > 1) this.hud.toast(`+${brushes} Pędzle`, 900);
    }
    this.breatheOnEnemies();
    this.resolveContacts(previousBottom);
    if (!this.inTransition) this.reachMarkers();
    if (!this.inTransition) this.updateInteraction();
    this.settleLeft = Math.max(0, this.settleLeft - delta);
    if (!this.inTransition && !this.sys.isPaused()) this.updateStory(this.settleLeft === 0);
    if (!this.inTransition && !this.sys.isPaused() && this.settleLeft === 0) this.updateFight();
    if (!this.inTransition && !this.sys.isPaused() && this.settleLeft === 0 && !this.staging) this.updateArena();
    this.updateBubble(delta);

    this.hud.update(this.session);
    this.touch.setBreath(this.garlicToBreathe && !this.breath.active, this.breath.cooldownFraction);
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
      stunned: this.stunLeft > 0,
      procession: this.procession && {
        phase: this.procession.clock.phase,
        head: this.procession.clock.head,
        wreaths: this.procession.clock.wreaths,
        timeLeft: this.procession.clock.timeLeft,
        arrived: this.procession.arrived,
      },
      cats: this.cats?.state ?? null,
      checkpointId: this.session.data.checkpointId,
      boss: this.world.boss && { id: this.world.boss.bossId, hitsLeft: this.world.boss.hitsLeft, fighting: this.world.boss.fighting, move: this.world.boss.move },
      enemies: this.world.enemies.map(({ enemyType, harmful, x: enemyX, y: enemyY }) => ({
        type: enemyType,
        harmful,
        x: enemyX,
        y: enemyY,
      })),
    };
  }

  private playSound(key: SoundKey): void {
    this.audio.play(key);
  }

  private get manifest(): AssetManifest {
    return this.cache.json.get('asset-manifest') as AssetManifest;
  }

  private get world(): AreaWorld {
    return this.currentWorld!;
  }

  /** The last checkpoint, or the start when there is none (or it has been removed from the level). */
  private get returnPoint(): Point {
    return this.checkpoint ?? this.level.main.objects.find(({ type }) => type === 'start')!;
  }

  private get checkpoint(): LevelObject | undefined {
    const { checkpointId } = this.session.data;
    // In a procession the stops are the checkpoints.
    return this.level.main.objects.find(({ type, id }) => (type === 'checkpoint' || type === 'stop') && id === checkpointId);
  }

  private enter(area: Area, { x, y }: Point): void {
    if (area !== this.level.main) this.session.visit(area.id);
    this.cats?.destroy();
    this.cats = null;
    this.currentWorld?.destroy();
    this.settleLeft = STORY.settleTime;
    this.bubble.clear();
    this.taunter = null;
    this.confine(null);
    this.heroine.respawn(x, y);
    const echoes = new Set(Object.entries(this.story.characters).filter(([, { echo }]) => echo === true).map(([id]) => id));
    this.currentWorld = new AreaWorld(this, area, this.session, this.heroine, this.view, {
      theme: this.level.theme,
      textures: this.level.textures ?? [],
      // The level's own ones beside the game's: see own.ts.
      specs: { ...this.manifest.textures, ...ownTextureSpecs(this.level) },
      blocks: { ...this.manifest.blocks, ...ownBlockSpecs(this.level) },
      colored: coloredCharacters(this.story, (id) => this.session.hasSeen(id)),
      grey: this.level.inColor ? new Set() : greyCharacters(this.story, (id) => this.session.hasSeen(id)),
      inColor: this.inColor,
      cats: this.level.cats === true,
      levelId: this.session.data.levelId,
      drawings: this.drawings.all,
      echoes,
      looks: (id) => lookOf(this.story, id, (scene) => this.session.hasSeen(scene)),
    });
    if (this.level.cats) {
      this.cats = new CatWalk(this, this.world, { x, y }, { onFury: () => this.shout(KOSMA_FURY), onCatnip: () => this.shout(CATNIP_FOUND) });
    }
    if (this.level.procession) {
      if (area !== this.level.main) this.procession?.setVisible(false);
      else if (this.procession) this.procession.rebind(this.world);
      else {
        const from = this.session.data.checkpointId;
        const wreaths = this.wreathsAt !== null && this.wreathsAt.stopId === from ? this.wreathsAt.wreaths : this.level.procession.wreaths;
        this.procession = new Procession(this, this.level, this.world, from, echoes, wreaths);
      }
    }
    const plain = backgroundKey(this.manifest, this.level.theme, area !== this.level.main);
    const key = this.inColor && this.manifest.backgrounds[coloredSprite(plain)] ? coloredSprite(plain) : plain;
    this.background?.destroy();
    this.background = new Background(this, this.view, key, this.manifest.backgrounds[key]!);
    this.stunLeft = 0;
    this.heroine.clearTint();
    this.prepareFight();
    this.fitCamera();
    this.night?.destroy();
    this.night = this.level.night ? new Night(this, this.view.width, this.view.height) : null;
    this.followX.snap(x);
    this.followY.snap(y);
    this.followHeroine(0);
    if (area === this.level.main) this.world.showCheckpoint(this.checkpoint?.id ?? null);
  }

  /** The world has regained every colour for good, or this level always has them. */
  private get inColor(): boolean {
    return this.level.inColor === true || this.recolored || worldInColor(this.story, this.session.data.choices, (id) => this.session.hasSeen(id));
  }

  /** Every frame moves the world by its own length: a fixed rate would stutter on 75 Hz or 144 Hz screens. */
  private stepPhysics(time: number, delta: number): void {
    const steps = Math.ceil(delta / MAX_PHYSICS_STEP);
    const step = delta / steps;
    for (let index = 0; index < steps; index++) {
      if (index === 0) this.physics.world.update(time, step);
      else this.physics.world.step(step / 1000);
    }
  }

  private followHeroine(delta: number): void {
    const camera = this.view;
    const { x: heroineX, y } = this.heroine.feet;
    const { boss } = this.world;
    // Both must be seen.
    const x = boss?.fighting ? Phaser.Math.Linear(heroineX, boss.x, BOSS.look) : heroineX;
    const lookY = boss?.fighting ? Math.min(y, Phaser.Math.Linear(y, boss.y, BOSS.look)) : y;
    camera.setScroll(
      this.followX.update(x, boss?.fighting ? 0 : this.heroine.facing * CAMERA.lookAhead, delta) - Math.floor(camera.width / 2),
      this.followY.update(lookY, 0, delta) - Math.floor(camera.height / 2),
    );
    this.drawBackground();
  }

  private stopPlay(): void {
    this.inTransition = true;
    this.breath.reset();
    this.cloud.setVisible(false);
    this.touch.setInteractVisible(false);
  }

  private transition(action: () => void): void {
    this.stopPlay();
    const camera = this.view.front;
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      action();
      this.inTransition = false;
      camera.fadeIn(FADE_TIME);
      this.events.emit('playable');
    });
    camera.fadeOut(FADE_TIME);
  }

  /** Plays a step of a scene; when skipped, only what is left after it. */
  async perform(step: StageStep, skipped: boolean): Promise<void> {
    this.staging = true;
    this.touch.setInteractVisible(false);
    try {
      await this.playStage(step, skipped);
      // A look put on stays to the end of the scene; the next scene asks for its own.
      const actor = step.look === undefined || step.actor === undefined ? undefined : this.world.actor(step.actor);
      if (actor instanceof Npc) actor.wear(step.look);
    } finally {
      this.staging = false;
    }
  }

  private async playStage({ stage, actor, portal, grand = false, color }: StageStep, skipped: boolean): Promise<void> {
    // The one played, when not Lomdi, acts as herself.
    const npc: Actor | undefined = actor === undefined ? undefined : actor === this.level.player ? { sprite: this.heroine, present: true } : this.world.actor(actor);
    // Once she has fallen she stays down.
    if (STANDING.includes(stage) && this.heroine.angle === 0) this.heroine.showIdle();
    const { front } = this.view;
    const wait = (time: number): Promise<void> => new Promise((resolve) => this.time.delayedCall(skipped ? 1 : time, resolve));
    const move = (config: object, duration: number): Promise<void> =>
      new Promise((resolve) => {
        if (!npc) resolve();
        else this.tweens.add({ targets: npc.sprite, ...config, duration: skipped ? 1 : duration, onComplete: () => resolve() });
      });
    /** Plays the actor's own frame for the step, when its sheet has one. */
    const pose = (name: string): boolean => {
      const sprite = npc?.sprite;
      if (!(sprite instanceof Phaser.GameObjects.Sprite)) return false;
      const key = animationKey(sprite.texture.key, name);
      if (!this.anims.exists(key)) return false;
      sprite.play(key, true);
      return true;
    };
    switch (stage) {
      case 'vanish':
        await move({ alpha: 0 }, VANISH_TIME);
        if (npc) npc.present = false;
        npc?.sprite.setVisible(false);
        return;
      case 'leave': {
        const away = npc && npc.sprite.x < this.heroine.x ? -1 : 1;
        npc?.sprite.setFlipX(away < 0);
        await move({ x: `+=${away * LEAVE_DISTANCE}`, alpha: { value: 0, ease: 'Quad.easeIn' } }, LEAVE_TIME);
        if (npc) npc.present = false;
        npc?.sprite.setVisible(false);
        return;
      }
      case 'approach': {
        const { x } = this.heroine.feet;
        const side = npc && npc.sprite.x < x ? -1 : 1;
        npc?.sprite.setFlipX(side > 0).setDepth(2);
        await move({ x: x + side * BITE.distance, ease: 'Quad.easeIn' }, LEAP_TIME);
        return;
      }
      case 'enter': {
        const areas = [this.level.main, ...this.level.hiddenRooms];
        const area = areas.find(({ objects }) => objects.some(({ id }) => id === portal));
        const target = area?.objects.find(({ id }) => id === portal);
        if (!area || !target) return;
        if (!skipped) {
          front.fadeOut(FADE_TIME);
          await wait(FADE_TIME);
        }
        this.enter(area, target);
        // She must not hang in the air while the scene goes on.
        this.heroine.showIdle();
        front.fadeIn(skipped ? 1 : FADE_TIME);
        await wait(FADE_TIME);
        return;
      }
      case 'eat':
        if (!skipped) await this.eat(npc?.sprite.x ?? this.heroine.x);
        return;
      case 'retreat': {
        const back = npc && npc.sprite.x < this.heroine.x ? -1 : 1;
        npc?.sprite.setFlipX(back > 0);
        await move({ x: `+=${back * RETREAT_DISTANCE}` }, 350);
        return;
      }
      case 'draw': {
        const rangoli = this.world.rangoliNear(npc?.sprite.x ?? this.heroine.x);
        if (!rangoli) return;
        // First a dot, then the petals.
        const frames = Number(rangoli.frame.name) === 0 ? [1] : [2, 3];
        for (const frame of frames) {
          if (!skipped) this.playSound('brush');
          rangoli.setFrame(frame);
          await wait(DRAW_TIME);
        }
        return;
      }
      case 'bloom': {
        const rangoli = this.world.rangoliNear(npc?.sprite.x ?? this.heroine.x);
        if (!skipped) this.playSound('bloom');
        for (const frame of [4, 5, 6]) {
          rangoli?.setFrame(frame);
          if (rangoli && !skipped) pigmentBurst(this, rangoli.x, rangoli.y - 6);
          await wait(DRAW_TIME);
        }
        if (npc) {
          npc.regainColor?.();
          if (!skipped) pigmentBurst(this, npc.sprite.x, npc.sprite.y - 14);
          this.world.addStain(npc.sprite.x, npc.sprite.y - 14);
        }
        await wait(DRAW_TIME);
        return;
      }
      case 'flash':
        if (!skipped) {
          this.playSound('shutter');
          this.view.flash(350, 255, 255, 255);
        }
        await wait(400);
        return;
      case 'ambush':
        if (!skipped) await this.ambush(wait);
        return;
      case 'rescue':
        if (!skipped) await this.rescue(wait);
        for (const vampire of this.ambushers) vampire.destroy();
        this.ambushers = [];
        return;
      case 'slam':
        if (!skipped) {
          this.playSound('slam');
          this.view.shake(this, 250, 4);
        }
        await wait(450);
        return;
      case 'bite':
        this.heroine.showBitten();
        if (!skipped) {
          this.playSound('bite');
          this.showFangs();
          this.view.shake(this, 150, 3);
        }
        await wait(700);
        return;
      case 'drain':
        document.body.classList.add('drained');
        await wait(DRAIN_TIME);
        return;
      case 'white':
        front.fadeOut(skipped ? 1 : WHITE_TIME, 255, 255, 255);
        await wait(skipped ? 100 : WHITE_TIME + WHITE_HOLD);
        return;
      case 'appear': {
        const { boss } = this.world;
        if (!boss || actor === undefined) return;
        const hidden = !boss.visible || boss.alpha === 0;
        // Hidden ones come out of the shadows, others change on the spot.
        boss.dress(actor);
        if (hidden) boss.appear(boss.object.x);
        boss.setAlpha(hidden ? 0 : 1);
        if (!hidden && !skipped) {
          this.playSound('bat');
          this.view.flash(300, 194, 23, 63);
        }
        await move({ alpha: 1 }, VANISH_TIME);
        return;
      }
      case 'flee':
        if (!skipped) this.playSound('bat');
        // As a bat, when her sheet has one, e.g. Trytytka.
        pose('bat');
        npc?.sprite.setFlipX(false);
        // Kosma lets go on the way, and is back with Lomdi once the scene is over.
        if (this.cats?.cat('kosma').held && npc) this.dropKosma(npc.sprite.x, npc.sprite.y - 24);
        await move({ x: `+=${LEAVE_DISTANCE}`, alpha: { value: 0, ease: 'Quad.easeIn' } }, LEAVE_TIME);
        npc?.sprite.setVisible(false);
        return;
      case 'tangle': {
        if (!npc) return;
        const kosma = this.cats?.cat('kosma');
        if (kosma && !kosma.held) {
          if (!skipped) {
            const { x, y } = npc.sprite;
            // From the edge of the arena he runs up to her first.
            const side = kosma.sprite.x < x ? -1 : 1;
            const way = Math.abs(kosma.sprite.x - x) - TANGLE_RUN;
            kosma.sprite.setFlipX(side > 0).setDepth(3);
            if (way > 0) {
              kosma.play('run');
              await new Promise<void>((resolve) =>
                this.tweens.add({ targets: kosma.sprite, x: x + side * TANGLE_RUN, duration: (way / CAT.fury.speed) * 1000, onComplete: () => resolve() }),
              );
            }
            const from = { x: kosma.sprite.x, y: kosma.sprite.y };
            kosma.play('leap');
            this.playSound('jump');
            await new Promise<void>((resolve) =>
              this.tweens.addCounter({
                from: 0,
                to: 1,
                duration: TANGLE_TIME,
                onUpdate: (tween) => {
                  const part = tween.getValue() ?? 1;
                  kosma.sprite.setPosition(from.x + (x - from.x) * part, from.y + (y - 26 - from.y) * part - Math.sin(part * Math.PI) * 30);
                },
                onComplete: () => resolve(),
              }),
            );
          }
          kosma.held = true;
          kosma.show(0);
        }
        if (npc instanceof Boss) npc.tangle();
        if (skipped) return;
        this.playSound('crack');
        this.view.shake(this, 150, 2);
        // She turns round and round: it does not come out.
        for (let i = 0; i < 4; i++) {
          npc.sprite.setFlipX(!npc.sprite.flipX);
          crumbs(this, npc.sprite.x, npc.sprite.y - 34);
          await wait(160);
        }
        return;
      }
      case 'burst': {
        const { boss } = this.world;
        if (!boss) return;
        const { x, y } = boss;
        boss.setVisible(false);
        for (let i = 0; i < 8; i++) this.world.addStain(x + (Math.random() * 2 - 1) * 150, y - Math.random() * 100);
        if (skipped) return;
        this.playSound('stomp');
        this.view.shake(this, 300, 4);
        for (let i = 0; i < 7; i++) {
          pigmentBurst(this, x + (Math.random() * 2 - 1) * 24, y - 8 - Math.random() * 34);
          await wait(90);
        }
        await wait(300);
        return;
      }
      case 'regain': {
        const { x, y } = this.heroine.feet;
        const paint = PAINT[color ?? 'red'];
        if (!skipped) {
          this.playSound('bloom');
          redRain(this, x, y - HEROINE.body.height / 2, paint);
          await wait(1100);
          this.view.flash(400, (paint[1] >> 16) & 0xff, (paint[1] >> 8) & 0xff, paint[1] & 0xff);
        }
        this.app.onColor(COLOR_STEPS[color ?? 'red']);
        await wait(700);
        return;
      }
      case 'shield': {
        // Between her and whoever attacks: the boss, or the side she faces.
        const { x } = this.heroine.feet;
        const boss = this.world.boss?.visible ? this.world.boss : undefined;
        const toX = boss ? (x + boss.x) / 2 : x + this.heroine.facing * 26;
        if (!skipped) this.playSound('jump');
        npc?.sprite.setFlipX(boss ? boss.x < toX : this.heroine.facing < 0).setDepth(2);
        await Promise.all([move({ x: toX }, 450), move({ y: '-=18', yoyo: true, ease: 'Sine.easeOut' }, 225)]);
        return;
      }
      case 'face': {
        // A face for a moment, brightened.
        if (!npc) return;
        const own = `${npc.sprite.texture.key}-face`;
        const before = npc.sprite.texture.key;
        if (this.textures.exists(own)) npc.sprite.setTexture(own, 0);
        npc.sprite.setTint(0xfff6e0).setTintMode(Phaser.TintModes.FILL);
        if (!skipped) this.playSound('bloom');
        await wait(150);
        npc.sprite.setTintMode(Phaser.TintModes.MULTIPLY).setTint(0xfff1d0);
        await wait(1600);
        npc.sprite.clearTint();
        if (this.textures.exists(own)) npc.sprite.setTexture(before, 0);
        return;
      }
      case 'crumble': {
        // A streak of colour that floats away; nothing is left on the ground.
        if (!npc) return;
        const { x, y } = npc.sprite;
        const paint = PAINT[color ?? 'blue'];
        if (!skipped) {
          this.playSound('bloom');
          for (let i = 0; i < 40; i++) {
            const speck = this.add.rectangle(x + (Math.random() * 2 - 1) * 8, y - Math.random() * 30, 2, 2, paint[i % 2]).setDepth(3);
            this.tweens.add({ targets: speck, x: speck.x + 90 + Math.random() * 60, y: speck.y - 60 - Math.random() * 40, alpha: 0, delay: i * 25, duration: 1300, ease: 'Sine.easeIn', onComplete: () => speck.destroy() });
          }
        }
        await move({ alpha: 0 }, 1000);
        npc.present = false;
        npc.sprite.setVisible(false);
        await wait(600);
        return;
      }
      case 'scream':
        if (!skipped) {
          this.playSound('slam');
          this.view.shake(this, 500, 5);
          if (npc) {
            const ring = this.add.circle(npc.sprite.x, npc.sprite.y - 20, 10).setStrokeStyle(2, 0xc9b6ff).setDepth(3);
            this.tweens.add({ targets: ring, scale: 12, alpha: 0, duration: 700, onComplete: () => ring.destroy() });
          }
        }
        await wait(700);
        return;
      case 'kneel':
        if (pose('kneel')) await wait(400);
        else await move({ scaleY: 0.78, y: '+=1' }, 400);
        return;
      case 'unmask': {
        if (!npc) return;
        if (npc instanceof Boss) npc.unmask();
        if (npc instanceof Npc) npc.wear(unmaskedLook(this.story, npc.object.characterId, npc.look));
        const { x, y } = npc.sprite;
        // Where it is to stay, e.g. on the Lipnica bench: it lies there from now on.
        const fallen = this.world.dropMask(x);
        if (skipped) return;
        if (fallen) {
          // It tears off her face and lands where it lies.
          const rest = { x: fallen.x, y: fallen.y };
          fallen.setPosition(x, y - 20).setAngle(-30);
          this.tweens.add({ targets: fallen, x: rest.x, angle: 0, duration: 700, ease: 'Sine.easeOut' });
          this.tweens.add({ targets: fallen, y: rest.y, duration: 700, ease: 'Bounce.easeOut' });
          this.playSound('page');
          await wait(800);
          return;
        }
        // The mask tears and falls.
        for (const side of [-1, 1]) {
          const piece = this.add.rectangle(x + side * 3, y - 26, 5, 4, 0x9a9aa2).setDepth(3);
          this.tweens.add({ targets: piece, x: piece.x + side * 10, y, angle: side * 160, duration: 700, ease: 'Bounce.easeOut' });
          this.time.delayedCall(2500, () => piece.destroy());
        }
        this.playSound('page');
        await wait(800);
        return;
      }
      case 'release': {
        // Her soul goes home, to the world she came from.
        if (!npc) return;
        const { x, y } = npc.sprite;
        // A sheet with its own frame glows by itself.
        if (!pose('release')) npc.sprite.setTint(0xfff6c8).setTintMode(Phaser.TintModes.FILL);
        if (!skipped) {
          this.playSound('bloom');
          const soul = this.add.sprite(x, y - 20, this.textures.exists('wisp') ? 'wisp' : 'mark').setDepth(3).setScale(2);
          this.tweens.add({ targets: soul, y: y - 200, alpha: 0, scale: 1, duration: 2200, ease: 'Sine.easeIn', onComplete: () => soul.destroy() });
        }
        await move({ alpha: 0 }, 1200);
        npc.sprite.setTintMode(Phaser.TintModes.MULTIPLY).clearTint().setVisible(false);
        npc.present = false;
        await wait(1000);
        return;
      }
      case 'diwali':
        this.diwali = true;
        this.app.onMusic('holi');
        if (!skipped) await this.lightDiwali(grand, wait);
        return;
      case 'lamp': {
        const { x, y } = this.heroine.feet;
        this.addDiya(x + this.heroine.facing * 14, y);
        if (!skipped) this.playSound('checkpoint');
        await wait(900);
        return;
      }
      case 'paint':
        // The easel is a screen of the app, see App.paintInScene.
        return;
      case 'soup': {
        this.session.refresh();
        this.hud.update(this.session);
        if (skipped) return;
        // Steam over the bowl between them.
        const { x, y } = this.heroine.feet;
        const from = npc?.sprite.x ?? x;
        this.playSound('onion');
        for (let i = 0; i < 12; i++) {
          const puff = this.add.circle((x + from) / 2 + (Math.random() * 2 - 1) * 6, y - 14, 2, i % 3 ? 0xfff8e6 : 0xffd98a, 0.8).setDepth(3);
          this.tweens.add({ targets: puff, y: puff.y - 22, x: puff.x + (Math.random() * 2 - 1) * 6, scale: 1.8, alpha: 0, delay: i * 90, duration: 800, onComplete: () => puff.destroy() });
        }
        await wait(1500);
        return;
      }
      case 'recall': {
        // The grey figure of a memory remembers, for a moment, who sat there.
        const hole = this.world.memoryHoleNear(this.heroine.x);
        const recalled = hole && animationKey(hole.texture.key, 'recall');
        if (!hole || !recalled || !this.anims.exists(recalled) || skipped) return;
        const { x } = hole;
        for (const dx of [1, -1, 1, 0]) {
          hole.x = x + dx;
          await wait(60);
        }
        hole.play(recalled);
        this.playSound('bloom');
        await wait(1300);
        for (const dx of [-1, 1, 0]) {
          hole.x = x + dx;
          await wait(60);
        }
        hole.play(animationKey(hole.texture.key, 'loop'));
        return;
      }
      case 'redEyes': {
        if (!npc) return;
        const { x, y } = npc.sprite;
        const side = npc.sprite.flipX ? -1 : 1;
        const eyes = [-2, 2].map((dx) => this.add.rectangle(x + dx + side, y - 25, 1, 1, 0xff0022).setDepth(3));
        if (!skipped) {
          this.playSound('bite');
          this.view.flash(250, 120, 0, 20);
        }
        await wait(1200);
        for (const eye of eyes) this.tweens.add({ targets: eye, alpha: 0, duration: 600, onComplete: () => eye.destroy() });
        return;
      }
      case 'holi':
        this.app.onMusic('holi');
        this.startHoli(grand);
        if (skipped) return;
        this.playSound('bloom');
        this.holi?.rain(this.view.back.worldView, HOLI_TIME, grand ? 60 : 25);
        await wait(HOLI_TIME);
        return;
      case 'dance':
        if (skipped) return;
        this.startHoli(grand);
        this.heroine.showIdle();
        this.holi?.rain(this.view.back.worldView, DANCE_BEAT * DANCE_BEATS, grand ? 60 : 25);
        this.holi?.dance(this.heroine, DANCE_BEATS);
        await wait(DANCE_BEAT * (DANCE_BEATS + 1));
        return;
      case 'glimpse': {
        if (skipped || actor === undefined) return;
        const { left } = this.view.back.worldView;
        const figure = this.add.sprite(left + 24, this.heroine.feet.y, npcSprite(actor)).setOrigin(0.5, 1).setAlpha(0);
        const fade = (alpha: number): void => void this.tweens.add({ targets: figure, alpha, duration: VANISH_TIME });
        fade(1);
        await wait(VANISH_TIME + 300);
        // A nod.
        for (const dy of [2, -2]) {
          figure.y += dy;
          await wait(250);
        }
        fade(0);
        await wait(VANISH_TIME);
        figure.destroy();
        return;
      }
      case 'collapse':
        if (!skipped) this.playSound('fall');
        this.heroine.showBitten();
        await new Promise<void>((resolve) =>
          this.tweens.add({ targets: this.heroine, angle: this.heroine.facing * 90, y: '-=6', ease: 'Bounce.easeOut', duration: skipped ? 1 : COLLAPSE_TIME, onComplete: () => resolve() }),
        );
        this.heroine.anims.stop();
        if (!skipped) this.view.shake(this, 150, 2);
        await wait(700);
        return;
      case 'come': {
        if (actor === undefined) return;
        const { x, y } = this.heroine.feet;
        // From behind: she had been following.
        const side = -this.heroine.facing;
        const { left, right } = this.view.back.worldView;
        const key = npcSprite(actor);
        const figure = this.add.sprite(side > 0 ? right + 16 : left - 16, y, key).setOrigin(0.5, 1).setFlipX(side > 0).setDepth(2);
        if (this.anims.exists(animationKey(key, 'idle'))) figure.play(animationKey(key, 'idle'));
        this.visitor = figure;
        await new Promise<void>((resolve) =>
          this.tweens.add({ targets: figure, x: x + side * COME_DISTANCE, duration: skipped ? 1 : COME_TIME, onComplete: () => resolve() }),
        );
        return;
      }
      case 'laugh':
        if (skipped || !this.visitor) return;
        this.playSound('laugh');
        for (let i = 0; i < LAUGHS * 2; i++) {
          this.visitor.y += i % 2 === 0 ? -2 : 2;
          await wait(110);
        }
        await wait(300);
        return;
      case 'recolor': {
        const { x, y } = this.heroine;
        if (!skipped) {
          this.playSound('bloom');
          for (let i = 0; i < 6; i++) {
            pigmentBurst(this, x + (Math.random() * 2 - 1) * 60, y - 10 - Math.random() * 40);
            await wait(120);
          }
          front.fadeOut(RECOLOR_TIME, 255, 255, 255);
          await wait(RECOLOR_TIME + 100);
        }
        this.recolored = true;
        // The area is built again, now in colour; she stays where she stood.
        const facing = this.heroine.flipX;
        this.enter(this.world.area, { x, y });
        this.heroine.setFlipX(facing);
        this.heroine.recolor();
        this.heroine.showIdle();
        front.fadeIn(skipped ? 1 : RECOLOR_TIME * 2, 255, 255, 255);
        await wait(RECOLOR_TIME * 2);
        return;
      }
      case 'wait':
        await wait(800);
    }
  }

  /** Out of the hair of the one who flees: back in an arc to where he left her trail. */
  private dropKosma(x: number, y: number): void {
    const kosma = this.cats?.cat('kosma');
    if (!kosma) return;
    kosma.held = false;
    kosma.sprite.setDepth(0.9);
    kosma.brain.returnFrom({ x, y });
    kosma.show(0);
  }

  /** Lomdi says it aloud, in the middle of the game. */
  private shout(text: string): void {
    this.taunter = null;
    this.bubbleAt = null;
    this.bubble.say(text);
  }

  /** Vampires come out of the shadows from both sides. */
  private async ambush(wait: (time: number) => Promise<void>): Promise<void> {
    const { x, y } = this.heroine.feet;
    this.heroine.showIdle();
    const key = this.world.themed('vampire');
    for (const [from, to] of [[-110, -34], [110, 34], [-140, -62], [140, 62]] as const) {
      const vampire = this.add.sprite(x + from, y, key).setOrigin(0.5, 1).setFlipX(from > 0).setAlpha(0);
      vampire.play(animationKey(key, 'walk'));
      this.tweens.add({ targets: vampire, x: x + to, alpha: { value: 1, duration: 300 }, duration: AMBUSH_TIME });
      this.ambushers.push(vampire);
    }
    await wait(AMBUSH_TIME);
    for (const vampire of this.ambushers) vampire.play(animationKey(key, 'warning'));
    await wait(400);
  }

  /** Garlic falls from above; the vampires flee as bats. */
  private async rescue(wait: (time: number) => Promise<void>): Promise<void> {
    const { x, y } = this.heroine.feet;
    const key = this.world.themed('vampire');
    const garlic = [-58, 34, -30, 62, 12, -12, 46].map((offset, index) => {
      const clove = this.add.sprite(x + offset, y - 150, 'garlic').setDepth(3);
      this.tweens.add({ targets: clove, y: y - 6, ease: 'Bounce.easeOut', angle: 360, delay: index * 90, duration: 700 });
      return clove;
    });
    await wait(450);
    this.playSound('bat');
    this.view.shake(this, 150, 2);
    for (const vampire of this.ambushers) {
      const away = vampire.x < x ? -1 : 1;
      vampire.play(animationKey(key, 'bat'));
      this.tweens.add({ targets: vampire, x: vampire.x + away * 180, y: y - 130, alpha: { value: 0, ease: 'Quad.easeIn' }, duration: 1000 });
    }
    await wait(1200);
    this.tweens.add({ targets: garlic, alpha: 0, duration: 400, onComplete: () => garlic.forEach((clove) => clove.destroy()) });
    await wait(450);
  }

  /** A zapiekanka is handed over and disappears in four bites. */
  private async eat(fromX: number): Promise<void> {
    const { x, y } = this.heroine.feet;
    const side = fromX < x ? -1 : 1;
    this.heroine.setFlipX(side < 0);
    this.heroine.showIdle();
    const food = this.add.sprite(fromX, y - 18, 'zapiekanka', 0).setFlipX(side < 0).setDepth(3);
    const tween = (config: object): Promise<void> =>
      new Promise((resolve) => this.tweens.add({ targets: food, ...config, onComplete: () => resolve() }));
    const wait = (time: number): Promise<void> => new Promise((resolve) => this.time.delayedCall(time, resolve));
    await tween({ x: x + side * 13, y: { value: y - 17, ease: 'Back.easeOut' }, duration: HAND_TIME });
    await wait(250);
    for (let bite = 1; bite <= 4; bite++) {
      this.heroine.showEating(true);
      await tween({ x: x + side * (11 - 2.5 * bite), duration: BITE_TIME / 3 });
      food.setFrame(Math.min(bite, 3)).setVisible(bite < 4);
      this.playSound('crunch');
      crumbs(this, x + side * 9, y - 17);
      this.heroine.showEating(false);
      // What is left stays by her hand.
      await tween({ x: x + side * (13 - 2.5 * bite), duration: (BITE_TIME * 2) / 3 });
    }
    food.destroy();
    // The first garlic breath, before she knows what it is for.
    const puff = this.add.sprite(x + side * 8, y - 20, 'breath').setOrigin(side > 0 ? 0 : 1, 0.5).setFlipX(side < 0).setScale(0.3).setDepth(3);
    puff.play(animationKey('breath', 'loop'));
    await new Promise<void>((resolve) =>
      this.tweens.add({ targets: puff, scale: 0.7, alpha: 0, duration: 900, ease: 'Quad.easeIn', onComplete: () => resolve() }),
    );
    puff.destroy();
    this.heroine.showIdle();
  }

  /** Only Lomdi breathes garlic: Trytytka, played instead of her, does not even eat it. */
  private get garlicToBreathe(): boolean {
    return this.session.hasGarlic && this.level.player === undefined;
  }

  private updateBreath(delta: number): void {
    this.breath.update(delta, this.garlicToBreathe);
    if (this.controls.consume('breath') && this.breath.start(this.garlicToBreathe)) {
      this.blownNow = 0;
      this.playSound('breath');
      this.scareEnemies();
    }
    this.cloud.setVisible(this.breath.active);
  }

  /** Vampires in front of her see the cloud begin and run. */
  private scareEnemies(): void {
    const { x, y } = this.heroine.feet;
    const { facing } = this.heroine;
    const mouth = { x: x + facing * 6, y: y - BREATH.mouth };
    for (const enemy of this.world.enemies.filter(({ hitbox }) => seesBreath(mouth, facing, hitbox))) enemy.scare(x);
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
    for (const enemy of this.world.enemies.filter(({ hitbox }) => overlaps(hitbox, area))) {
      if (!this.strike(enemy, 'breath')) continue;
      if (!(enemy instanceof Boss) && ++this.blownNow === FEAT) this.app.onFeat('breath');
      this.pendingTutorials.push('pigment');
    }
    this.fight?.blow(area);
    this.arenaFight?.fight.blow(area);
    this.world.blow(area);
  }

  /** Walls stop the breath. */
  private breathReach(x: number, y: number, facing: -1 | 1): number {
    const row = Math.floor(y / TILE);
    const reach = Math.round(BREATH.reach * this.session.perks.reachFactor);
    for (let distance = 0; distance < reach; distance++) {
      if (isSolid(this.world.area, Math.floor((x + facing * distance) / TILE), row)) return Math.max(1, distance);
    }
    return reach;
  }

  /** Whatever grey block the dash reaches in this frame, before the physics stops her against it. */
  private breakBlocks(delta: number): void {
    const { box, facing } = this.heroine;
    const reach = (HEROINE.dash.speed * delta) / 1000 + 2;
    const ahead = { ...box, left: facing < 0 ? box.left - reach : box.left, right: facing > 0 ? box.right + reach : box.right };
    if (this.world.breakBlocks(ahead) === 0) return;
    this.playSound('crack');
    this.view.shake(this, 120, 2);
  }

  private enemyBelow(): boolean {
    const { box, body } = this.heroine;
    if (body.blocked.down || body.velocity.y <= 0) return false;
    const below = { ...box, bottom: box.bottom + STOMP.stakesRange };
    return this.world.enemies.some(({ hitbox, solid }) => solid && hitbox.top >= box.top && overlaps(hitbox, below));
  }

  private resolveContacts(previousBottom: number): void {
    const { box } = this.heroine;
    if (this.heroine.body.blocked.down) this.stompedNow = 0;
    if (box.top > areaSize(this.world.area).height) {
      this.playSound('fall');
      this.die(this.session.die(), 0);
      return;
    }
    const stomped = this.world.enemies.filter((enemy) => enemy.solid && isStomp(previousBottom, box, enemy.hitbox));
    if (stomped.length > 0) {
      for (const enemy of stomped) {
        if (this.strike(enemy, 'stomp') && !(enemy instanceof Boss) && ++this.stompedNow === FEAT) this.app.onFeat('combo');
      }
      this.pendingTutorials.push('stomp', 'pigment');
      this.heroine.bounce(this.controls.isHeld('jump') ? STOMP.highBounceSpeed : STOMP.bounceSpeed);
      return;
    }
    if (this.world.drains(box) && this.session.loseGarlic()) {
      this.playSound('light');
      this.app.onHurt(false);
      this.hud.toast('Światło zabrało Czosnek!', 1200);
      this.hud.update(this.session);
    }
    // The dash breaks grey blocks only: it neither hurts vampires nor shields from them.
    const attacker = this.world.enemies.find((enemy) => enemy.harmful && overlaps(enemy.hitbox, box));
    if (!attacker && !this.world.touchesPuddle(box) && !this.fight?.touches(box) && !this.arenaFight?.fight.touches(box)) return;
    const result = this.session.hit();
    if (result === 'ignored') return;
    if (result === 'dodged') {
      this.playSound('jump');
      this.hud.toast('Unik!', 900);
      return;
    }
    if (result === 'garlicLost') {
      this.playSound('hurt');
      this.app.onHurt(false);
      if (attacker) this.showFangs();
      return;
    }
    this.playSound(attacker ? 'bite' : 'hurt');
    if (attacker) this.showBite(attacker);
    this.heroine.showBitten();
    this.die(result, BITE.duration);
  }

  /** The world stands still for the given time, then she returns or the game ends. */
  private die(result: DeathResult, delay: number): void {
    this.stopPlay();
    this.hud.update(this.session);
    this.app.onHurt(true);
    if (result === 'died') this.app.onDeath();
    this.time.delayedCall(delay, () => {
      if (result === 'died') {
        this.transition(() => {
          this.dropProcession();
          this.enter(this.level.main, this.returnPoint);
        });
      }
      else {
        this.playSound('gameOver');
        this.app.onGameOver();
      }
    });
  }

  private reachMarkers(): void {
    const { box } = this.heroine;
    const checkpoint = this.world.checkpointAt(box);
    // Only forward: walking back must not undo progress.
    // The one between the phases of a boss is reached by winning.
    if (checkpoint && checkpoint.id !== this.world.boss?.checkpointId && checkpoint.x > (this.checkpoint?.x ?? -1)) {
      this.session.data.checkpointId = checkpoint.id;
      this.world.showCheckpoint(checkpoint.id);
      this.playSound('checkpoint');
      this.app.onCheckpoint();
    }
    if (!this.world.touchesFinish(box)) return;
    const procession = this.marching;
    if (procession && procession.clock.phase !== 'done') {
      if (this.waitToastLeft === 0) this.hud.toast('Najpierw musi tu dojść pochód.', 1400);
      this.waitToastLeft = 1600;
      return;
    }
    this.finish();
  }

  private finish(): void {
    this.stopPlay();
    const procession = this.marching;
    if (procession) {
      const brushes = procession.arrived * PROCESSION.brushesPerMember;
      this.session.addBrushes(brushes);
      if (brushes > 0) this.hud.toast(`Pochód dotarł: +${brushes} Pędzli`, 1600);
      if (procession.nobodyLeftBehind) this.app.onFeat('nobodyLeft');
    }
    this.playSound('finish');
    this.heroine.showIdle();
    this.view.flash(FINISH_TIME / 2, 255, 241, 214);
    this.time.delayedCall(FINISH_TIME, () => this.app.onFinish());
  }

  // ---- Pochód ----

  /** The procession, while she is in the main map with it. */
  private get marching(): Procession | null {
    return this.procession && this.world.area === this.level.main ? this.procession : null;
  }

  /** It is gone with a return to a stop: the next one begins there, in order. */
  private dropProcession(): void {
    this.procession?.destroy();
    this.procession = null;
    this.hud.showProcession(null);
  }

  private updateProcession(delta: number): void {
    this.waitToastLeft = Math.max(0, this.waitToastLeft - delta);
    const procession = this.marching;
    if (!procession) {
      this.hud.showProcession(null);
      return;
    }
    const settings = this.level.procession!;
    // The choice counts once its scene has played in this visit: a level begun anew asks again.
    if (procession.clock.phase === 'waiting' && !this.session.awaits(settings.scene) && this.session.data.choices[settings.choice] !== undefined) {
      procession.begin(this.session.data.choices[settings.choice] === settings.ahead);
    }
    const events = procession.step(delta);
    if (events.arrived) {
      this.wreathsAt = { stopId: events.arrived, wreaths: procession.clock.wreaths };
      this.session.data.checkpointId = events.arrived;
      this.world.showCheckpoint(events.arrived);
      this.playSound('checkpoint');
      this.app.onCheckpoint();
    }
    if (events.bell) {
      this.playSound('shutter');
      this.hud.toast('Dzwonek! Pochód rusza.', 1400);
    }
    if (events.done) this.hud.toast('Pochód doszedł na miejsce!', 1400);
    this.hud.showProcession(procession.state);
    if (events.fellApart && !this.inTransition) {
      this.stopPlay();
      this.hud.toast('Pochód się rozpadł. Wracamy na Przystanek.', 1800);
      this.playSound('hurt');
      this.time.delayedCall(BITE.duration, () =>
        this.transition(() => {
          this.dropProcession();
          this.enter(this.level.main, this.returnPoint);
        }),
      );
    }
  }

  /**
   * One screen behind the last member at most, and one ahead of the head while it marches: there she says she has to
   * wait. An arena stays shut until the procession has reached its last stop: she stops at its edge and says so.
   */
  private keepNearProcession(): void {
    const procession = this.marching;
    if (!procession) return;
    const { body } = this.heroine;
    const heroineX = this.heroine.feet.x;
    let { left, right } = procession.limits(this.view.width);
    const shut = procession.clock.phase === 'done' ? undefined : this.world.arenas.find(({ boss }) => heroineX > boss.arena.left - TILE && heroineX < boss.arena.right + TILE);
    if (shut) {
      const { arena } = shut.boss;
      const half = HEROINE.body.width / 2;
      if (heroineX < (arena.left + arena.right) / 2) right = Math.min(right ?? Infinity, arena.left - half);
      else left = Math.max(left, arena.right + half);
    }
    const x = Phaser.Math.Clamp(heroineX, left, right ?? Infinity);
    if (x === heroineX) return;
    const tooFar = x < heroineX;
    // The body, not the sprite: after the frame the sprite still moves by what the body has moved.
    body.position.x += x - heroineX;
    body.updateCenter();
    body.setVelocityX(0);
    // Left behind, she is the one who has to hurry.
    if (!shut && !tooFar) return;
    const quiet = this.waitToastLeft > 0;
    // The march's edge moves on with it: while she keeps pushing, once is enough.
    if (!quiet || !shut) this.waitToastLeft = WAIT_SAY;
    if (quiet) return;
    this.taunter = null;
    this.bubbleAt = null;
    this.bubble.say(shut ? ARENA_WAIT : MARCH_WAIT);
  }

  // ---- Boss ----

  /** A hunter saved stands up in colour and thanks her. */
  private onHunter(kind: 'drained' | 'rescued', hunter: Hunter): void {
    if (kind !== 'rescued') return;
    this.app.onRescue();
    const { x, y } = hunter.sprite;
    pigmentBurst(this, x, y - 16);
    sayAbove(this, hunter.sprite, HUNTER_THANKS[Math.floor(Math.random() * HUNTER_THANKS.length)]!);
  }

  /** The boss of this level: each chapter has its own. */
  private get bossStory(): BossStory | undefined {
    return bossOf(this.story, this.level.id);
  }

  private prepareFight(): void {
    const { boss } = this.world;
    this.hud.showBoss(null);
    this.fight?.destroy();
    this.fight = null;
    this.arenaFight?.fight.destroy();
    this.arenaFight = null;
    if (!boss) return;
    this.fight = new BossFight(this, this.world, boss, {
      onBurst: () => this.view.shake(this, 200, 3),
      onFlash: () => this.seeFlash(boss),
      onAttack: () => this.hearBoss(boss, this.phaseOf(boss)?.lines ?? [], BOSS_TALK),
      joke: () => {
        const lines = this.phaseOf(boss)?.lines ?? [];
        return lines[Math.floor(Math.random() * lines.length)] ?? '';
      },
    });
    const phase = this.session.data.checkpointId === boss.checkpointId ? 1 : 0;
    this.startPhase(boss, phase, this.patienceOf(phase));
  }

  /** Each phase may have its own music. */
  private startPhase(boss: Boss, phase: number, patience: number): void {
    const { character = 'izabela', hits = BOSS.hits, interruptAt } = this.bossStory?.phases[phase] ?? {};
    const setup: PhaseSetup = { character, hits, stopAt: interruptAt };
    boss.startPhase(phase, setup, patience);
    this.app.onMusic(this.phaseOf(boss)?.music, this.level.id, this.level.theme);
  }

  private phaseOf(boss: Boss): BossPhase | undefined {
    return this.bossStory?.phases[boss.phase];
  }

  /** Wołodia warns for longer someone he likes. */
  private patienceOf(phase: number): number {
    return this.bossStory?.phases[phase]?.character === 'vladimir' && this.session.allows({ liked: 'wolodia' }) ? BOSS.patience : 1;
  }

  /** True when a vampire, not a boss, has been defeated. */
  private strike(enemy: Enemy, kind: HitKind): boolean {
    if (!(enemy instanceof Boss)) {
      if (!enemy.takeHit(kind)) return false;
      this.world.defeat(enemy);
      return true;
    }
    if (!enemy.strike(kind, this.heroine.x)) return false;
    this.view.shake(this, 150, 2);
    this.showBossBar(enemy);
    if (enemy.mini) {
      if (enemy.beaten) this.arenaFight?.fight.clear();
      return false;
    }
    if (kind === 'breath') this.hearBoss(enemy, [this.phaseOf(enemy)?.breath ?? ''], 1);
    if (enemy.beaten) this.fight?.clear();
    return false;
  }

  /** The name of its time, as in the fight's scenes: a replayed fight with the masked one keeps her alias. */
  private showBossBar(boss: Boss): void {
    const arena = boss.mini ? this.arenaFight?.object : undefined;
    const character = boss.mini ? (arena?.characterId ?? '') : (this.phaseOf(boss)?.character ?? '');
    const scene = boss.mini ? arena?.introScene || arena?.fleeScene : this.phaseOf(boss)?.scenes[0];
    const name = nameOf(this.story, character, seenBefore(this.story, scene || undefined, (id) => this.session.hasSeen(id)));
    this.hud.showBoss({ name, left: boss.hitsLeft, all: boss.hits });
  }

  /**
   * Keeps the heroine between the walls of a fight, or lets her go with null. Only her: the world's bounds would also
   * pull every vampling of the level, which keeps to them, into the arena and drop it on her head.
   */
  private confine(arena: { left: number; right: number } | null): void {
    const { body } = this.heroine;
    if (!arena) {
      body.setBoundsRectangle();
      return;
    }
    body.setBoundsRectangle(new Phaser.Geom.Rectangle(arena.left, 0, arena.right - arena.left, areaSize(this.world.area).height));
  }

  /** A mini-boss: Mury Areny fall when she comes near, and crumble when the mini-boss runs away. */
  private updateArena(): void {
    const current = this.arenaFight;
    if (current) {
      const { boss, object, fight } = current;
      if (current.closing) return;
      if (!boss.fighting && !boss.beaten && !current.ended) {
        // The scene of the entrance is over.
        boss.fighting = true;
        return;
      }
      if (!boss.beaten || current.ended || !this.heroine.body.blocked.down) return;
      current.ended = true;
      fight.clear();
      this.hud.showBoss(null);
      this.bubble.clear();
      this.confine(null);
      this.app.onMusic(this.level.id, this.level.theme);
      // Her escape: a word, the choice of the Relation, and away.
      const scenes = [object.fleeScene].filter((id) => id !== '' && this.story.scenes[id] && this.session.awaits(id));
      fight.destroy();
      this.arenaFight = null;
      // Kosma may still have something to do in the scene, see `tangle`.
      if (scenes.length === 0) this.cats?.release();
      if (scenes.length > 0) {
        // She runs away in the scene; whatever is left of her goes once it is over.
        this.events.once('playable', () => {
          this.world.endArena(boss);
          this.cats?.release();
        });
        this.app.onScenes(scenes, true);
      } else {
        this.world.endArena(boss);
      }
      return;
    }
    const { x, y } = this.heroine.feet;
    const found = this.world.arenas.find(({ boss }) => x > boss.arena.left + BOSS.entry && x < boss.arena.right - BOSS.entry && Math.abs(y - boss.object.y) < 3 * TILE);
    if (!found) return;
    const { object, boss } = found;
    const fight = new BossFight(this, this.world, boss, {
      onBurst: () => this.view.shake(this, 200, 3),
      onFlash: () => this.seeFlash(boss),
      onAttack: () => {},
    });
    boss.startPhase(0, { character: object.characterId, hits: object.hits, stopAt: BOSS.fleesAt, pattern: patternOf(object.attacks, object.pace), masked: object.masked }, 1);
    boss.fighting = false;
    const opening = { object, boss, fight, ended: false, closing: true };
    this.arenaFight = opening;
    this.confine(boss.arena);
    this.cats?.waitAt(boss.arena, boss.object.y, x);
    this.world.closeArena(boss, () => {
      if (this.arenaFight !== opening) return;
      opening.closing = false;
      this.view.shake(this, 200, 3);
      this.playSound('slam');
      this.showBossBar(boss);
      if (object.introScene !== '' && this.session.awaits(object.introScene)) this.app.onScenes([object.introScene], true);
    });
  }

  private hearBoss(boss: Boss, lines: readonly string[], chance: number): void {
    const line = lines[Math.floor(Math.random() * lines.length)];
    if (!line || (chance < 1 && this.bubble.visible) || Math.random() >= chance) return;
    this.taunter = null;
    // Above the crown.
    this.bubbleAt = { get x() { return boss.x; }, get y() { return boss.y - BOSS.taller; } };
    this.bubble.say(line);
  }

  /** Looking at the flash dazes; turning away does not. */
  private seeFlash(boss: Boss): void {
    this.playSound('shutter');
    this.view.flash(250, 255, 255, 255);
    const looks = this.heroine.facing === (boss.x < this.heroine.feet.x ? -1 : 1);
    if (!looks || this.session.invulnerable) return;
    this.stunLeft = BOSS.stunTime;
    this.heroine.setTint(0xffe08a);
  }

  private updateFight(): void {
    const { boss } = this.world;
    if (!boss || !this.fight) return;
    if (this.stunLeft === 0) this.heroine.clearTint();
    const { x } = this.heroine.feet;
    if (boss.beaten) {
      if (this.heroine.body.blocked.down) this.endPhase(boss);
      return;
    }
    if (boss.fighting || x < boss.arena.left + BOSS.entry || this.world.sceneWaitsAt(x)) return;
    boss.fighting = true;
    // No way back until it is over.
    this.confine(boss.arena);
    this.showBossBar(boss);
    this.playSound('slam');
  }

  /** Scenes first, one at a time, then the next phase or the end. */
  private endPhase(boss: Boss): void {
    this.hud.showBoss(null);
    this.bubble.clear();
    const phases = this.bossStory?.phases ?? [];
    const last = boss.phase >= phases.length - 1;
    const scenes = [...(this.phaseOf(boss)?.scenes ?? [])];
    const finale = last ? this.bossStory?.finale : undefined;
    // Friends of this chapter only: those it lets her meet.
    const cast = finale ? castOf(this.story, chapterScenes(this.story, chapterOfScene(this.story, finale.grand))) : undefined;
    for (const id of finale?.absent ?? []) cast?.delete(id);
    const grand = finale !== undefined && friendsOf(this.story, (liked) => this.session.allows({ liked }), cast && cast.size > 0 ? cast : undefined) >= finale.friends;
    if (finale) scenes.push(grand ? finale.grand : finale.modest);
    const next = scenes.find((id) => this.story.scenes[id] && this.session.awaits(id));
    if (next !== undefined) {
      // The boss does not wait for a better Relation.
      this.app.onScenes([next], true);
      return;
    }
    if (!last) {
      this.session.data.checkpointId = boss.checkpointId;
      this.world.showCheckpoint(boss.checkpointId);
      this.playSound('checkpoint');
      this.app.onCheckpoint();
      this.startPhase(boss, boss.phase + 1, this.patienceOf(boss.phase + 1));
      return;
    }
    if (this.holi || this.diwali) {
      this.finish();
      return;
    }
    // Everything has been seen before: only the dance is repeated.
    this.stopPlay();
    this.controls.discardPresses();
    void (async () => {
      // The feast of the chapter: Holi in the first, Diwali in the second.
      if (this.bossStory?.level !== undefined) {
        await this.perform({ stage: 'diwali', grand }, false);
      } else {
        await this.perform({ stage: 'burst' }, !boss.visible);
        await this.perform({ stage: 'holi', grand }, false);
        await this.perform({ stage: 'dance', grand }, false);
      }
      this.finish();
    })();
  }

  /** Rows of diya lamps, rangoli and, with the whole city, fireworks. */
  private async lightDiwali(grand: boolean, wait: (time: number) => Promise<void>): Promise<void> {
    const { x, y } = this.heroine.feet;
    const { left, right, top } = this.view.back.worldView;
    const count = grand ? 14 : 5;
    const step = grand ? (right - left - 40) / (count - 1) : 18;
    const from = grand ? left + 20 : x - (step * (count - 1)) / 2;
    for (let i = 0; i < count; i++) {
      this.addDiya(from + i * step, y);
      this.playSound('checkpoint');
      await wait(grand ? 120 : 260);
    }
    if (!grand) {
      await wait(1200);
      return;
    }
    for (let i = 0; i < 8; i++) {
      const burstX = left + 30 + Math.random() * (right - left - 60);
      const burstY = top + 30 + Math.random() * 50;
      const paint = Object.values(PAINT)[i % 3]!;
      for (let j = 0; j < 16; j++) {
        const angle = (j / 16) * Math.PI * 2;
        const spark = this.add.rectangle(burstX, burstY, 2, 2, paint[j % 2]).setDepth(3);
        this.tweens.add({ targets: spark, x: burstX + Math.cos(angle) * 34, y: burstY + Math.sin(angle) * 34 + 10, alpha: 0, duration: 900, ease: 'Quad.easeOut', onComplete: () => spark.destroy() });
      }
      this.playSound('stomp');
      await wait(380);
    }
    await wait(800);
  }

  /** A small clay lamp with a flame; it stays until the area is left. */
  private addDiya(x: number, y: number): void {
    this.add.ellipse(x, y - 2, 8, 4, 0xb5562a).setDepth(1);
    const flame = this.add.ellipse(x, y - 6, 3, 5, 0xffd23f).setDepth(1);
    const glow = this.add.circle(x, y - 6, 8, 0xffb347, 0.25).setDepth(1);
    this.tweens.add({ targets: [flame, glow], scaleY: 0.8, alpha: { from: 1, to: 0.75 }, yoyo: true, repeat: -1, duration: 180 + Math.random() * 120 });
  }

  private startHoli(grand: boolean): void {
    if (this.holi) return;
    const { x, y } = this.heroine.feet;
    this.holi = new Holi(this, x, y, grand, areaSize(this.world.area).width, (id) => this.world.standing(id));
  }

  private showBite(attacker: Enemy): void {
    const { x, y } = this.heroine.feet;
    const side = attacker.x < x ? -1 : 1;
    attacker.setFlipX(side > 0).setDepth(2);
    // The mother never leaves her place, nor a topielec its water.
    const moves = attacker.enemyType !== 'vampireMother' && attacker.enemyType !== 'waterVampire';
    this.tweens.add({
      targets: attacker,
      ...(moves ? { x: x + side * BITE.distance, y } : { scaleX: 1.1 }),
      duration: BITE.lungeTime,
      ease: 'Quad.easeIn',
      onComplete: () => {
        this.showFangs();
        this.view.shake(this, 150, 3);
      },
    });
  }

  private showFangs(): void {
    const { x, y } = this.heroine.feet;
    snapFangs(this, x, y - this.heroine.height / 2);
  }

  /** A moment on the ground, so that nobody is stopped in the middle of a jump. */
  private updateStory(settled: boolean): void {
    const { x, y } = this.heroine.feet;
    const trigger = this.world.reachTrigger(x, settled && this.heroine.body.blocked.down);
    if (!settled) return;
    const bubble = this.bubble.visible ? undefined : this.world.takeBubble(x, y);
    if (bubble) {
      this.taunter = null;
      // The one she plays speaks over her head, e.g. Trytytka in Kraków.
      this.bubbleAt = bubble.characterId === HEROINE_ID || bubble.characterId === this.level.player ? null : { x: bubble.x, y: bubble.y };
      this.bubble.say(bubble.lines[Math.floor(Math.random() * bubble.lines.length)]!);
    }
    else if (!this.bubble.visible && !this.hearVendor(x, y)) this.hearTaunt(x, y);
    if (!this.heroine.body.blocked.down) return;
    if (trigger) {
      this.app.onScenes([trigger.sceneId]);
      return;
    }
    if (!this.level.tutorials) return;
    const keys = [...this.pendingTutorials, ...this.world.typesNear(x, y)];
    const waiting = (key: string): boolean => {
      const id = this.story.tutorials[key];
      return id !== undefined && !this.session.hasSeen(id) && !this.askedTutorials.has(id);
    };
    const scenes = keys.filter(waiting).map((key) => this.story.tutorials[key]);
    // Things done are explained together, things seen one at a time.
    const done = [this.story.tutorials['stomp'], this.story.tutorials['pigment']];
    const together = scenes.filter((id) => done.includes(id));
    const ids = together.length > 0 ? together : scenes.slice(0, 1);
    for (const id of ids) this.askedTutorials.add(id!);
    // A power not explained yet, e.g. Podskok radości after the dash, waits for the next quiet moment.
    this.pendingTutorials = this.pendingTutorials.filter(waiting);
    if (ids.length > 0) this.app.onScenes([...new Set(ids)] as string[]);
  }

  /** The artist, Hulia and Safed let nobody pass in silence. */
  private hearVendor(x: number, y: number): boolean {
    if (this.callLeft > 0) return false;
    const vendor = this.world.vendorNear(x, y);
    const gallerist = vendor ? undefined : this.world.galleristNear(x, y);
    if (!vendor && !gallerist) return false;
    const { talk } = this.story;
    const calls = (gallerist ? talk?.safed : vendor!.type === 'cook' ? talk?.hulia : talk?.artist)?.calls ?? [];
    if (calls.length === 0) return false;
    this.callLeft = STORY.callEvery;
    this.taunter = null;
    // She walks, so the bubble follows her.
    this.bubbleAt = gallerist ?? { x: vendor!.x, y: vendor!.y };
    this.bubble.say(calls[Math.floor(Math.random() * calls.length)]!);
    return true;
  }

  private hearTaunt(x: number, y: number): void {
    const { taunts = [] } = this.level;
    const vampire = this.tauntLeft === 0 && taunts.length > 0 ? this.world.vampireNear(x, y) : undefined;
    if (!vampire) return;
    this.tauntLeft = STORY.tauntEvery;
    this.taunter = vampire;
    this.bubbleAt = vampire;
    this.bubble.say(taunts[Math.floor(Math.random() * taunts.length)]!);
  }

  private updateBubble(delta: number): void {
    this.tauntLeft = Math.max(0, this.tauntLeft - delta);
    this.callLeft = Math.max(0, this.callLeft - delta);
    // A defeated vampire says no more.
    if (this.taunter && !this.taunter.active) {
      this.taunter = null;
      this.bubbleAt = null;
      this.bubble.clear();
    }
    const { x, y } = this.bubbleAt ?? this.heroine.feet;
    const camera = this.view;
    const { zoom } = this.scale;
    this.bubble.update(delta, {
      x: (x - camera.scrollX) * zoom,
      y: (y - HEROINE.body.height - 10 - camera.scrollY) * zoom,
    });
    this.lines.update(delta, (worldX, worldY) => ({ x: (worldX - camera.scrollX) * zoom, y: (worldY - camera.scrollY) * zoom }));
  }

  private sayLine(speaker: Speaker, text: string): void {
    this.lines.say(speaker, text);
  }

  private updateInteraction(): void {
    const { x, y } = this.heroine.feet;
    const onGround = this.heroine.body.blocked.down;
    const npc = onGround ? this.world.npcAt(x, y) : undefined;
    const book = onGround ? this.world.bookAt(x, y) : undefined;
    const vendor = onGround ? this.world.vendorAt(x, y) : undefined;
    const gallerist = onGround ? this.world.galleristAt(x, y) : undefined;
    const portal = onGround ? this.world.portalAt(x, y) : undefined;
    const hook = this.marching?.hookAt(x, y);
    const call = this.marching?.canCall(x) === true;
    this.touch.setInteractVisible(npc !== undefined || book !== undefined || vendor !== undefined || gallerist !== undefined || portal !== undefined || hook !== undefined || call);
    // On a phone its button says what it does here, in the order the press below picks.
    this.touch.setInteractLook(
      npc
        ? { label: 'Rozmowa', icon: 'hello' }
        : book
          ? { label: 'Czytaj', icon: 'check' }
          : vendor || gallerist
            ? { label: 'Sklep', icon: 'bag' }
            : hook
              ? { label: 'Powieś', icon: 'pin' }
              : call
                ? { label: 'Ruszamy', icon: 'help' }
                : portal
                  ? { label: 'Wejdź', icon: 'pin' }
                  : null,
    );
    // A scene waiting right here goes first.
    if (!this.controls.consume('interact') || this.world.sceneWaitsAt(x)) return;
    if (npc) {
      const topics = this.world.topicsOf(npc);
      if (topics.length > 1) this.app.onTopics(npc.characterId, topics);
      else this.app.onScenes(topics);
    }
    else if (book) this.app.onBook(book.bookId);
    else if (vendor) {
      this.bubble.clear();
      this.session.talkTo(vendor.type === 'cook' ? 'cook' : 'artist');
      if (vendor.type === 'cook') this.app.onCook();
      else this.app.onArtist();
    } else if (gallerist) {
      this.bubble.clear();
      this.app.onGallerist();
    }
    else if (hook) this.marching!.hang(hook);
    else if (call) {
      this.marching!.call();
      this.hud.toast('Ruszamy!', 1000);
    }
    else if (portal) this.usePortal(portal);
  }

  private usePortal({ targetPortalId }: PortalObject): void {
    for (const area of [this.level.main, ...this.level.hiddenRooms]) {
      const target = area.objects.find(({ id }) => id === targetPortalId);
      if (!target) continue;
      this.playSound('portal');
      this.transition(() => this.enter(area, target));
    }
  }

  private drawBackground(): void {
    const camera = this.view;
    const { width, height, scrollX, scrollY } = camera;
    this.background?.update(camera, scrollX, areaSize(this.world.area).height - height - scrollY);
    this.colorFilter?.update({ x: scrollX, y: scrollY, width, height }, this.world.zones, this.world.stains);
  }

  /** Keeps the view inside the area; a view larger than the area is centred and rests on its floor. */
  private fitCamera(): void {
    const camera = this.view;
    const { width, height } = areaSize(this.world.area);
    const viewWidth = Math.max(width, camera.width);
    const viewHeight = Math.max(height, camera.height);
    camera.setBounds(Math.floor((width - viewWidth) / 2), height - viewHeight, viewWidth, viewHeight);
    this.drawBackground();
  }
}

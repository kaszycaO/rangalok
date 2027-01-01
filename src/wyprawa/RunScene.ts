import Phaser from 'phaser';
import { mayFlash } from '../ui/calm';
import { MARKET, RUN_ELITES, WEAPONS } from '../config/expedition';
import { HEDGE_VAMPIRE, MATCH, TILE } from '../config/gameplay';
import type { SoundKey } from '../config/sounds';
import { animationKey } from '../core/assets';
import type { InputState } from '../core/input';
import { LateTap } from '../core/lateTap';
import { Pool, TeamScene, type TeamSceneData } from '../fale/TeamScene';
import type { ToastKind } from '../fale/teamHud';
import type { UiIcon } from '../fale/ui';
import { bossAnimations, vampireAnimations, vampireSheet } from '../fale/vampireLooks';
import type { Land, MarketNpc } from '../land/types';
import { landGrid } from '../land/validate';
import { CURSES, lootOf, WEAPON_FINDS } from '../sim/expedition/finds';
import { RUN_ELITE_NAMES } from '../sim/expedition/foes';
import { chestPrice, dropAt, nearest } from '../sim/expedition/loot';
import type { RunEvent } from '../sim/expedition/state';
import { REIGN_NAMES } from '../sim/expedition/throne';
import { WARDEN_NAMES, type WardenId } from '../sim/expedition/wardens';
import type { FoeView, Received, RunView, ShotView, TravellerView } from '../sim/expedition/wire';
import type { ServerClock } from '../sim/interpolation';
import { isBreathed, isGuarding, reaches } from '../sim/player';
import { Predictor } from '../sim/prediction';
import type { InteractLook, TouchControls } from '../ui/touchControls';
import { crumbs } from '../world/effects';
import { lootFrame, lootIcon } from './lootIcons';
import { Trail } from './trail';
import { chestLabel, dropLabel, gateLabel, eliteLabel, shieldLabel, NPC_SELLS, pressLabel, REFUSED, stallLabel, THRESHOLD_NEWS, type RunHud } from './RunHud';

export interface RunSceneData extends TeamSceneData {
  land: Land;
  hud: RunHud;
  /** One for the whole Wyprawa: the line does not change with the Kraina. */
  clock: ServerClock;
  /** What came last, so the scene opens on it. */
  first: Received;
  /** Interakcja at a stall of the Nocny targ. */
  openStall: (npc: MarketNpc) => void;
  onEvent: (event: RunEvent) => void;
}

const WARDEN_SPRITES: Record<WardenId, string> = {
  vladimir: 'boss-vladimir',
  masked: 'boss-trytytka-mask',
  granny: 'boss-granny',
  commander: 'boss-commander',
  collector: 'boss-collector',
  izabela: 'boss-izabela',
};
const CHEST_FRAMES = { small: 0, large: 2, cursed: 4, deposit: 6 } as const;
const STATUE_FRAMES = { idle: 0, awake: 1, beaten: 2 } as const;
/** Frames of run-bits for what the players throw; Ząbki are the garlic itself. */
const SHOT_FRAMES: Record<Exclude<ShotView['kind'], 'cloves'>, number> = { knife: 6, stake: 7, boomerang: 8, bomb: 9, spikes: 11 };
const QUALITY_TINTS = { common: 0xb9a6b4, rare: 0x4da3ff, epic: 0xff4f8b, legendary: 0xfdb51e } as const;
const CURSED = 0xa98bff;
/**
 * A cut of the Miecz as it is drawn: ms of the swing and until the blade is up again, its turns, from above down, and
 * where the hands are. All of it before her, `ahead` of her middle, so the blade never covers her.
 */
const SWING = { time: WEAPONS.sword.swing, rest: 260, held: -0.95, from: -1.5, to: 0.7, blade: 36, ahead: 12, up: 12 } as const;

type Mix = (a: number, b: number) => number;

interface SwordLook {
  id: number;
  /** Her hands. */
  x: number;
  y: number;
  left: boolean;
  angle: number;
  /** As many times its drawn length. */
  long: number;
}

/** What Interakcja does where she stands: the server's own order, see interact() in loot.ts. */
type Reach =
  | { kind: 'revive'; hold: number }
  | { kind: 'drop'; id: number }
  | { kind: 'chest'; id: number; price: number; enough: boolean }
  | { kind: 'gate'; id: number; voted: boolean }
  | { kind: 'statue' }
  | { kind: 'stall'; npc: MarketNpc };

/** A Kraina of a Wyprawa as the server tells it; every Kraina starts the scene anew (docs/Wyprawa-multiplayer.md). */
/** What shines at the Nocny targ, each in its colour. */
const NIGHT_LIGHTS: Record<string, number> = { diyas: 0xffa640, 'lantern-long': 0xffb347, 'lantern-pink': 0xff7fb0, 'lantern-teal': 0x66e0d0, 'lantern-row': 0xffc46b };

export class RunScene extends TeamScene<RunView> {
  private data_!: RunSceneData;
  private shots!: Pool<Phaser.GameObjects.Image>;
  private chests!: Pool<Phaser.GameObjects.Image>;
  private drops!: Pool<Phaser.GameObjects.Image>;
  private gates!: Pool<Phaser.GameObjects.Sprite>;
  private ghosts!: Pool<Phaser.GameObjects.Sprite>;
  private statue: Phaser.GameObjects.Image | null = null;
  private trail: Trail | null = null;
  private grey: Phaser.GameObjects.Rectangle[] = [];
  /** Life of each vampire in the last frame, and until when it blinks white from a blow. */
  private readonly blows = new Map<number, { life: number; until: number }>();
  /** The Miecz in the hands of whoever holds it, and when each last cut, by the clock of the scene. */
  private swords!: Pool<Phaser.GameObjects.Image>;
  private readonly cuts = new Map<number, number>();
  /** A tap of the Miecz a little too early, or in a Blok, cuts as soon as it can. */
  private readonly lateCut = new LateTap(250);
  protected declare hud: RunHud;

  constructor(input: InputState, touch: TouchControls) {
    super('wyprawa', input, touch);
  }

  init(data: RunSceneData): void {
    this.data_ = data;
    this.begin(data, data.hud, new Predictor(landGrid(data.land)), data.clock);
    this.statue = null;
    this.grey = [];
    this.blows.clear();
    this.cuts.clear();
  }

  create(): void {
    const { land, first } = this.data_;
    this.prepare(land);
    this.shots = new Pool(() => this.add.image(0, 0, 'run-bits').setDepth(3));
    this.chests = new Pool(() => this.add.image(0, 0, 'run-chest').setOrigin(0.5, 1).setDepth(0.5));
    this.drops = new Pool(() => this.add.image(0, 0, 'run-loot').setOrigin(0.5, 1).setDepth(2.5));
    this.gates = new Pool(() => this.add.sprite(0, 0, 'run-gate').setOrigin(0.5, 1).setDepth(0.4));
    this.ghosts = new Pool(() => this.add.sprite(0, 0, 'run-ghost').setDepth(3).setAlpha(0.8).play(animationKey('run-ghost', 'idle')));
    this.swords = new Pool(() => this.add.image(0, 0, 'run-sword').setOrigin(0.12, 0.5).setDepth(2.1));
    for (const object of land.objects) {
      if (object.type !== 'stall') continue;
      const key = `npc-${object.npc}`;
      const npc = this.add.sprite(object.x, object.y, key, 0).setOrigin(0.5, 1).setDepth(land.stage === 'market' ? 1.7 : 0.6);
      if (this.anims.exists(animationKey(key, 'idle'))) npc.play(animationKey(key, 'idle'));
    }
    if (land.stage === 'market') this.nightFalls(land);
    const { statue } = first.view;
    this.trail = statue ? new Trail(land, statue, this.add.graphics().setDepth(0.2)) : null;
    this.cameras.main.fadeIn(350, 43, 34, 53);
    this.receive(first);
  }

  /** The Nocny targ: a dark sky with stars, the place in the shade, and light around its lanterns and stalls. The players stay as bright as anywhere. */
  private nightFalls(land: Land): void {
    this.background?.tint(0x3a3c7c);
    const stars = this.add.graphics().setScrollFactor(0.04, 0).setDepth(-2.5);
    for (let at = 0; at < 90; at++) stars.fillStyle(0xfff1d6, at % 3 === 0 ? 0.9 : 0.5).fillRect((at * 97) % 1100, (at * 53) % 130, at % 7 === 0 ? 2 : 1, at % 7 === 0 ? 2 : 1);
    this.add.rectangle(0, 0, 4000, 2400, 0x120a34, 0.5).setOrigin(0).setScrollFactor(0).setDepth(1.6);
    const glow = this.add.graphics().setDepth(1.65).setBlendMode(Phaser.BlendModes.ADD);
    const shine = (x: number, y: number, color: number, sizes: readonly number[]): void => {
      for (const size of sizes) glow.fillStyle(color, 0.1).fillCircle(x, y, size);
    };
    for (const object of land.objects) {
      if (object.type === 'stall') shine(object.x, object.y - 22, 0xffb866, [50, 36, 22]);
      if (object.type !== 'decor') continue;
      const color = NIGHT_LIGHTS[object.decorId];
      if (color !== undefined) shine(object.x, object.y - (object.decorId === 'diyas' ? 5 : 12), color, object.decorId === 'lantern-row' ? [34, 24, 14] : [26, 18, 9]);
    }
  }

  protected breathScale(player: TravellerView): { far: number; wide: number } {
    return { far: player.breathReach, wide: 1 };
  }

  /** From RunMode, which reads every packet; those of another Kraina never come here. */
  receive(received: Received): void {
    const { view, me, events, ack } = received;
    this.snapshots.push(this.clock.arrived(performance.now(), view.frame), view);
    const mine = view.players[this.you];
    if (me && mine) this.predictor.reconcile(ack, me, 0, mine.state, []);
    for (const event of events) {
      this.announce(event);
      this.data_.onEvent(event);
    }
  }

  private announce(event: RunEvent): void {
    const say = (text: string, kind: ToastKind = 'plain', image?: UiIcon): void => this.hud.toast(text, kind, image);
    const mine = 'player' in event && event.player === this.you;
    const nick = 'player' in event ? this.nickOf(event.player) : '';
    this.hear(event, mine);
    switch (event.type) {
      case 'threshold':
        this.hud.shout('RANI WYSYŁA WIĘCEJ', THRESHOLD_NEWS[event.index] ?? '');
        return;
      case 'defeated':
        this.dying.set(event.id, 'defeated');
        return;
      case 'crumbled':
        for (const id of event.ids) this.dying.set(id, 'crumbled');
        return;
      case 'armour': {
        const sprite = this.vampires.get(event.id);
        if (sprite) crumbs(this, sprite.x, sprite.y - sprite.displayHeight / 2);
        return;
      }
      case 'taken': {
        const { name, short } = lootOf(event.loot);
        if (mine) this.hud.found(event.loot, event.curse);
        else say(`${nick}: ${name}`, 'plain', 'bag');
        if (mine && event.curse) say(`Klątwa: ${CURSES[event.curse].name}`, 'bad');
        else if (mine) say(`${name}: ${short}`, 'good');
        return;
      }
      case 'opened':
        if (mine && event.brushes > 0) say(`Depozyt: +${event.brushes}`, 'good', 'brush');
        return;
      case 'refused':
        if (mine) say(REFUSED[event.reason], 'bad');
        return;
      case 'woken':
        {
          const names = event.wardens.map((id) => WARDEN_NAMES[id]);
          if (names.length > 1) this.hud.shout('POSĄG SIĘ BUDZI', names.length === 2 ? 'Dwoje Strażników' : `Strażnicy: ${names.length}`, names.join(' i '));
          else this.hud.shout('POSĄG SIĘ BUDZI', names[0] ?? '');
        }
        return;
      case 'beaten':
        say(`${WARDEN_NAMES[event.warden]}: po walce!`, 'good', 'crown');
        return;
      case 'reign':
        this.hud.shout('RANI IZABELA', REIGN_NAMES[event.phase] ?? '');
        return;
      case 'gates':
        say(event.kinds.length > 1 ? 'Bramy otwarte. Wybierzcie, dokąd idziecie.' : 'Brama otwarta.', 'info', 'pin');
        return;
      case 'robbed':
        say(mine ? `Poborca zabrał ci ${event.brushes} Pędzli!` : `Poborca okradł: ${nick}`, 'bad', 'brush');
        return;
      case 'repaid':
        if (mine) say(`Pędzle wracają: +${event.brushes}`, 'good', 'brush');
        return;
      case 'blocked':
        say('Wianek cię osłonił', 'info');
        return;
      case 'used':
        if (event.weapon === 'sword') this.cuts.set(event.player, this.time.now);
        return;
      case 'parried': {
        const sprite = this.figures[event.player]?.sprite;
        if (sprite?.visible) this.ring(sprite.x, sprite.y - 14, 24, 0xffe08a);
        return;
      }
      case 'plated':
        say('Czosnkowy pancerz przyjął trafienie', 'info');
        return;
      case 'downed':
        if (mine) say('Powalona! Czekaj na pomoc.', 'bad', 'help');
        else say(`${nick} potrzebuje wskrzeszenia!`, 'bad', 'help');
        return;
      case 'revived':
        if (mine) say('Wskrzeszona!', 'good', 'heart');
        else say(`${nick} wraca do gry${event.by.includes(this.you) ? ' · dzięki tobie!' : ''}`, 'good', 'heart');
        return;
      case 'onion':
        if (mine) say('Cebula! Zaraz wstaniesz.', 'good', 'onion');
        return;
      case 'signal':
        this.mark(event);
        return;
      case 'line':
        this.bossLine(event.id, event.text);
        return;
      case 'away':
        if (!mine) say(`${nick}: chwilowo poza grą, czekamy`, 'info');
        return;
      case 'back':
        if (!mine) say(`${nick} wraca!`, 'good');
        return;
      case 'gone':
        if (!mine) say(`${nick} opuszcza Wyprawę`, 'plain');
        return;
      case 'joined':
        if (!mine) say(`${nick} dołącza do Wyprawy!`, 'good');
        else if (event.finds > 0) say(`Grasz! Znaleziska na start: ${event.finds}`, 'good');
        return;
      case 'burst':
        this.ring(event.x, event.y, event.radius, 0xffa53d);
        return;
      case 'fire':
        this.ring(event.x, event.y, event.radius, 0xff5a1f);
        return;
      case 'finale':
        this.ring(event.x, event.y, event.radius, 0xff4f8b);
        return;
      case 'shoved':
        this.ring(event.x, event.y, event.radius, 0xffe08a);
        return;
      case 'slammed':
        this.ring(event.x, event.y, 40, 0xc9b8a0);
        if (this.onScreen(event.x, event.y, 40)) this.shake(160, 0.006);
        return;
      case 'chain':
        this.chain(event.points);
        return;
      default:
    }
  }

  private hear(event: RunEvent, mine: boolean): void {
    const play = (key: SoundKey): void => this.playEffect(key);
    switch (event.type) {
      case 'over':
        play(event.won ? 'finish' : 'gameOver');
        return;
      case 'threshold':
      case 'woken':
      case 'reign':
        play('laugh');
        return;
      case 'armour':
        play('crack');
        return;
      case 'thrown':
      case 'burst':
      case 'finale':
        play('bloom');
        return;
      case 'shoved':
      case 'slammed':
      case 'stamped':
        play('slam');
        return;
      case 'beaten':
        play('finish');
        return;
      case 'gates':
        play('bloom');
        return;
      case 'chain':
        play('light');
        return;
      case 'signal':
        if (mine || !this.data_.settings.mutePings) play('page');
        return;
      default:
    }
    if (!('player' in event)) return;
    // Her own moves sound at once, from her buttons; the server sends the others' only when they are near.
    switch (event.type) {
      case 'jump':
      case 'boost':
        play('jump');
        return;
      case 'stomp':
        play('stomp');
        return;
      case 'dash':
        play('dash');
        return;
      case 'used':
        play(isBreathed(event.weapon) || event.weapon === 'censer' ? 'breath' : 'crunch');
        return;
      case 'opened':
        play(event.brushes > 0 ? 'brush' : 'crack');
        return;
      case 'taken':
        if (mine) play(event.curse ? 'laugh' : 'bloom');
        return;
      case 'bought':
        play('brush');
        return;
      case 'refused':
        play('slam');
        return;
      case 'hurt':
        play('bite');
        this.shake(120, 0.004);
        return;
      case 'blocked':
      case 'plated':
        play('checkpoint');
        return;
      case 'parried':
        play('crack');
        return;
      case 'healed':
        play('light');
        return;
      case 'downed':
      case 'fell':
        play('fall');
        return;
      case 'revived':
      case 'up':
        play('checkpoint');
        return;
      case 'onion':
        if (mine) play('onion');
        return;
      case 'vote':
        play('button');
        return;
      case 'vanished':
      case 'appeared':
        play('portal');
        return;
      default:
    }
  }

  private chain(points: readonly [number, number][]): void {
    const line = this.add.graphics().setDepth(4);
    line.lineStyle(2, 0xffe08a, 1).beginPath();
    points.forEach(([x, y], at) => (at === 0 ? line.moveTo(x, y) : line.lineTo(x, y)));
    line.strokePath();
    for (const [x, y] of points) line.fillStyle(0xfff6c0, 1).fillCircle(x, y, 3);
    this.tweens.add({ targets: line, alpha: 0, duration: 260, onComplete: () => line.destroy() });
  }

  update(_time: number, delta: number): void {
    const view = this.snapshots.latest;
    if (!view) return;
    const reach = this.reach(view);
    if (this.controls.consume('interact') && reach?.kind === 'stall') this.data_.openStall(reach.npc);
    this.stepInputs(delta, view.phase !== 'play', (moved) => {
      if (moved.used && !isBreathed(moved.used)) this.playEffect(moved.used === 'censer' ? 'breath' : 'crunch');
      if (moved.used === 'sword') {
        this.cuts.set(this.you, this.time.now);
        this.lateCut.clear();
      }
      if (moved.swapped || moved.guarded) this.playEffect('button');
    });
    this.predictor.settle(delta);
    this.showButtons(view, reach);
    this.draw(view, reach, delta);
    this.moveBackground();
  }

  protected override attackPressed(pressed: boolean): boolean {
    const arms = this.predictor.character?.arms;
    const waiting = arms !== undefined && arms.slots[arms.active] === 'sword' && (arms.waits[arms.active] > 0 || isGuarding(arms));
    return this.lateCut.step(pressed, waiting, MATCH.stepMs);
  }

  /** What Interakcja does here and now. */
  private reach(view: RunView): Reach | null {
    const own = this.predictor.character;
    if (!own || own.state !== 'standing' || view.phase !== 'play') return null;
    const feet = own.mover.body;
    const fallen = view.players.find((player, index) => index !== this.you && player.state === 'downed' && player.away === 0 && reaches(feet, player));
    if (fallen) return { kind: 'revive', hold: fallen.revive };
    const drop = dropAt(feet, view.drops, view.gates);
    if (drop) return { kind: 'drop', id: drop.id };
    const chest = nearest(feet, view.chests.filter(({ opened }) => !opened));
    if (chest) {
      const price = chestPrice(chest, view.mine.dear);
      return { kind: 'chest', id: chest.id, price, enough: view.mine.brushes >= price };
    }
    const gate = nearest(feet, view.gates);
    if (gate) return { kind: 'gate', id: gate.id, voted: view.mine.vote === gate.id };
    if (view.statue?.state === 'idle' && nearest(feet, [view.statue])) return { kind: 'statue' };
    for (const object of this.data_.land.objects) {
      if (object.type === 'stall' && Math.abs(object.x - feet.x) <= MARKET.reach && Math.abs(object.y - feet.y) <= TILE) return { kind: 'stall', npc: object.npc };
    }
    return null;
  }

  private showButtons(view: RunView, reach: Reach | null): void {
    const own = this.predictor.character;
    const arms = own?.arms;
    if (!own || !arms) return;
    const wait = arms.waits[arms.active];
    const ready = own.state === 'standing' && (arms.slots[arms.active] === 'spikes' || (arms.slots[arms.active] !== null && arms.blockedLeft === 0 && !arms.disarmed));
    this.touch.setBreath(ready, Math.min(1, wait / Math.max(1, arms.cooldowns[arms.active])));
    const weapon = arms.slots[arms.active];
    this.touch.setAttackIcon(weapon, () => lootIcon(weapon ?? 'breath', 2));
    this.touch.setDashVisible(own.mover.canDash);
    const other = arms.slots[arms.active === 0 ? 1 : 0];
    this.touch.setActionVisible('swap', other !== null);
    if (other) this.touch.setSwapLabel(other === 'spikes' ? 'Kołki' : WEAPON_FINDS[other].name.split(' ')[0]!);
    this.touch.setActionVisible('vanish', (view.mine.finds.vanish ?? 0) > 0);
    this.touch.setVanishWait(view.mine.vanish === 0 && view.mine.vanishWait > 0 ? view.mine.vanishWait : null);
    this.touch.setActionVisible('block', weapon === 'sword');
    this.touch.setBlockWait(arms.guardWait > 0 && !isGuarding(arms) ? arms.guardWait / 1000 : null);
    this.touch.setInteractLook(this.lookOf(reach));
  }

  private lookOf(reach: Reach | null): InteractLook | null {
    switch (reach?.kind) {
      case 'revive':
        return { label: 'Wskrześ', icon: 'help', hold: reach.hold, revive: true };
      case 'drop':
        return { label: 'Weź', icon: 'bag' };
      case 'chest':
        return { label: reach.price === 0 ? 'Otwórz' : `Otwórz ${reach.price}`, icon: 'brush' };
      case 'gate':
        return { label: reach.voted ? 'Cofnij' : 'Gotowe', icon: 'check' };
      case 'statue':
        return { label: 'Obudź', icon: 'vampire' };
      case 'stall':
        return { label: 'Kup', icon: 'bag' };
      default:
        return null;
    }
  }

  private draw(latest: RunView, reach: Reach | null, delta: number): void {
    const moment = this.snapshots.around(this.renderTime());
    if (!moment) return;
    this.hud.beginWorld();
    const { from, to, part } = moment;
    const mix: Mix = (a, b) => a + (b - a) * part;
    this.beams.clear();
    this.bars.clear();
    this.arrows.clear();
    this.effects.clear();
    this.drawPlayers(latest, from, to, mix);
    this.drawPowers(latest);
    this.drawFoes(from.foes, to.foes, mix);
    this.drawThreats(from.threats, to.threats, mix);
    this.drawShots(from.shots, to.shots, latest.players, mix);
    this.drawPuddles(to);
    this.drawGrey(latest);
    this.drawRevives(latest);
    this.follow(latest);
    this.drawThings(latest, reach);
    const own = this.predictor.character;
    if (own?.state === 'standing' && latest.statue?.state === 'idle') this.trail?.draw(own.mover.body, this.time.now, delta);
    else this.trail?.hide();
    this.drawMarks();
    this.drawFallen(latest);
    this.drawLabels(latest);
    this.hud.endWorld();
    this.hud.render({ view: latest, you: this.you, land: this.data_.land, watching: this.watching, arms: this.predictor.character?.arms ?? null, canDash: Boolean(this.predictor.character?.mover.canDash) }, delta);
  }

  /** Osłona, the smoke of a Kadzidło, fire for breath, Duże stopy and Duch Dadi, on those who have them. */
  private drawPowers(view: RunView): void {
    const swords: SwordLook[] = [];
    const ghosts: { id: number; x: number; y: number; flip: boolean }[] = [];
    view.players.forEach((player, index) => {
      const sprite = this.figures[index]?.sprite;
      if (!sprite || player.state !== 'standing' || player.away > 0) return;
      const { x, y } = sprite;
      const own = index === this.you ? this.predictor.character?.arms : null;
      const flaming = own ? own.slots[own.active] === 'torch' : player.flaming;
      this.figures[index]!.cloud.setTint(flaming ? 0xff7a2a : 0xffffff);
      if (player.feet > 1) {
        const width = 5 + 4 * player.feet;
        for (const side of [-1, 1]) {
          this.effects.fillStyle(0x1b0b1e, 1).fillRect(x + side * (width / 2) - width / 2 - 1, y - 6, width + 2, 6);
          this.effects.fillStyle(0xc2203c, 1).fillRect(x + side * (width / 2) - width / 2, y - 5, width - 1, 4);
          this.effects.fillStyle(0xffc233, 1).fillRect(x + side * (width / 2) - width / 2, y - 2, width - 1, 1);
        }
      }
      if (own ? own.slots[own.active] === 'sword' : player.sword) swords.push(this.swordLook(index, sprite, player.breathReach, own ? isGuarding(own) : player.guarding));
      if (player.smoking) {
        this.effects.fillStyle(0xd8d0e8, 0.16).fillCircle(x, y - 14, player.smoke);
        for (let puff = 0; puff < 7; puff++) {
          const angle = this.time.now / 700 + (puff * Math.PI * 2) / 7;
          this.effects.fillStyle(0xf0e8ff, 0.28).fillCircle(x + Math.cos(angle) * player.smoke * 0.75, y - 14 + Math.sin(angle) * player.smoke * 0.75, 7);
        }
      }
      if (player.shielded) this.effects.lineStyle(1, 0x8fe0b0, 0.5 + 0.2 * Math.sin(this.time.now / 250)).strokeCircle(x, y - 15, 20);
      for (let ghost = 0; ghost < Math.min(3, player.ghosts); ghost++) {
        const side = sprite.flipX ? 1 : -1;
        ghosts.push({ id: index * 10 + ghost, x: x + side * (18 + ghost * 14), y: y - 38 + Math.sin(this.time.now / 300 + ghost) * 3, flip: sprite.flipX });
      }
    });
    this.swords.show(swords, (image, { id, x, y, left, angle, long }) => image.setDepth(id === this.you ? 2.45 : 2.1).setPosition(x, y).setScale(long, left ? -1 : 1).setRotation(left ? Math.PI - angle : angle));
    this.ghosts.show(ghosts, (image, { x, y, flip }) => image.setPosition(x, y).setFlipX(flip));
  }

  /** Held out before her, in a cut with the arc it leaves, or upright in a Blok. */
  private swordLook(id: number, { x, y, flipX }: Phaser.GameObjects.Sprite, reach: number, guarding: boolean): SwordLook {
    const side = flipX ? -1 : 1;
    const turned = (angle: number): number => (flipX ? Math.PI - angle : angle);
    if (guarding) {
      const pulse = 0.75 + 0.25 * Math.sin(this.time.now / 40);
      this.effects.fillStyle(0xffffff, 0.3).fillCircle(x, y - 14, 19);
      this.effects.lineStyle(2, 0xffffff, pulse).strokeCircle(x, y - 14, 19);
      return { id, x: x + side * 14, y: y - 5, left: flipX, angle: -Math.PI / 2, long: 0.8 };
    }
    const hand = { x: x + side * SWING.ahead, y: y - SWING.up };
    const since = this.time.now - (this.cuts.get(id) ?? -Infinity);
    if (since >= SWING.rest) return { id, ...hand, left: flipX, angle: SWING.held, long: 0.7 };
    const part = Math.min(1, since / SWING.time);
    const angle = SWING.from + (SWING.to - SWING.from) * part;
    // As far as it cuts: 6 before her middle and the whole reach, see ahead() in weapons.ts.
    const far = 6 + WEAPONS.sword.reach * reach - SWING.ahead;
    const fade = 1 - Math.max(0, since - SWING.time) / (SWING.rest - SWING.time);
    for (const [back, alpha] of [[0, 0.5], [5, 0.3], [10, 0.15]] as const) {
      this.effects.lineStyle(4, 0xfff1d6, alpha * fade).beginPath();
      this.effects.arc(hand.x, hand.y, Math.max(8, far - back), turned(SWING.from), turned(angle), flipX).strokePath();
    }
    return { id, ...hand, left: flipX, angle, long: far / SWING.blade };
  }

  private drawFoes(from: readonly FoeView[], to: readonly FoeView[], mix: Mix): void {
    const seen = new Set<number>();
    const earlier = new Map(from.map((foe) => [foe.id, foe]));
    const now = this.time.now;
    for (const foe of to) {
      seen.add(foe.id);
      const before = earlier.get(foe.id) ?? foe;
      const key = foe.warden ? WARDEN_SPRITES[foe.warden] : foe.type === 'boss' ? 'vampire' : vampireSheet(foe.type);
      let sprite = this.vampires.get(foe.id);
      if (!sprite) {
        sprite = this.add.sprite(0, 0, key).setOrigin(0.5, 1).setDepth(foe.warden ? 1.2 : 1);
        if (foe.elites.includes('giant')) sprite.setScale(RUN_ELITES.giant.size);
        this.vampires.set(foe.id, sprite);
        if (foe.emerging && this.onScreen(foe.x, foe.y, 32)) this.playEffect('spawn');
      }
      const x = mix(before.x, foe.x);
      const y = mix(before.y, foe.y);
      const height = sprite.displayHeight;
      sprite.setPosition(x, y).setFlipX(foe.facing < 0);
      this.crouch(sprite, foe.elites.includes('giant') ? RUN_ELITES.giant.size : 1, foe.landing !== null && !foe.bat && foe.move !== 'fly');
      if (foe.landing) this.drawLanding(foe.landing.x, foe.landing.y, foe.warden !== null);
      const blow = this.blows.get(foe.id);
      const until = blow && foe.life < blow.life ? now + 70 : (blow?.until ?? 0);
      this.blows.set(foe.id, { life: foe.life, until });
      const away = foe.move === 'bat' || foe.move === 'fly' || foe.bat;
      const alpha = foe.emerging ? 0.4 : foe.hidden ? Math.max(HEDGE_VAMPIRE.alpha, 0.12) : away ? 0.5 : 1;
      sprite.setAlpha(foe.shaken && Math.floor(now / 90) % 2 === 0 ? alpha * 0.35 : alpha);
      if (until > now && mayFlash()) sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      else sprite.setTintMode(Phaser.TintModes.MULTIPLY).setTint(foe.slowed ? 0x9ac4ff : foe.type === 'waterVampire' ? 0x6fa8c8 : foe.elites.includes('grey') ? 0x9a9a9a : 0xffffff);
      this.drawTroubles(foe, x, y, height);
      if (foe.elites.length > 0 && this.onScreen(x, y, 24)) {
        const at = this.toScreen(x, y - height - 8);
        this.hud.tag(`elite-${foe.id}`, at.x, at.y, foe.elites.join(), () => eliteLabel(foe.elites.map((id) => RUN_ELITE_NAMES[id]).join(' · ')), 'foe');
        if (foe.elites.includes('grey')) this.effects.lineStyle(1, 0xc8c8c8, 0.5).strokeCircle(x, y - height / 2, RUN_ELITES.grey.reach);
      }
      if (foe.shielded && this.onScreen(x, y, 24)) {
        // Nobody on his ledge: a shell nothing gets through, and how to break it.
        this.beams.fillStyle(0x8fe8f0, 0.12 + 0.06 * Math.sin(now / 200)).fillEllipse(x, y - height / 2, height * 1.3, height * 1.35);
        this.beams.lineStyle(2, 0x8fe8f0, 0.9).strokeEllipse(x, y - height / 2, height * 1.3, height * 1.35);
        const at = this.toScreen(x, y - height - 18);
        this.hud.tag(`shield-${foe.id}`, at.x, at.y, 'shield', () => shieldLabel());
      }
      // A Strażnik carries his armour in his own picture.
      if (foe.armoured && foe.type !== 'guardVampire') this.beams.lineStyle(2, 0xc9d3e6, 0.9).strokeRect(x - sprite.displayWidth * 0.3, y - height, sprite.displayWidth * 0.6, height);
      if (foe.warden && foe.move) {
        const names = bossAnimations(foe.move);
        // The Komendant without his armour.
        const bare = foe.warden === 'commander' && foe.plate === 0 ? names.map((name) => `bare-${name}`) : [];
        // Back onto its ledge as a bat: a Wampir's bat for those whose sheet has none.
        const animation = foe.bat ? (this.animationOf(key, ['bat']) ?? this.animationOf('vampire', ['bat'])) : this.animationOf(key, [...bare, ...names]);
        if (animation) sprite.play(animation, true);
        this.warn(foe.id, foe.move, x, y - height - 2);
        if (!this.onScreen(x, y - height / 2, 8)) this.edgeArrow(x, y - height / 2, '#ff4f6d');
        continue;
      }
      if (foe.life < 100) this.drawLife(x, y - height - 5, foe.life / 100);
      const animation = foe.type === 'boss' ? undefined : this.animationOf(key, vampireAnimations({ type: foe.type, bat: foe.bat, warning: foe.warning, bare: !foe.armoured }));
      if (animation) sprite.play(animation, true);
      if (foe.light !== null) this.drawLight(x, y, foe.facing, mix(before.light ?? foe.light, foe.light));
    }
    for (const id of this.blows.keys()) if (!seen.has(id)) this.blows.delete(id);
    this.dropVampires(seen);
    this.drawLines((id) => this.vampires.get(id));
  }

  /** Zaczadzenie rises in green, Krwawienie drips, Podpalenie burns higher with every stack, stars turn over a stunned one. */
  private drawTroubles(foe: FoeView, x: number, y: number, height: number): void {
    const step = (this.time.now / 600 + foe.id * 0.37) % 1;
    if (foe.reeking) {
      for (const [dx, late] of [[-6, 0], [2, 0.4], [7, 0.7]] as const) {
        const rise = (step + late) % 1;
        this.bars.fillStyle(0x9ad04a, 0.8 * (1 - rise)).fillRect(x + dx, y - height * 0.6 - rise * 18, 3, 3);
      }
    }
    for (let flame = 0; flame < Math.min(5, Math.ceil(foe.burning / 2)); flame++) {
      const rise = (step * 2 + flame * 0.37) % 1;
      const at = x + (flame - Math.min(5, Math.ceil(foe.burning / 2)) / 2 + 0.5) * 6;
      this.bars.fillStyle(0xff5a1f, 0.9 * (1 - rise)).fillRect(at - 2, y - 6 - rise * height * 0.7, 4, 5);
      this.bars.fillStyle(0xffd34d, 0.9 * (1 - rise)).fillRect(at - 1, y - 4 - rise * height * 0.7, 2, 3);
    }
    if (foe.stunned) {
      for (let star = 0; star < 3; star++) {
        const angle = this.time.now / 160 + (star * Math.PI * 2) / 3;
        this.bars.fillStyle(0xffe08a, 1).fillRect(x + Math.cos(angle) * 9 - 1, y - height - 11 + Math.sin(angle) * 3 - 1, 3, 3);
      }
    }
    if (foe.bleeding) {
      for (const [dx, late] of [[-4, 0.2], [4, 0.6]] as const) {
        const fall = (step + late) % 1;
        this.bars.fillStyle(0xe0122f, 0.9 * (1 - fall)).fillRect(x + dx, y - height * 0.5 + fall * height * 0.45, 2, 3);
      }
    }
  }

  private drawLife(x: number, y: number, part: number): void {
    const width = 20;
    this.bars.fillStyle(0x160a14, 0.85).fillRect(x - width / 2 - 1, y - 1, width + 2, 4);
    this.bars.fillStyle(0xff4f6d, 1).fillRect(x - width / 2, y, Math.max(1, width * part), 2);
  }

  private drawShots(from: readonly ShotView[], to: readonly ShotView[], players: readonly TravellerView[], mix: Mix): void {
    const earlier = new Map(from.map((shot) => [shot.id, shot]));
    this.shots.show(to, (image, shot) => {
      const before = earlier.get(shot.id) ?? shot;
      const garlic = shot.kind === 'cloves';
      if (garlic) image.setTexture('garlic');
      else image.setTexture('run-bits', SHOT_FRAMES[shot.kind as keyof typeof SHOT_FRAMES]);
      image.setPosition(mix(before.x, shot.x), mix(before.y, shot.y));
      image.setScale(garlic ? 0.45 : shot.kind === 'spikes' ? (players[shot.owner]?.feet ?? 1) : 1, garlic ? 0.45 : 1);
      if (shot.kind === 'spikes') image.setRotation(0);
      else if (shot.kind === 'knife' || shot.kind === 'stake') {
        if (shot.x !== before.x) image.setFlipX(shot.x < before.x);
      } else image.setRotation(this.time.now / (shot.kind === 'boomerang' ? 60 : 110));
    });
  }

  private drawPuddles(view: RunView): void {
    for (const { kind, x, y, width, height } of view.puddles) {
      if (!this.onScreen(x, y, width)) continue;
      if (kind === 'paste') {
        this.effects.fillStyle(0x8fc24a, 0.75).fillRect(x - width / 2, y - 4, width, 4);
        this.effects.fillStyle(0xd8f0a0, 0.9).fillRect(x - width / 2 + 3, y - 5, width - 10, 2);
      } else if (kind === 'cloud') {
        for (const [dx, dy, size] of [[-0.25, 0.4, 0.55], [0.25, 0.4, 0.55], [0, 0.65, 0.6]] as const) {
          this.effects.fillStyle(0xe8d0a0, 0.28).fillEllipse(x + dx * width, y - dy * height, width * size, height * size);
        }
      } else {
        // The stain of a Wybuchowy: it blinks before it goes off.
        this.effects.fillStyle(0xff5a2a, 0.3 + 0.25 * Math.sin(this.time.now / 50)).fillEllipse(x, y - height / 2, width, height);
      }
    }
  }

  /** Szarość of the Sala Tronowa, from both sides. */
  private drawGrey({ grey }: RunView): void {
    if (!grey) return;
    const width = this.data_.land.terrain[0]!.length * TILE;
    const height = this.data_.land.terrain.length * TILE;
    if (this.grey.length === 0) this.grey = [0, 1].map((side) => this.add.rectangle(side * width, 0, 1, height, 0x8a8a92, 0.55).setOrigin(side, 0).setDepth(4));
    this.grey[0]!.setSize(Math.max(1, grey.left), height).setVisible(grey.left > 0);
    this.grey[1]!.setPosition(width - grey.right, 0).setOrigin(0, 0).setSize(Math.max(1, grey.right), height).setVisible(grey.right > 0);
  }

  /** Skrzynki, finds on the ground, the Posąg and the Bramy, with their words over them. */
  private drawThings(view: RunView, reach: Reach | null): void {
    const { mine } = view;
    const tag = (id: string, x: number, y: number, key: string, build: () => HTMLElement): void => {
      if (!this.onScreen(x, y, 24)) return;
      const at = this.toScreen(x, y);
      this.hud.tag(id, at.x, at.y, key, build);
    };
    this.chests.show(view.chests, (image, { kind, x, y, opened }) => image.setPosition(x, y).setFrame(CHEST_FRAMES[kind] + (opened ? 1 : 0)).setAlpha(opened ? 0.6 : 1));
    for (const chest of view.chests) {
      if (chest.opened) continue;
      const price = chestPrice(chest, mine.dear);
      const here = reach?.kind === 'chest' && reach.id === chest.id;
      const enough = mine.brushes >= price;
      tag(`chest-${chest.id}`, chest.x, chest.y - (here ? 40 : chest.kind === 'small' ? 20 : 26), `${price}-${here}-${enough}`, () => chestLabel(chest.kind, price, here, enough));
    }
    this.drops.show(view.drops, (image, { id, loot, x, y }) => image.setPosition(x, y - 3 + Math.sin(this.time.now / 300 + id) * 2).setFrame(lootFrame(loot)));
    for (const drop of view.drops) {
      const color = drop.curse ? CURSED : QUALITY_TINTS[lootOf(drop.loot).quality];
      this.effects.fillStyle(color, 0.35 + 0.15 * Math.sin(this.time.now / 250)).fillEllipse(drop.x, drop.y - 1, 26, 7);
      const here = reach?.kind === 'drop' && reach.id === drop.id;
      tag(`drop-${drop.id}`, drop.x, drop.y - (here ? 40 : 24), `${here}`, () => dropLabel(drop.loot, drop.curse, here));
    }
    this.gates.show(view.gates, (sprite, { kind, x, y }) => sprite.setPosition(x, y).play(animationKey('run-gate', kind), true));
    for (const gate of view.gates) {
      const here = reach?.kind === 'gate' && reach.id === gate.id;
      const voted = mine.vote === gate.id;
      tag(`gate-${gate.id}`, gate.x, gate.y - 68, `${gate.votes}/${view.voters}-${here}-${voted}`, () => gateLabel(gate.kind, gate.votes, view.voters, here, voted));
    }
    // The way to the Bramy, once they are open and out of sight.
    const gate = view.gates[0];
    if (gate && view.gates.every(({ x, y }) => !this.onScreen(x, y - 32))) this.edgeArrow(gate.x, gate.y - 32, '#fdb51e');
    if (view.statue) {
      const { x, y, state } = view.statue;
      this.statue ??= this.add.image(x, y, 'run-statue').setOrigin(0.5, 1).setDepth(0.3);
      this.statue.setFrame(STATUE_FRAMES[state]);
      if (state === 'idle') tag('statue', x, y - 68, String(reach?.kind === 'statue'), () => (reach?.kind === 'statue' ? pressLabel('Obudź Strażnika Krainy') : stallLabel('Posąg')));
    }
    for (const object of this.data_.land.objects) {
      if (object.type !== 'stall') continue;
      const here = reach?.kind === 'stall' && reach.npc === object.npc;
      const { name, what } = NPC_SELLS[object.npc];
      tag(`stall-${object.id}`, object.x, object.y - 38, String(here), () => (here ? pressLabel(`${name}: ${what}`) : stallLabel(name)));
    }
  }
}


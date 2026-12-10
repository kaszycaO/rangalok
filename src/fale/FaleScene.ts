import Phaser from 'phaser';
import { HEDGE_VAMPIRE, LIGHT_VAMPIRE, MATCH, TILE } from '../config/gameplay';
import { animationKey } from '../core/assets';
import type { InputState } from '../core/input';
import type { TouchControls } from '../ui/touchControls';
import type { District } from '../district/types';
import { blockTile, greyBlocks } from '../district/zones';
import { OBJECTS } from '../level/objects';
import { TERRAIN_FRAMES, terrainFrame } from '../level/terrain';
import { SnapshotBuffer } from '../sim/interpolation';
import type { MatchEvent } from '../sim/match';
import type { PlayerInput } from '../sim/player';
import { Predictor } from '../sim/prediction';
import type { MatchView, PlayerView, ServerMessage, VampireView } from '../sim/protocol';
import type { FaleConnection, FaleMessage } from './connection';
import { PLAYER_COLORS } from './screens';

/** How far in the past the others are drawn, so there are always two snapshots to draw between. */
const INTERPOLATION = 100;
const DOWNED_TINT = 0x8a8a8a;
const FONT = { fontFamily: '"Jersey 10"', fontSize: '16px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 };
/** At most this many steps of her own in one drawn frame, after a stall. */
const MOST_STEPS = 5;

const PHASE_NAMES = { countdown: 'Za chwilę', break: 'Przerwa', wave: 'Fala', over: 'Koniec meczu' } as const;

export interface FaleSceneData {
  connection: FaleConnection;
  welcome: Extract<ServerMessage, { type: 'welcome' }>;
  district: District;
  /** Events the page shows around the game, e.g. the end of the match. */
  onEvent: (event: MatchEvent, view: MatchView) => void;
}

interface Figure {
  sprite: Phaser.GameObjects.Sprite;
  cloud: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  ring: Phaser.GameObjects.Ellipse;
}

/**
 * A Mecz of Fale as the server tells it (§11.1): her own Postać moves at once with her buttons and is corrected
 * by the server's word; the others and the vampires are drawn a little in the past, between two snapshots.
 */
export class FaleScene extends Phaser.Scene {
  private readonly controls: InputState;
  private readonly touch: TouchControls;
  private data_!: FaleSceneData;
  private you = 0;
  private predictor!: Predictor;
  private readonly snapshots = new SnapshotBuffer<MatchView>();
  private frame = 0;
  private behind = 0;
  private stopListening: (() => void) | null = null;
  private figures: Figure[] = [];
  private readonly vampires = new Map<number, Phaser.GameObjects.Sprite>();
  private readonly blocks = new Map<string, Phaser.GameObjects.Image>();
  private readonly folders: Phaser.GameObjects.Image[] = [];
  private beams!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private bannerLeft = 0;
  /** The last Fala beaten, when the match is over. */
  private result: Extract<MatchEvent, { type: 'over' }> | null = null;

  constructor(input: InputState, touch: TouchControls) {
    super('fale');
    this.controls = input;
    this.touch = touch;
  }

  init(data: FaleSceneData): void {
    this.data_ = data;
    this.you = data.welcome.you;
    this.predictor = new Predictor(data.district);
    this.snapshots.clear();
    this.frame = 0;
    this.behind = 0;
    this.result = null;
    this.figures = [];
    this.vampires.clear();
    this.blocks.clear();
    this.folders.length = 0;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#2b2235');
    this.drawDistrict(this.data_.district);
    this.beams = this.add.graphics().setDepth(1);
    this.hud = this.add.text(6, 4, '', FONT).setScrollFactor(0).setDepth(10);
    this.banner = this.add.text(0, 0, '', { ...FONT, fontSize: '24px' }).setScrollFactor(0).setDepth(10).setOrigin(0.5);
    this.stopListening = this.data_.connection.listen((message) => this.receive(message));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stopListening?.();
      this.stopListening = null;
    });
  }

  private receive(message: FaleMessage): void {
    if (message.type !== 'snapshot') return;
    const { view } = message;
    this.snapshots.push(performance.now(), view);
    const me = view.players[this.you];
    if (message.me && me) this.predictor.reconcile(message.ack, message.me, me.garlic, me.state, view.broken);
    for (const event of message.events) {
      this.announce(event);
      this.data_.onEvent(event, view);
    }
  }

  private drawDistrict(district: District): void {
    const { terrain } = district;
    const map = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: terrain[0]!.length, height: terrain.length });
    const tiles = map.addTilesetImage('terrain', 'terrain', TILE, TILE, 0, 0)!;
    const layer = map.createBlankLayer('terrain', tiles)!;
    terrain.forEach((row, r) =>
      [...row].forEach((cell, c) => {
        if (cell === '#') layer.putTileAt(terrainFrame(district, c, r) % TERRAIN_FRAMES, c, r);
      }),
    );
    for (const block of greyBlocks(district)) {
      const [column, row] = blockTile(block);
      this.blocks.set(block.id, this.add.image((column + 0.5) * TILE, (row + 0.5) * TILE, 'grey-block'));
    }
    this.cameras.main.setBounds(0, 0, terrain[0]!.length * TILE, terrain.length * TILE);
  }

  /** Short news across the screen. */
  private announce(event: MatchEvent): void {
    const say = (text: string): void => {
      this.banner.setText(text);
      this.bannerLeft = 2000;
    };
    if (event.type === 'phase' && event.phase === 'wave') say(`Fala ${event.wave}`);
    else if (event.type === 'cleared') say(`Fala ${event.wave} pokonana! +${event.points}${event.flawless ? ' (bez powalenia)' : ''}`);
    else if (event.type === 'opened') say(`Otwarto: ${event.name}`);
    else if (event.type === 'downed' && event.player === this.you) say('Powalona!');
    else if (event.type === 'drained' && event.player === this.you) say('Światło zabrało Czosnek!');
    else if (event.type === 'over') this.result = event;
  }

  update(_time: number, delta: number): void {
    this.stepOwn(delta);
    this.predictor.settle(delta);
    const own = this.predictor.character;
    if (own) {
      this.touch.setBreath(own.garlic > 0 && own.state === 'standing', own.breath.cooldownFraction);
      this.touch.setDashVisible(own.mover.canDash);
    }
    this.draw();
    this.bannerLeft -= delta;
    this.banner.setVisible(this.bannerLeft > 0).setPosition(this.scale.width / 2, this.scale.height / 3);
  }

  /** Her buttons, one input every step of the server: played here at once and sent (§11.1). */
  private stepOwn(delta: number): void {
    const input = this.controls;
    const phase = this.snapshots.latest?.phase;
    if (input.consume('interact') && phase === 'break') this.data_.connection.send({ type: 'ready' });
    this.behind = Math.min(this.behind + delta, MOST_STEPS * MATCH.stepMs);
    const frozen = phase === undefined || phase === 'countdown' || phase === 'over';
    while (this.behind >= MATCH.stepMs) {
      this.behind -= MATCH.stepMs;
      // A press shorter than a step still counts.
      const buttons: PlayerInput = {
        direction: input.direction,
        jump: input.consume('jump') || input.isHeld('jump'),
        dash: input.consume('dash') || input.isHeld('dash'),
        breath: input.consume('breath') || input.isHeld('breath'),
      };
      this.frame++;
      this.predictor.step(this.frame, buttons, frozen);
      this.data_.connection.send({ type: 'input', frame: this.frame, ...buttons });
    }
  }

  private figure(index: number): Figure {
    const color = Phaser.Display.Color.HexStringToColor(PLAYER_COLORS[index % PLAYER_COLORS.length]!).color;
    return (this.figures[index] ??= {
      ring: this.add.ellipse(0, 0, 18, 5).setStrokeStyle(2, color).setDepth(1.9),
      sprite: this.add.sprite(0, 0, 'heroine').setOrigin(0.5, 1).setDepth(2),
      cloud: this.add.sprite(0, 0, 'breath').setOrigin(0, 0.5).setDepth(3).play(animationKey('breath', 'loop')),
      label: this.add.text(0, 0, '', { ...FONT, fontSize: '12px', color: PLAYER_COLORS[index % PLAYER_COLORS.length] }).setOrigin(0.5, 1).setDepth(4),
    });
  }

  private draw(): void {
    const latest = this.snapshots.latest;
    const moment = this.snapshots.around(performance.now() - INTERPOLATION);
    if (!latest || !moment) {
      this.hud.setText('Łączę z meczem…');
      return;
    }
    const { from, to, part } = moment;
    const mix = (a: number, b: number): number => a + (b - a) * part;
    latest.players.forEach((current, index) => {
      const own = index === this.you ? this.predictor.character : null;
      const after = to.players[index] ?? current;
      const before = from.players[index] ?? after;
      const view: PlayerView = own
        ? {
            ...current,
            x: own.mover.body.x + this.predictor.offsetX,
            y: own.mover.body.y + this.predictor.offsetY,
            velocityX: own.mover.body.velocityX,
            velocityY: own.mover.body.velocityY,
            facing: own.mover.facing,
            onGround: own.mover.body.blocked.down,
            breathing: own.breath.active,
          }
        : { ...after, x: mix(before.x, after.x), y: mix(before.y, after.y) };
      this.drawPlayer(index, view);
    });
    this.beams.clear();
    this.drawVampires(from.vampires, to.vampires, mix);
    this.drawFolders(latest.folders);
    for (const [id, block] of this.blocks) block.setVisible(!latest.broken.includes(id));
    this.hud.setText(this.hudText(latest));
  }

  private drawPlayer(index: number, player: PlayerView): void {
    const { sprite, cloud, label, ring } = this.figure(index);
    const visible = player.state !== 'out';
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    sprite.setVisible(visible).setPosition(x, y).setFlipX(player.facing < 0);
    sprite.setTint(player.state === 'downed' ? DOWNED_TINT : 0xffffff).setAlpha(player.invulnerable && Math.floor(this.time.now / 90) % 2 === 0 ? 0.3 : 1);
    const animation =
      player.state === 'downed'
        ? 'bitten'
        : !player.onGround
          ? player.velocityY < 0
            ? 'jump'
            : 'fall'
          : player.breathing
            ? 'breath'
            : Math.abs(player.velocityX) > 5
              ? 'run'
              : 'idle';
    sprite.play(animationKey('heroine', animation), true);
    cloud.setVisible(visible && player.breathing && player.state === 'standing').setPosition(x + player.facing * 6, y - 20).setFlipX(player.facing < 0).setOrigin(player.facing > 0 ? 0 : 1, 0.5);
    ring.setVisible(visible).setPosition(x, y);
    // Others carry their nick and hearts over their heads; she sees hers in the corner.
    const others = this.figures.length > 1 && index !== this.you;
    const hearts = '♥'.repeat(player.hearts);
    const downed = player.state === 'downed' ? ` ${Math.ceil(player.downedLeft / 1000)} s` : '';
    label.setVisible(visible && others).setText(`${player.nick}${downed}\n${hearts}`).setPosition(x, y - 34);
    if (index === this.you) this.cameras.main.centerOn(x, y - 40);
  }

  private drawFolders(folders: MatchView['folders']): void {
    folders.forEach(({ x, y }, index) => {
      const folder = (this.folders[index] ??= this.add.image(0, 0, 'folder').setDepth(3));
      folder.setVisible(true).setPosition(x, y).setRotation(this.time.now / 140);
    });
    for (const folder of this.folders.slice(folders.length)) folder.setVisible(false);
  }

  private drawVampires(from: VampireView[], to: VampireView[], mix: (a: number, b: number) => number): void {
    const seen = new Set<number>();
    for (const vampire of to) {
      seen.add(vampire.id);
      const before = from.find(({ id }) => id === vampire.id) ?? vampire;
      const key = vampire.type === 'boss' || vampire.type === 'waterVampire' ? 'vampire' : (OBJECTS[vampire.type].sprite ?? 'vampling');
      let sprite = this.vampires.get(vampire.id);
      if (!sprite) {
        sprite = this.add.sprite(0, 0, key).setOrigin(0.5, 1).setDepth(1);
        if (vampire.type === 'boss') sprite.setScale(1.4).setTint(0xd05070);
        // Topielec has no water to hide in: a Wampir tinted like the deep.
        if (vampire.type === 'waterVampire') sprite.setTint(0x6fa8c8);
        this.vampires.set(vampire.id, sprite);
      }
      const x = mix(before.x, vampire.x);
      const y = mix(before.y, vampire.y);
      sprite.setPosition(x, y).setFlipX(vampire.facing < 0);
      sprite.setAlpha(vampire.emerging ? 0.4 : vampire.hidden ? Math.max(HEDGE_VAMPIRE.alpha, 0.12) : 1);
      const name =
        vampire.type === 'batling'
          ? 'fly'
          : vampire.bat
            ? 'bat'
            : vampire.warning
              ? vampire.type === 'clerkVampire'
                ? 'throw'
                : 'warning'
              : vampire.type === 'guardVampire' && vampire.armour === 0
                ? 'bare'
                : 'walk';
      const animation = [name, 'walk', 'idle'].map((one) => animationKey(key, one)).find((one) => this.anims.exists(one));
      if (animation) sprite.play(animation, true);
      if (vampire.light !== null) this.drawLight(x, y, vampire.facing, mix(before.light ?? vampire.light, vampire.light));
    }
    for (const [id, sprite] of this.vampires) {
      if (seen.has(id)) continue;
      sprite.destroy();
      this.vampires.delete(id);
    }
  }

  /** The light of an Oświetleniowiec, like in Rozdział I. */
  private drawLight(x: number, y: number, facing: -1 | 1, spotX: number): void {
    const { width } = LIGHT_VAMPIRE.spot;
    const lampX = x + facing * 6;
    const lampY = y - LIGHT_VAMPIRE.lamp;
    this.beams.fillStyle(0xfff1a0, 0.22).fillTriangle(lampX, lampY, spotX - width / 2, y, spotX + width / 2, y);
    this.beams.fillStyle(0xfff6c0, 0.5).fillEllipse(spotX, y - 1, width, 6);
  }

  private hudText(view: MatchView): string {
    const me = view.players[this.you];
    if (!me) return '';
    const seconds = Math.ceil(view.phaseLeft / 1000);
    const ready = view.players.filter(({ ready, state }) => ready || state === 'out').length;
    const phase =
      view.phase === 'wave'
        ? `Fala ${view.wave} · zostało ${view.vampiresLeft}`
        : view.phase === 'break'
          ? `${PHASE_NAMES.break} ${seconds} s · Gotowe ${ready}/${view.players.length}${me.ready ? '' : ' · E: Gotowe'}`
          : view.phase === 'over'
            ? `${PHASE_NAMES.over}: pokonane Fale ${this.result?.wave ?? 0}`
            : `${PHASE_NAMES.countdown}… ${seconds}`;
    const hearts = '♥'.repeat(me.hearts) + '♡'.repeat(Math.max(0, me.maxHearts - me.hearts));
    const state = me.state === 'downed' ? ` · Powalona ${Math.ceil(me.downedLeft / 1000)} s` : me.state === 'out' ? ' · Wyłączona' : '';
    return `${phase}\n${hearts}  Czosnek ${me.garlic}  Pędzle ${me.brushes}  Punkty ${view.points}${state}`;
  }
}

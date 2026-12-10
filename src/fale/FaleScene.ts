import Phaser from 'phaser';
import { HEDGE_VAMPIRE, LIGHT_VAMPIRE, MATCH, TILE } from '../config/gameplay';
import { animationKey } from '../core/assets';
import type { InputState } from '../core/input';
import { blockTile, greyBlocks } from '../district/zones';
import type { District } from '../district/types';
import { OBJECTS } from '../level/objects';
import { TERRAIN_FRAMES, terrainFrame } from '../level/terrain';
import type { MatchEvent } from '../sim/match';
import { MATCH_PATH, PROTOCOL_VERSION, type ClientMessage, type MatchView, type ServerMessage, type VampireView } from '../sim/protocol';

/** How far in the past the others are drawn, so there are always two snapshots to draw between. */
const INTERPOLATION = 100;
const DOWNED_TINT = 0x8a8a8a;
const FONT = { fontFamily: '"Jersey 10"', fontSize: '16px', color: '#ffffff', stroke: '#000000', strokeThickness: 3 };

interface Snapshot {
  at: number;
  view: MatchView;
}

const PHASE_NAMES = { countdown: 'Za chwilę', break: 'Przerwa', wave: 'Fala', over: 'Koniec meczu' } as const;

/**
 * A Mecz of Fale as the server tells it: the district, players and vampires, without prediction yet
 * (Fale-multiplayer.md §11.1 comes with multiplayer).
 */
export class FaleScene extends Phaser.Scene {
  private readonly input_: InputState;
  private readonly districtId: string;
  private socket: WebSocket | null = null;
  private you = 0;
  private district: District | null = null;
  private snapshots: Snapshot[] = [];
  private frame = 0;
  private sendLeft = 0;
  private readonly players: Phaser.GameObjects.Sprite[] = [];
  private readonly clouds: Phaser.GameObjects.Sprite[] = [];
  private readonly vampires = new Map<number, Phaser.GameObjects.Sprite>();
  private readonly blocks = new Map<string, Phaser.GameObjects.Image>();
  private readonly folders: Phaser.GameObjects.Image[] = [];
  private beams!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private bannerLeft = 0;
  private status = 'Łączę z serwerem meczów…';
  /** The last Fala beaten, when the match is over. */
  private result: Extract<MatchEvent, { type: 'over' }> | null = null;

  constructor(input: InputState, districtId: string) {
    super('fale');
    this.input_ = input;
    this.districtId = districtId;
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#2b2235');
    this.hud = this.add.text(6, 4, '', FONT).setScrollFactor(0).setDepth(10);
    this.beams = this.add.graphics().setDepth(1);
    this.banner = this.add.text(0, 0, '', { ...FONT, fontSize: '24px' }).setScrollFactor(0).setDepth(10).setOrigin(0.5);
    this.connect();
  }

  private connect(): void {
    const url = new URL(MATCH_PATH.slice(1), location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.addEventListener('open', () => this.send({ type: 'hello', version: PROTOCOL_VERSION, district: this.districtId }));
    socket.addEventListener('message', ({ data }) => void this.receive(JSON.parse(String(data)) as ServerMessage));
    socket.addEventListener('close', () => {
      if (this.socket === socket) this.status = 'Rozłączono z serwerem meczów. Odśwież stronę.';
    });
  }

  private send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private async receive(message: ServerMessage): Promise<void> {
    if (message.type === 'update') this.status = 'Zaktualizuj grę (odśwież stronę), żeby zagrać.';
    else if (message.type === 'error') this.status = message.code === 'no-district' ? `Nie ma Dzielnicy „${this.districtId}”.` : `Błąd: ${message.code}`;
    else if (message.type === 'welcome') {
      this.you = message.you;
      this.snapshots = [];
      this.result = null;
      if (!this.district) await this.loadDistrict(message.district);
      this.status = '';
    } else if (message.type === 'snapshot') {
      this.snapshots.push({ at: performance.now(), view: message.view });
      if (this.snapshots.length > 20) this.snapshots.shift();
      for (const event of message.events) this.announce(event);
    }
  }

  private async loadDistrict(id: string): Promise<void> {
    const district = (await (await fetch(`districts/${id}.json`)).json()) as District;
    this.district = district;
    const { terrain } = district;
    const map = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: terrain[0]!.length, height: terrain.length });
    const tiles = map.addTilesetImage('terrain', 'terrain', TILE, TILE, 0, 0)!;
    const layer = map.createBlankLayer('terrain', tiles)!;
    terrain.forEach((row, r) => [...row].forEach((cell, c) => {
      if (cell === '#') layer.putTileAt(terrainFrame(district, c, r) % TERRAIN_FRAMES, c, r);
    }));
    for (const block of greyBlocks(district)) {
      const [column, row] = blockTile(block);
      this.blocks.set(block.id, this.add.image((column + 0.5) * TILE, (row + 0.5) * TILE, 'grey-block'));
    }
    const width = terrain[0]!.length * TILE;
    const height = terrain.length * TILE;
    this.cameras.main.setBounds(0, 0, width, height);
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
    this.sendInput(delta);
    this.draw();
    this.bannerLeft -= delta;
    this.banner.setVisible(this.bannerLeft > 0).setPosition(this.scale.width / 2, this.scale.height / 3);
  }

  /** The buttons, once every step of the server; a press shorter than a step still counts. */
  private sendInput(delta: number): void {
    const input = this.input_;
    if (input.consume('interact')) {
      const phase = this.snapshots.at(-1)?.view.phase;
      if (phase === 'break') this.send({ type: 'ready' });
      else if (phase === 'over') this.send({ type: 'hello', version: PROTOCOL_VERSION, district: this.districtId });
    }
    this.sendLeft -= delta;
    if (this.sendLeft > 0) return;
    this.sendLeft = MATCH.stepMs;
    const jump = input.consume('jump') || input.isHeld('jump');
    const dash = input.consume('dash') || input.isHeld('dash');
    const breath = input.consume('breath') || input.isHeld('breath');
    this.send({ type: 'input', frame: ++this.frame, direction: input.direction, jump, dash, breath });
  }

  /** The two snapshots around a moment in the past, and how far between them it is. */
  private around(): { from: MatchView; to: MatchView; part: number } | null {
    const { snapshots } = this;
    if (snapshots.length === 0) return null;
    const time = performance.now() - INTERPOLATION;
    for (let index = snapshots.length - 1; index > 0; index--) {
      const before = snapshots[index - 1]!;
      const after = snapshots[index]!;
      if (before.at <= time) return { from: before.view, to: after.view, part: Math.min(1, (time - before.at) / Math.max(1, after.at - before.at)) };
    }
    return { from: snapshots[0]!.view, to: snapshots[0]!.view, part: 0 };
  }

  private draw(): void {
    const latest = this.snapshots.at(-1)?.view;
    const moment = this.around();
    if (!latest || !moment || !this.district) {
      this.hud.setText(this.status);
      return;
    }
    const { from, to, part } = moment;
    const mix = (a: number, b: number): number => a + (b - a) * part;
    to.players.forEach((player, index) => {
      const before = from.players[index] ?? player;
      const sprite = (this.players[index] ??= this.add.sprite(0, 0, 'heroine').setOrigin(0.5, 1).setDepth(2));
      const cloud = (this.clouds[index] ??= this.add.sprite(0, 0, 'breath').setOrigin(0, 0.5).setDepth(3).play(animationKey('breath', 'loop')));
      const x = mix(before.x, player.x);
      const y = mix(before.y, player.y);
      sprite.setVisible(player.state !== 'out').setPosition(x, y).setFlipX(player.facing < 0);
      sprite.setTint(player.state === 'downed' ? DOWNED_TINT : 0xffffff).setAlpha(player.invulnerable && Math.floor(this.time.now / 90) % 2 === 0 ? 0.3 : 1);
      const animation = player.state === 'downed' ? 'bitten' : !player.onGround ? (player.velocityY < 0 ? 'jump' : 'fall') : player.breathing ? 'breath' : Math.abs(player.velocityX) > 5 ? 'run' : 'idle';
      sprite.play(animationKey('heroine', animation), true);
      cloud.setVisible(player.breathing && player.state === 'standing').setPosition(x + player.facing * 6, y - 20).setFlipX(player.facing < 0).setOrigin(player.facing > 0 ? 0 : 1, 0.5);
      if (index === this.you) this.cameras.main.centerOn(Math.round(x), Math.round(y - 40));
    });
    this.drawVampires(from.vampires, to.vampires, mix);
    this.drawFolders(latest.folders);
    for (const [id, block] of this.blocks) block.setVisible(!latest.broken.includes(id));
    this.hud.setText(this.hudText(latest));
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
    this.beams.clear();
    for (const vampire of to) {
      seen.add(vampire.id);
      const before = from.find(({ id }) => id === vampire.id) ?? vampire;
      const key = vampire.type === 'boss' || vampire.type === 'waterVampire' ? 'vampire' : (OBJECTS[vampire.type].sprite ?? 'vampling');
      let sprite = this.vampires.get(vampire.id);
      if (!sprite) {
        sprite = this.add.sprite(0, 0, key).setOrigin(0.5, 1).setDepth(1);
        if (vampire.type === 'boss') sprite.setScale(1.4).setTint(0xd05070);
        this.vampires.set(vampire.id, sprite);
      }
      const x = mix(before.x, vampire.x);
      const y = mix(before.y, vampire.y);
      sprite.setPosition(x, y).setFlipX(vampire.facing < 0);
      sprite.setAlpha(vampire.emerging ? 0.4 : vampire.hidden ? Math.max(HEDGE_VAMPIRE.alpha, 0.12) : 1);
      // Topielec has no water to hide in: a Wampir tinted like the deep.
      if (vampire.type === 'waterVampire') sprite.setTint(0x6fa8c8);
      const name =
        vampire.type === 'batling'
          ? 'fly'
          : vampire.bat
            ? 'bat'
            : vampire.warning
              ? vampire.type === 'clerkVampire' ? 'throw' : 'warning'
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
    const phase =
      view.phase === 'wave'
        ? `Fala ${view.wave} · zostało ${view.vampiresLeft}`
        : view.phase === 'break'
          ? `${PHASE_NAMES.break} ${seconds} s · ${me.ready ? 'Gotowa' : 'E: Gotowe'}`
          : view.phase === 'over'
            ? `${PHASE_NAMES.over}: pokonane Fale ${this.result?.wave ?? 0} · E: zagraj ponownie`
            : `${PHASE_NAMES.countdown}… ${seconds}`;
    const hearts = '♥'.repeat(me.hearts) + '♡'.repeat(Math.max(0, me.maxHearts - me.hearts));
    const state = me.state === 'downed' ? ` · Powalona ${Math.ceil(me.downedLeft / 1000)} s` : me.state === 'out' ? ' · Wyłączona' : '';
    return `${phase}\n${hearts}  Czosnek ${me.garlic}  Pędzle ${me.brushes}  Punkty ${view.points}${state}${this.status ? `\n${this.status}` : ''}`;
  }
}

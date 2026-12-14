/**
 * The HUD of a Mecz of Fale (canvas: „HUD w trakcie Fali”, „HUD w Przerwie”, „Start meczu”): plates over the game,
 * in the page, so they stay sharp. Me and the team top left, Fala or Przerwa top middle, Punkty, Pingi and the menu
 * top right, attack and Barwy bottom right. The middle of the screen stays free for the game.
 */
import { WAVES } from '../config/gameplay';
import { keyLabel, type KeyAction } from '../core/keys';
import type { StationNpc } from '../district/types';
import type { HelperKind } from '../sim/match';
import type { MatchView, PlayerView } from '../sim/protocol';
import { cardName, levelOf, UPGRADE_IDS, UPGRADES, type UpgradeDefinition, type UpgradeId } from '../sim/upgrades';
import { create } from '../ui/dom';
import { icon } from '../ui/menu/kit';
import type { WaveBoss } from '../sim/waves';
import { BOSS_NAMES, classMark, clock, grouped, hearts, playerColor, playerNumber, playerTag, uiIcon, type UiIcon } from './ui';

export interface HudActions {
  /** With the place of the thumb when held on a touch screen. */
  onWheel: (thumb: { x: number; y: number } | null) => void;
  onMenu: () => void;
  onReady: () => void;
  onPause: () => void;
}

/** One frame of the match as the scene sees it. */
export interface HudFrame {
  view: MatchView;
  you: number;
  districtName: string;
  /** The friend she watches while out (§3.2). */
  watching: number | null;
  /** Her Zryw can go now. */
  canDash: boolean;
  /** The Stanowisko she stands at in a Przerwa. */
  station: StationNpc | null;
  /** Where each player is near an NPC in a Przerwa. */
  near: (StationNpc | null)[];
  /** Prices of her shop, for the prompt at Dadi. */
  garlicPrice: number | null;
}

export type ToastKind = 'good' | 'bad' | 'info' | 'plain';

const NPC_AT: Record<StationNpc, string> = { dadi: 'u Dadi', hulia: 'u Hulii', sovereign: 'u Sovereigna', artist: 'u artysty' };
const NPC_OFFER: Record<StationNpc, { name: string; what: string }> = {
  dadi: { name: 'Dadi', what: 'Czosnek' },
  hulia: { name: 'Hulia', what: 'Cebula i zupa' },
  sovereign: { name: 'Sovereign', what: 'Ulepszenia' },
  artist: { name: 'Uliczny artysta', what: 'Los z płótna' },
};
const QUALITY_COLORS = { common: '#B9A6B4', rare: '#4DA3FF', epic: '#FF4F8B', legendary: '#FDB51E' } as const;
const CURSE_COLOR = '#A98BFF';
const TOAST_TIME = 2800;

/** A part of the HUD drawn again only when what it shows has changed. */
class Part {
  readonly node: HTMLElement;
  private key = '';
  constructor(node: HTMLElement) {
    this.node = node;
  }
  draw(key: string, build: () => (Node | string)[]): void {
    if (key === this.key) return;
    this.key = key;
    this.node.replaceChildren(...build());
  }
  clear(): void {
    this.draw('', () => []);
  }
}

/** A key on a plate, only where there is a keyboard. */
const keyBadge = (action: KeyAction): HTMLElement => create('span', { className: 'fale-key fh-key' }, keyLabel(action));

const divider = (): HTMLElement => create('span', { className: 'fh-divider', ariaHidden: 'true' });

/** A bar that empties: the time of a Powalenie, of a Przerwa. */
function drain(part: number, className = ''): HTMLElement {
  const fill = create('span');
  fill.style.width = `${Math.round(Math.max(0, Math.min(1, part)) * 100)}%`;
  return create('span', { className: `fh-drain ${className}` }, fill);
}

/** Restarts a one-time animation on a node. */
function replay(node: Element, className: string): void {
  node.classList.remove(className);
  void (node as HTMLElement).offsetWidth;
  node.classList.add(className);
}

export class FaleHud {
  readonly root: HTMLElement;
  private readonly actions: HudActions;
  private readonly me = new Part(create('div', { className: 'fh-me fale-plate' }));
  private readonly meState = new Part(create('div', { className: 'fh-me-state' }));
  private readonly mates = new Part(create('div', { className: 'fh-mates' }));
  private readonly phase = new Part(create('div', { className: 'fh-phase' }));
  private readonly points = new Part(create('div', { className: 'fh-points fale-plate' }));
  private readonly count = new Part(create('div', { className: 'fh-count' }));
  private readonly gear = new Part(create('div', { className: 'fh-gear' }));
  /** On a touch screen the buttons cover the Ulepszenia bottom right: a button under her plate shows them in a window. */
  private readonly upsTouch = create('div', { className: 'fh-ups-touch' });
  private readonly upsButton = new Part(create('button', { type: 'button', className: 'fh-ups-button fale-plate' }));
  private readonly upsPanel = new Part(create('div', { className: 'fh-ups-panel fale-plate', role: 'dialog' }));
  private upsOpen = false;
  private readonly breakBar = new Part(create('div', { className: 'fh-break fale-plate' }));
  private readonly toasts = create('div', { className: 'fh-toasts', role: 'status' });
  private readonly world = create('div', { className: 'fh-world' });
  private readonly edges = create('div', { className: 'fh-edges' });
  private readonly wheelButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  /** Tags over the world by key, placed every frame; those not placed go. */
  private readonly tags = new Map<string, { node: HTMLElement; key: string; seen: boolean }>();
  /** Vampires of this Fala at its start, for the bar. */
  private waveTotal = 0;
  private waveOf = 0;
  /** The length of this Przerwa, for its bar. */
  private breakTotal = 0;
  private breakOf = -1;
  private paused = false;
  /** The most hits the boss of this Fala has had. */
  private bossMost = 0;
  private brushes = -1;
  private announce: { kicker: string; text: string; left: number } | null = null;

  constructor(actions: HudActions) {
    this.actions = actions;
    this.wheelButton = create('button', { type: 'button', className: 'fh-button fh-wheel fale-plate' }, uiIcon('pin'), keyBadge('wheel'));
    this.wheelButton.setAttribute('aria-label', 'Pingi i emotki');
    // A thumb holds it and slides to a Ping; a mouse clicks it open.
    this.wheelButton.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      event.preventDefault();
      const box = this.wheelButton.getBoundingClientRect();
      actions.onWheel({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    });
    this.wheelButton.addEventListener('click', (event) => {
      if ((event as PointerEvent).pointerType === 'mouse' || event.detail === 0) actions.onWheel(null);
    });
    this.menuButton = create('button', { type: 'button', className: 'fh-button fale-plate' }, icon('pause', 20));
    this.menuButton.setAttribute('aria-label', 'Menu (mecz trwa dalej)');
    this.menuButton.addEventListener('click', actions.onMenu);
    this.upsButton.node.setAttribute('aria-expanded', 'false');
    this.upsButton.node.addEventListener('click', () => this.setUpsOpen(!this.upsOpen));
    this.upsPanel.node.setAttribute('aria-label', 'Twoje ulepszenia');
    this.upsPanel.node.hidden = true;
    this.upsTouch.append(this.upsButton.node, this.upsPanel.node);
    this.root = create(
      'div',
      { id: 'fale-hud', className: 'fale-hud', hidden: true },
      this.world,
      create('div', { className: 'fh-left' }, this.me.node, this.upsTouch, this.meState.node, this.mates.node),
      create('div', { className: 'fh-center' }, this.phase.node, this.breakBar.node, this.toasts),
      create('div', { className: 'fh-right' }, this.points.node, this.wheelButton, this.menuButton),
      this.count.node,
      this.edges,
      this.gear.node,
    );
    // Under the touch buttons and the menus, which come later in the page.
    const controls = document.getElementById('controls');
    if (controls) controls.before(this.root);
    else document.body.append(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) {
      this.toasts.replaceChildren();
      for (const { node } of this.tags.values()) node.remove();
      this.tags.clear();
      this.edges.replaceChildren();
      this.announce = null;
      this.waveTotal = 0;
      this.waveOf = 0;
      this.breakOf = -1;
      this.paused = false;
      this.brushes = -1;
      this.setUpsOpen(false);
      for (const part of [this.me, this.meState, this.mates, this.phase, this.points, this.count, this.gear, this.breakBar, this.upsButton, this.upsPanel]) part.clear();
    }
  }

  /** Short news under the Fala plate. */
  toast(text: string, kind: ToastKind = 'plain', image?: UiIcon): void {
    const node = create('div', { className: `fh-toast ${kind}` }, ...(image ? [uiIcon(image)] : []), text);
    this.toasts.prepend(node);
    while (this.toasts.childElementCount > 3) this.toasts.lastElementChild?.remove();
    setTimeout(() => node.remove(), TOAST_TIME);
  }

  /** Big words in the middle for a moment: a new Fala. */
  shout(kicker: string, text: string): void {
    this.announce = { kicker, text, left: 1800 };
  }

  /** A Fala bossa: who, and the hits it still takes, in red. */
  private bossRow(boss: WaveBoss, hits: number): HTMLElement {
    const most = Math.max(this.bossMost, hits, 1);
    const bar = create('span', { className: 'fh-boss-bar' }, create('span'));
    (bar.firstElementChild as HTMLElement).style.width = `${Math.round((hits / most) * 100)}%`;
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `Zostało ${hits} z ${most} trafień`);
    return create('span', { className: 'fh-boss' }, create('span', { className: 'fale-caption' }, 'BOSS'), create('b', {}, BOSS_NAMES[boss]), bar);
  }

  /** Whether she has paused this Przerwa already. */
  get pauseUsed(): boolean {
    return this.paused;
  }

  /** She paused this Przerwa: once each (§10). */
  markPaused(): void {
    this.paused = true;
  }

  render(frame: HudFrame, delta: number): void {
    const { view, you } = frame;
    const me = view.players[you];
    if (!me) return;
    // The phone lays the top out by the phase (canvas: Gotowe and Pauza up right in a Przerwa).
    if (this.root.dataset['phase'] !== view.phase) this.root.dataset['phase'] = view.phase;
    this.drawMe(me, frame);
    this.drawMates(frame);
    this.drawPhase(frame);
    this.points.draw(String(view.points), () => [uiIcon('gem', { alt: 'Punkty' }), create('b', {}, grouped(view.points))]);
    this.drawCount(frame, delta);
    this.drawGear(me, frame);
    this.drawUpsTouch(me);
    this.drawBreak(me, frame);
  }

  private setUpsOpen(open: boolean): void {
    this.upsOpen = open;
    this.upsPanel.node.hidden = !open;
    this.upsButton.node.setAttribute('aria-expanded', String(open));
    this.upsButton.node.classList.toggle('on', open);
  }

  /** The button under her plate and its window: every Ulepszenie she has, with what each level does. */
  private drawUpsTouch(me: PlayerView): void {
    const owned = UPGRADE_IDS.filter((id) => levelOf(me.upgrades, id) > 0 && (UPGRADES[id] as UpgradeDefinition).group !== 'helper');
    const count = owned.length + (me.helper ? 1 : 0) + me.junk.length;
    this.upsTouch.hidden = count === 0;
    if (count === 0 && this.upsOpen) this.setUpsOpen(false);
    this.upsButton.draw(String(count), () => [uiIcon('bag', { alt: '' }), create('span', {}, 'Ulepszenia'), create('b', {}, String(count))]);
    this.upsButton.node.setAttribute('aria-label', `Ulepszenia: ${count}`);
    const key = JSON.stringify([owned.map((id) => [id, levelOf(me.upgrades, id)]), me.helper, me.junk, keyLabel('interact')]);
    this.upsPanel.draw(key, () => {
      const close = create('button', { type: 'button', className: 'fh-ups-close' }, icon('close', 16));
      close.setAttribute('aria-label', 'Zamknij');
      close.addEventListener('click', () => this.setUpsOpen(false));
      const rows = owned.map((id: UpgradeId) => {
        const definition: UpgradeDefinition = UPGRADES[id];
        const level = levelOf(me.upgrades, id);
        const row = create(
          'div',
          { className: 'fh-ups-row' },
          create('b', { className: 'fh-up' }, cardName(id, level)),
          ...definition.levels.slice(0, level).map((line) => create('span', { className: 'fh-ups-line' }, line)),
        );
        row.style.setProperty('--quality', definition.group === 'curse' ? CURSE_COLOR : QUALITY_COLORS[definition.quality]);
        return row;
      });
      if (me.helper) rows.push(create('div', { className: 'fh-ups-row helper' }, create('b', { className: 'fh-up helper' }, me.helper === 'wreath' ? 'Wianek' : 'Lampka'), create('span', { className: 'fh-ups-line' }, 'Postaw go przy Haczyku.')));
      for (const junk of me.junk) rows.push(create('div', { className: 'fh-ups-row' }, create('b', { className: 'fh-up junk' }, junk)));
      return [create('div', { className: 'fh-ups-head' }, create('span', { className: 'fale-caption' }, 'TWOJE ULEPSZENIA'), close), create('div', { className: 'fh-ups-list' }, ...rows)];
    });
  }

  private drawMe(me: PlayerView, frame: HudFrame): void {
    const garlicIcons = Array.from({ length: Math.max(1, me.maxGarlic) }, (_, index) => uiIcon('garlic', { alt: index < me.garlic ? 'Czosnek' : 'Brak Czosnku', className: index < me.garlic ? '' : 'off' }));
    const key = JSON.stringify([me.hearts, me.maxHearts, me.garlic, me.maxGarlic, me.onions, me.brushes, frame.you, me.classId]);
    // Too much for one line on a phone: the hearts become a number there.
    this.me.node.classList.toggle('crowded', me.maxHearts + me.maxGarlic > 5);
    this.me.draw(key, () => [
      playerNumber(frame.you, 'l'),
      ...classMark(me.classId),
      hearts(me.hearts, me.maxHearts),
      create('b', { className: 'fh-heart-count', ariaHidden: 'true' }, `${me.hearts}/${me.maxHearts}`),
      divider(),
      ...garlicIcons,
      uiIcon('onion', { alt: me.onions > 0 ? 'Cebula' : 'Brak Cebuli', className: me.onions > 0 ? '' : 'off' }),
      divider(),
      uiIcon('brush', { alt: 'Pędzle' }),
      create('b', { className: 'fh-brushes' }, String(me.brushes)),
    ]);
    if (this.brushes !== me.brushes) {
      if (this.brushes >= 0) {
        const count = this.me.node.querySelector('.fh-brushes');
        if (count) replay(count, 'pop');
      }
      this.brushes = me.brushes;
    }
    // Her own trouble, under her plate.
    const watching = frame.watching === null ? null : frame.view.players[frame.watching];
    const state =
      me.away > 0
        ? null
        : me.state === 'downed'
          ? me.rising
            ? { text: 'Cebula: zaraz wstajesz', bar: null, kind: 'good' }
            : { text: `POWALONA · ${Math.ceil(me.downedLeft / 1000)} s`, bar: me.downedLeft / WAVES.downed, kind: 'bad', hint: 'Czekaj na wskrzeszenie' }
          : me.state === 'out'
            ? { text: 'Wyłączona do następnej Przerwy', bar: null, kind: 'plain', hint: watching ? `Oglądasz: ${watching.nick} · ${keyLabel('left')} ${keyLabel('right')} zmienia` : '' }
            : null;
    this.meState.draw(JSON.stringify(state && { ...state, bar: state.bar === null ? null : Math.round(state.bar * 50) }), () =>
      state
        ? [
            create(
              'div',
              { className: `fh-state fale-plate ${state.kind}` },
              create('b', {}, state.text),
              ...(state.hint ? [create('span', {}, state.hint)] : []),
              ...(state.bar !== null ? [drain(state.bar)] : []),
            ),
          ]
        : [],
    );
  }

  private drawMates(frame: HudFrame): void {
    const { view, you } = frame;
    const mates = view.players.flatMap((player, index) => (index === you ? [] : [{ player, index }]));
    const rows = mates.map(({ player, index }) => {
      const where = view.phase === 'break' ? frame.near[index] : null;
      const status =
        player.left !== null
          ? { text: 'poza meczem', kind: 'gone' }
          : player.away > 0
            ? { text: `rozłączenie · ${Math.ceil(player.away / 1000)} s`, kind: 'gone' }
            : player.state === 'downed'
              ? player.rising
                ? { text: 'Cebula: wstaje', kind: 'good' }
                : { text: `DO WSKRZESZENIA · ${Math.ceil(player.downedLeft / 1000)} s`, kind: 'bad', bar: Math.round((player.downedLeft / WAVES.downed) * 50) / 50 }
              : player.state === 'out'
                ? { text: 'wyłączenie do Przerwy', kind: 'gone' }
                : view.phase === 'break'
                  ? { text: where ? NPC_AT[where] : '', kind: 'plain', ready: player.ready }
                  : view.phase === 'wave' && player.garlic === 0
                    ? { text: 'bez Czosnku', kind: 'plain' }
                    : { text: '', kind: 'plain' };
      return { index, nick: player.nick, classId: player.classId, hearts: player.hearts, maxHearts: player.maxHearts, standing: player.state === 'standing' && player.away === 0, ...status };
    });
    this.mates.draw(JSON.stringify(rows), () =>
      rows.map((row) => {
        const plate = create('div', { className: `fh-mate fale-plate ${row.kind}` });
        plate.style.setProperty('--player', playerColor(row.index));
        const top = create('div', { className: 'fh-mate-row' }, playerNumber(row.index), ...classMark(row.classId, 1), create('b', { className: 'fh-nick' }, row.nick));
        if (row.kind === 'bad') top.append(uiIcon('help'), create('span', { className: 'fh-mate-text' }, row.text));
        else {
          if (row.standing) top.append(hearts(row.hearts, row.maxHearts, 1));
          if (row.text) top.append(create('span', { className: 'fh-mate-text' }, row.text));
          if ('ready' in row && row.ready) top.append(uiIcon('check', { alt: 'Gotowe', className: 'fh-ready' }));
        }
        plate.append(top);
        if ('bar' in row && typeof row.bar === 'number') plate.append(drain(row.bar));
        return plate;
      }),
    );
  }

  private drawPhase(frame: HudFrame): void {
    const { view } = frame;
    if (view.phase === 'wave') {
      if (this.waveOf !== view.wave) {
        this.waveOf = view.wave;
        this.waveTotal = 0;
      }
      this.waveTotal = Math.max(this.waveTotal, view.vampiresLeft);
      const total = this.waveTotal;
      const done = total - view.vampiresLeft;
      const boss = view.vampires.find((vampire) => vampire.boss);
      if (boss) this.bossMost = Math.max(this.bossMost, boss.hits);
      else this.bossMost = 0;
      this.phase.draw(JSON.stringify(['wave', view.wave, view.vampiresLeft, total, boss?.boss ?? null, boss?.hits ?? 0, this.bossMost]), () => {
        const segments = Math.min(total, 20);
        const filled = total === 0 ? 0 : Math.round((done / total) * segments);
        const bar = create('span', { className: 'fh-segments' });
        bar.setAttribute('role', 'img');
        bar.setAttribute('aria-label', `Pokonano ${done} z ${total}`);
        for (let index = 0; index < segments; index++) bar.append(create('span', { className: index < filled ? 'on' : '' }));
        return [
          create(
            'div',
            { className: 'fh-phase-plate fale-plate' },
            create('span', { className: 'fh-phase-row' }, uiIcon('vampire'), create('b', { className: 'fh-phase-name wave' }, `FALA ${view.wave}`), create('span', { className: 'fh-left-count' }, 'zostało ', create('b', {}, String(view.vampiresLeft)))),
            bar,
            ...(boss?.boss ? [this.bossRow(boss.boss, boss.hits)] : []),
          ),
        ];
      });
    } else if (view.phase === 'break') {
      if (this.breakOf !== view.wave) {
        this.breakOf = view.wave;
        this.breakTotal = 0;
        this.paused = false;
      }
      this.breakTotal = Math.max(this.breakTotal, view.phaseLeft, 1);
      const counted = view.players.filter(({ left }) => left === null);
      const ready = counted.filter(({ ready, state, away }) => ready || state === 'out' || away > 0).length;
      const share = Math.round((view.phaseLeft / this.breakTotal) * 100);
      this.phase.draw(JSON.stringify(['break', clock(view.phaseLeft), share, ready, counted.map(({ ready }) => ready), view.wave]), () => {
        const dots = create('span', { className: 'fh-dots' });
        view.players.forEach((player, index) => {
          if (player.left !== null) return;
          const dot = create('span', { className: player.ready ? 'on' : '' });
          dot.style.setProperty('--player', playerColor(index));
          dots.append(dot);
        });
        return [
          create(
            'div',
            { className: 'fh-phase-plate fale-plate break' },
            create('span', { className: 'fh-phase-row' }, uiIcon('hourglass'), create('b', { className: 'fh-phase-name break' }, 'PRZERWA'), create('b', { className: 'fh-clock' }, clock(view.phaseLeft))),
            drain(share / 100, 'mint'),
            create('span', { className: 'fh-phase-row small' }, 'Następna: ', create('b', { className: 'wave' }, `Fala ${view.wave + 1}`), create('span', { className: 'fh-ready-count' }, `Gotowi ${ready}/${counted.length}`), dots),
          ),
        ];
      });
    } else if (view.phase === 'countdown') {
      this.phase.draw(JSON.stringify(['countdown', frame.districtName]), () => [
        create('div', { className: 'fh-phase-plate fale-plate row' }, create('span', { className: 'fale-caption' }, frame.districtName.toUpperCase()), divider(), create('b', {}, 'Strefa startowa')),
      ]);
    } else {
      this.phase.clear();
    }
  }

  private drawCount(frame: HudFrame, delta: number): void {
    const { view } = frame;
    if (view.phase === 'countdown') {
      const seconds = Math.ceil(view.phaseLeft / 1000);
      this.count.draw(`count-${seconds}`, () => {
        const segments = create('span', { className: 'fh-count-segments' });
        for (let index = 1; index <= 3; index++) segments.append(create('span', { className: index <= seconds ? 'on' : '' }));
        return [
          create('span', { className: 'fh-kicker fale-plate' }, seconds > 0 ? 'ZA CHWILĘ ZACZYNAMY' : 'POWODZENIA!'),
          create('span', { className: 'fh-big' }, seconds > 0 ? String(seconds) : 'Start!'),
          segments,
          create('span', { className: 'fh-tip fale-plate' }, uiIcon('garlic'), 'Najpierw krótka Przerwa: Czosnek kupisz u Dadi.'),
        ];
      });
      return;
    }
    if (this.announce) {
      this.announce.left -= delta;
      const { kicker, text } = this.announce;
      if (this.announce.left <= 0) this.announce = null;
      else {
        this.count.draw(`shout-${kicker}-${text}`, () => [create('span', { className: 'fh-kicker fale-plate' }, kicker), create('span', { className: 'fh-big wave' }, text)]);
        return;
      }
    }
    this.count.clear();
  }

  /** Bottom right: the attack, Zryw, Błękit and the Ulepszenia she has (§10). */
  private drawGear(me: PlayerView, frame: HudFrame): void {
    const cloves = levelOf(me.upgrades, 'cloves') > 0;
    const red = levelOf(me.upgrades, 'red') > 0;
    const blue = levelOf(me.upgrades, 'blue') > 0;
    const blueState = me.vanishLeft > 0 ? `on${Math.ceil(me.vanishLeft / 1000)}` : me.vanishCooldown > 0 ? `wait${Math.ceil(me.vanishCooldown / 1000)}` : 'ready';
    const owned = UPGRADE_IDS.filter((id) => levelOf(me.upgrades, id) > 0 && !['cloves', 'red', 'blue'].includes(id) && (UPGRADES[id] as UpgradeDefinition).group !== 'helper');
    const key = JSON.stringify([cloves && me.weapon, red && frame.canDash, blue && blueState, owned.map((id) => levelOf(me.upgrades, id)), owned, me.helper, me.junk, keyLabel('swap'), keyLabel('dash'), keyLabel('vanish')]);
    this.gear.draw(key, () => {
      const parts: HTMLElement[] = [];
      if (cloves) {
        const pick = (weapon: 'breath' | 'cloves', content: Node | string, label: string): HTMLElement =>
          create('span', { className: `fh-weapon${me.weapon === weapon ? ' on' : ''}`, title: label }, content);
        parts.push(
          create(
            'div',
            { className: 'fh-attack fale-plate' },
            create('span', { className: 'fale-caption' }, 'ATAK'),
            create('span', { className: 'fh-weapons' }, pick('breath', uiIcon('garlic', { alt: 'Oddech' }), 'Oddech'), pick('cloves', 'Ząbki', 'Ząbki czosnku')),
            create('span', { className: 'fh-hint' }, `${keyLabel('swap')}: zmień`),
          ),
        );
      }
      if (red) {
        const dash = create('div', { className: `fh-power fale-plate red${frame.canDash ? '' : ' wait'}` }, uiIcon('red', { scale: 3, alt: frame.canDash ? 'Zryw gotowy' : 'Zryw się ładuje' }), keyBadge('dash'));
        parts.push(dash);
      }
      if (blue) {
        const power = create('div', { className: `fh-power fale-plate blue ${blueState.replace(/\d+/, '')}` }, uiIcon('blue', { scale: 3, alt: 'Zniknięcie' }));
        if (me.vanishLeft > 0) power.append(create('b', { className: 'fh-power-count on' }, `${Math.ceil(me.vanishLeft / 1000)} s`));
        else if (me.vanishCooldown > 0) power.append(create('span', { className: 'fh-power-shade' }), create('b', { className: 'fh-power-count' }, String(Math.ceil(me.vanishCooldown / 1000))));
        power.append(keyBadge('vanish'));
        parts.push(power);
      }
      const chips = create('div', { className: 'fh-ups' });
      for (const id of owned) {
        const definition: UpgradeDefinition = UPGRADES[id];
        const chip = create('span', { className: 'fh-up' }, cardName(id, levelOf(me.upgrades, id)));
        chip.style.setProperty('--quality', definition.group === 'curse' ? CURSE_COLOR : QUALITY_COLORS[definition.quality]);
        chips.append(chip);
      }
      if (me.helper) chips.append(create('span', { className: 'fh-up helper' }, `${me.helper === 'wreath' ? 'Wianek' : 'Lampka'}: ${keyLabel('interact')} przy Haczyku`));
      for (const junk of me.junk) chips.append(create('span', { className: 'fh-up junk' }, junk));
      return [chips, ...parts.reverse()];
    });
  }

  /** Bottom middle in a Przerwa: Gotowe and Pauza (§10). */
  private drawBreak(me: PlayerView, frame: HudFrame): void {
    const { view } = frame;
    if (view.phase !== 'break' || me.state === 'out' || me.left !== null) {
      this.breakBar.clear();
      this.breakBar.node.hidden = true;
      return;
    }
    this.breakBar.node.hidden = false;
    const hurry = levelOf(me.upgrades, 'hurry') > 0;
    this.breakBar.draw(JSON.stringify([me.ready, hurry, this.paused, Boolean(view.pause), keyLabel('interact')]), () => {
      const ready = create('button', { type: 'button', className: `fh-ready-button ${me.ready ? 'done' : ''}`, disabled: me.ready || hurry || Boolean(view.pause) });
      if (me.ready) ready.append(uiIcon('check'), 'Gotowe');
      else ready.append(hurry ? 'Pośpiech: bez Gotowe' : 'Gotowe', ...(hurry ? [] : [keyBadge('interact')]));
      ready.addEventListener('click', this.actions.onReady);
      const pause = create('button', { type: 'button', className: 'fh-pause-button', disabled: this.paused || Boolean(view.pause) }, icon('pause', 16), create('span', { className: 'fh-pause-text' }, 'Pauza'), create('span', { className: 'fh-hint' }, this.paused ? 'użyta' : '1×'));
      pause.setAttribute('aria-label', this.paused ? 'Pauza – już użyta w tej Przerwie' : 'Pauza – raz na Przerwę');
      pause.addEventListener('click', this.actions.onPause);
      return [ready, pause];
    });
  }

  /** Starts a frame of tags over the world. */
  beginWorld(): void {
    for (const tag of this.tags.values()) tag.seen = false;
  }

  /** A tag at a place on the screen, in CSS px; built again only when `key` changes. */
  tag(id: string, x: number, y: number, key: string, build: () => HTMLElement): void {
    let tag = this.tags.get(id);
    if (!tag) {
      tag = { node: create('div', { className: 'fh-tag' }), key: '', seen: true };
      this.world.append(tag.node);
      this.tags.set(id, tag);
    }
    tag.seen = true;
    if (tag.key !== key) {
      tag.key = key;
      tag.node.replaceChildren(build());
    }
    tag.node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  endWorld(): void {
    for (const [id, tag] of this.tags) {
      if (tag.seen) continue;
      tag.node.remove();
      this.tags.delete(id);
    }
  }

  /** Friends down out of sight: a plate at the edge of the screen, toward them (§10). */
  drawEdges(edges: { index: number; nick: string; left: number; tiles: number; side: 'left' | 'right'; top: number }[]): void {
    const key = JSON.stringify(edges.map((edge) => ({ ...edge, left: Math.ceil(edge.left / 1000), top: Math.round(edge.top / 8) })));
    if (this.edges.dataset['key'] === key) return;
    this.edges.dataset['key'] = key;
    this.edges.replaceChildren(
      ...edges.map((edge) => {
        const plate = create(
          'div',
          { className: `fh-edge ${edge.side}` },
          uiIcon('help'),
          create('span', { className: 'fh-edge-text' }, create('b', {}, `${edge.nick} · ${Math.ceil(edge.left / 1000)} s`), create('small', {}, `${edge.tiles} ${edge.tiles === 1 ? 'kafel' : edge.tiles % 10 >= 2 && edge.tiles % 10 <= 4 && (edge.tiles % 100 < 12 || edge.tiles % 100 > 14) ? 'kafle' : 'kafli'} stąd`)),
          icon(edge.side === 'right' ? 'next' : 'back', 22),
        );
        plate.style.setProperty('--player', playerColor(edge.index));
        plate.style.top = `${Math.round(edge.top)}px`;
        return plate;
      }),
    );
  }
}

/** The tag over another player: number, nick, hearts or the time to revive her. */
export function playerLabel(index: number, player: PlayerView): HTMLElement {
  const node = create('div', { className: 'fh-player' }, playerTag(index, player.nick, player.classId));
  if (player.away > 0) node.append(create('span', { className: 'fh-player-note' }, `rozłączenie · ${Math.ceil(player.away / 1000)} s`));
  else if (player.state === 'downed') node.append(create('span', { className: 'fh-player-note bad' }, player.rising ? 'Cebula' : `${Math.ceil(player.downedLeft / 1000)} s`));
  else node.append(hearts(player.hearts, player.maxHearts, 1));
  return node;
}

/** The name of an NPC over its Stanowisko, or what to press there. */
export function stationLabel(npc: StationNpc, near: boolean, garlicPrice: number | null): HTMLElement {
  const offer = NPC_OFFER[npc];
  if (!near) return create('div', { className: 'fh-station', title: offer.what }, offer.name);
  const prompt = create('div', { className: 'fh-prompt' }, create('span', { className: 'fale-key' }, keyLabel('interact')));
  if (npc === 'dadi' && garlicPrice !== null) prompt.append('Kup Czosnek', uiIcon('brush'), String(garlicPrice));
  else prompt.append(`${offer.name}: ${offer.what}`);
  return prompt;
}

/** What to press at a free Haczyk with a Pomocnik in hand (§7.6). */
export function hookLabel(kind: HelperKind): HTMLElement {
  return create('div', { className: 'fh-prompt' }, create('span', { className: 'fale-key' }, keyLabel('interact')), kind === 'wreath' ? 'Postaw Wianek' : 'Postaw Lampkę diya');
}

export { NPC_OFFER };

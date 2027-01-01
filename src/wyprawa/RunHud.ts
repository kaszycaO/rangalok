/**
 * The HUD of a Wyprawa, on the plates of Fale: time and the Próg trudności up in the middle, under it a Strażnik
 * Krainy and the Bramy; the two places for a Broń and her Znaleziska at the bottom right, on a phone behind a button.
 */
import { COLORS } from '../ui/colors';
import { THRESHOLDS } from '../config/expedition';
import { WAVES } from '../config/gameplay';
import { keyLabel } from '../core/keys';
import { actionSlot, divider, drawMateRows, drawState, Part, replay, TeamHud, type MateRow, type TeamActions } from '../fale/teamHud';
import { classMark, clock, heartCount, hearts, playerNumber, uiIcon } from '../fale/ui';
import { CURSE_COLOR, QUALITY_COLORS } from '../fale/hud';
import type { Land, MarketNpc } from '../land/types';
import { copiesOf, CURSE_IDS, CURSES, FIND_IDS, FINDS, lootOf, scaleText, WEAPON_FINDS, type ChestKind, type CurseId, type LootId } from '../sim/expedition/finds';
import type { GateKind } from '../sim/expedition/state';
import { REIGN_NAMES } from '../sim/expedition/throne';
import { WARDEN_NAMES } from '../sim/expedition/wardens';
import type { MineView, RunView, TravellerView } from '../sim/expedition/wire';
import { isGuarding, type Arms, type WeaponId } from '../sim/player';
import { create } from '../ui/dom';
import { icon } from '../ui/menu/kit';
import { lootIcon } from './lootIcons';

export interface RunFrame {
  view: RunView;
  you: number;
  land: Land;
  /** The friend she watches while out. */
  watching: number | null;
  /** Every Broń of hers as her own page has them, ahead of the server. */
  arms: Arms | null;
  canDash: boolean;
}

export const NPC_SELLS: Record<MarketNpc, { name: string; what: string }> = {
  dadi: { name: 'Dadi', what: 'Broń' },
  hulia: { name: 'Hulia', what: 'zupa i leczenie Klątw' },
  sovereign: { name: 'Sovereign', what: 'Znaleziska' },
  artist: { name: 'Uliczny artysta', what: 'Hazard' },
  safed: { name: 'Safed', what: 'Kupony za Znaleziska i Broń' },
};
export const REFUSED = { brushes: 'Za mało Pędzli.', full: 'Nie uniesiesz tego więcej.', far: 'Podejdź bliżej straganu.' } as const;
/** Big words as each Próg trudności begins. */
export const THRESHOLD_NEWS: readonly string[] = THRESHOLDS.map(({ name }) => name);
const THRESHOLD_COLORS = [COLORS.mint, COLORS.muted2, COLORS.orange, COLORS.red] as const;
export const GATE_NAMES: Record<GateKind, string> = { onward: 'Dalej w drogę', market: 'Nocny targ', throne: 'Sala Tronowa' };
const CHEST_NAMES: Record<ChestKind, string> = { small: 'Mała Skrzynka', large: 'Duża Skrzynka', cursed: 'Przeklęta Skrzynka', deposit: 'Depozyt' };

/** What she has, as rows with what each does in short; `full` in the menu over the game, with how it adds up. */
export function findRows(mine: MineView, full = false): HTMLElement[] {
  const row = (id: LootId | 'curse', name: string, count: number, text: string, color: string): HTMLElement => {
    const node = create('div', { className: 'run-find' }, lootIcon(id, 2), create('span', {}, create('b', {}, count > 1 ? `${name} ×${count}` : name), create('small', {}, text)));
    node.style.setProperty('--quality', color);
    return node;
  };
  return [
    ...FIND_IDS.flatMap((id) => (mine.finds[id] ? [row(id, FINDS[id].name, mine.finds[id], `${full ? `${FINDS[id].text} ${scaleText(id)}` : FINDS[id].short}${mine.finds[id] > copiesOf(mine.finds, id) ? ` Nadmiar weźmie Safed.` : ''}`, QUALITY_COLORS[FINDS[id].quality])] : [])),
    ...CURSE_IDS.flatMap((id) => (mine.curses[id] ? [row('curse', CURSES[id].name, mine.curses[id], CURSES[id].text, CURSE_COLOR)] : [])),
  ];
}

const countOf = (mine: MineView): number => [...Object.values(mine.finds), ...Object.values(mine.curses)].reduce((sum, count) => sum + count, 0);

export class RunHud extends TeamHud {
  private readonly me = new Part(create('div', { className: 'fh-me fale-plate' }));
  private readonly meState = new Part(create('div', { className: 'fh-me-state' }));
  private readonly mates = new Part(create('div', { className: 'fh-mates' }));
  private readonly phase = new Part(create('div', { className: 'fh-phase' }));
  private readonly bosses = new Part(create('div', { className: 'run-bosses' }));
  private readonly gates = new Part(create('div', { className: 'run-gates' }));
  private readonly beaten = new Part(create('div', { className: 'fh-points fale-plate' }));
  private readonly slots = new Part(create('div', { className: 'run-slots' }));
  private readonly vanish = new Part(create('div', { className: 'run-vanish' }));
  private readonly bag = new Part(create('div', { className: 'run-bag' }));
  private readonly bagButton = new Part(create('button', { type: 'button', className: 'fh-ups-button fale-plate' }));
  private readonly bagPanel = new Part(create('div', { className: 'fh-ups-panel fale-plate run-panel', role: 'dialog' }));
  private bagOpen = false;
  private brushes = -1;

  constructor(actions: TeamActions) {
    super(actions);
    this.bagButton.node.addEventListener('click', () => this.setBagOpen(!this.bagOpen));
    this.bagPanel.node.setAttribute('aria-label', 'Twoje Znaleziska');
    this.setBagOpen(false);
    this.root.id = 'run-hud';
    this.root.classList.add('run-hud');
    this.root.append(
      this.world,
      create('div', { className: 'fh-left' }, this.me.node, create('div', { className: 'fh-ups run-ups' }, this.bagButton.node, this.bagPanel.node), this.meState.node, this.mates.node),
      create('div', { className: 'fh-center' }, this.phase.node, this.bosses.node, this.gates.node, this.toasts, this.find, this.count.node),
      create('div', { className: 'fh-right' }, this.beaten.node, this.wheelButton, this.menuButton),
      create('div', { className: 'fh-gear' }, this.bag.node, this.slots.node, this.vanish.node),
    );
    this.attach();
  }

  override setVisible(visible: boolean): void {
    super.setVisible(visible);
    if (visible) return;
    this.brushes = -1;
    this.setBagOpen(false);
    for (const part of [this.me, this.meState, this.mates, this.phase, this.bosses, this.gates, this.beaten, this.slots, this.vanish, this.bag, this.bagButton, this.bagPanel]) part.clear();
  }

  /** Something new in her bag: its picture pops. */
  found(loot: LootId, curse: CurseId | null): void {
    // The part is drawn again in the next frame, with the new thing in it.
    requestAnimationFrame(() => {
      for (const id of [loot, ...(curse ? ['curse'] : [])]) {
        const node = this.bag.node.querySelector(`[data-loot="${id}"]`);
        if (node) replay(node, 'pop');
      }
    });
  }

  render(frame: RunFrame, delta: number): void {
    const { view, you, land } = frame;
    const me = view.players[you];
    if (!me) return;
    this.drawMe(me, frame);
    this.drawMates(frame);
    this.drawPhase(view, land);
    this.drawBosses(view);
    this.drawGates(view);
    this.beaten.draw(String(view.beaten), () => [uiIcon('vampire', { alt: 'Pokonane wampiry' }), create('b', {}, String(view.beaten))]);
    this.drawArms(frame);
    this.drawBag(view.mine);
    if (view.phase === 'countdown') {
      const seconds = Math.ceil(view.phaseLeft / 1000);
      this.count.draw(`count-${seconds}`, () => [
        create('span', { className: 'fh-kicker fale-plate' }, 'WYPRAWA RUSZA'),
        create('span', { className: 'fh-big' }, seconds > 0 ? String(seconds) : 'Start!'),
        create('span', { className: 'fh-tip fale-plate' }, uiIcon('brush'), 'Pokonuj wampiry, otwieraj Skrzynki i znajdź Posąg.'),
      ]);
    } else this.drawShout(delta);
  }

  private setBagOpen(open: boolean): void {
    this.bagOpen = open;
    this.bagPanel.node.hidden = !open;
    this.bagButton.node.setAttribute('aria-expanded', String(open));
    this.bagButton.node.classList.toggle('on', open);
  }

  private drawMe(me: TravellerView, { view, you, watching }: RunFrame): void {
    const { mine } = view;
    this.me.node.classList.toggle('crowded', me.maxHearts > 5);
    this.me.draw(JSON.stringify([me.hearts, me.maxHearts, mine.onions, mine.brushes, you, me.classId]), () => [
      playerNumber(you, 'l'),
      ...classMark(me.classId),
      hearts(me.hearts, me.maxHearts),
      create('b', { className: 'fh-heart-count', ariaHidden: 'true' }, `${heartCount(me.hearts)}/${me.maxHearts}`),
      uiIcon('onion', { alt: mine.onions > 0 ? 'Cebula' : 'Brak Cebuli', className: mine.onions > 0 ? '' : 'off' }),
      divider(),
      uiIcon('brush', { alt: 'Pędzle' }),
      create('b', { className: 'fh-brushes' }, String(mine.brushes)),
    ]);
    if (this.brushes !== mine.brushes) {
      const count = this.me.node.querySelector('.fh-brushes');
      if (this.brushes >= 0 && count) replay(count, 'pop');
      this.brushes = mine.brushes;
    }
    const friend = watching === null ? null : view.players[watching];
    drawState(
      this.meState,
      me.away > 0 || me.state === 'standing'
        ? null
        : me.state === 'downed'
          ? me.rising
            ? { text: 'Cebula: zaraz wstajesz', bar: null, kind: 'good' }
            : { text: `POWALONA · ${Math.ceil(me.downedLeft / 1000)} s`, bar: me.downedLeft / WAVES.downed, kind: 'bad', hint: 'Czekaj na wskrzeszenie' }
          : { text: me.arriving ? 'Wchodzisz do gry w następnej Krainie' : 'Wracasz w następnej Krainie', bar: null, kind: 'plain', hint: friend ? `Oglądasz: ${friend.nick} · ${keyLabel('left')} ${keyLabel('right')} zmienia` : '' },
    );
  }

  private drawMates({ view, you }: RunFrame): void {
    const rows = view.players.flatMap((player, index): MateRow[] => {
      if (index === you) return [];
      const status =
        player.left !== null
          ? { text: player.arriving ? 'dołącza w następnej Krainie' : 'poza Wyprawą', kind: 'gone' }
          : player.away > 0
            ? { text: `poza grą · ${Math.ceil(player.away / 1000)} s`, kind: 'gone' }
            : player.state === 'downed'
              ? player.rising
                ? { text: 'Cebula: wstaje', kind: 'good' }
                : { text: `DO WSKRZESZENIA · ${Math.ceil(player.downedLeft / 1000)} s`, kind: 'bad', bar: Math.round((player.downedLeft / WAVES.downed) * 50) / 50 }
              : player.state === 'out'
                ? { text: 'wraca w następnej Krainie', kind: 'gone' }
                : { text: '', kind: 'plain' };
      return [{ index, nick: player.nick, classId: player.classId, hearts: player.hearts, maxHearts: player.maxHearts, standing: player.state === 'standing' && player.away === 0, ...status }];
    });
    drawMateRows(this.mates, rows, this.signals);
  }

  /** The time that counts, the Próg trudności and where they are. */
  private drawPhase(view: RunView, land: Land): void {
    const still = land.stage === 'market';
    this.phase.draw(JSON.stringify([view.time, view.threshold, land.id, view.completed, view.statue?.state]), () => {
      const name = create('b', { className: 'run-threshold' }, THRESHOLDS[view.threshold]?.name ?? '');
      name.style.color = THRESHOLD_COLORS[view.threshold] ?? THRESHOLD_COLORS[0];
      const task = still ? 'czas stoi' : land.stage === 'throne' ? 'finał' : view.statue?.state === 'awake' ? 'pokonaj Strażnika' : view.statue?.state === 'beaten' ? 'idź do Bramy' : 'znajdź Posąg';
      return [
        create(
          'div',
          { className: 'fh-phase-plate fale-plate' },
          create('span', { className: 'fh-phase-row' }, uiIcon('hourglass', { alt: 'Czas' }), create('b', { className: 'run-clock' }, clock(view.time)), name),
          create('span', { className: 'fh-phase-row small' }, create('b', {}, land.stage === 'market' || land.stage === 'throne' ? land.name : `${view.completed + 1}. ${land.name}`), create('span', { className: 'run-task' }, task)),
        ),
      ];
    });
  }

  private drawBosses(view: RunView): void {
    const bosses = view.foes.filter(({ warden }) => warden !== null);
    this.bosses.draw(JSON.stringify(bosses.map(({ warden, life, plate, phase }) => [warden, life, plate, phase])), () =>
      bosses.map(({ warden, life, plate, phase }) => {
        const bar = create('span', { className: 'fh-boss-bar' }, create('span'));
        (bar.firstElementChild as HTMLElement).style.width = `${life}%`;
        bar.setAttribute('role', 'img');
        bar.setAttribute('aria-label', `Zostało ${life}% życia`);
        if (plate > 0) {
          const armour = create('i', { className: 'run-plate' });
          armour.style.width = `${plate}%`;
          bar.append(armour);
        }
        return create('div', { className: 'run-boss fale-plate' }, create('span', { className: 'fh-phase-row' }, create('b', {}, WARDEN_NAMES[warden!]), ...(warden === 'izabela' ? [create('span', { className: 'run-task' }, REIGN_NAMES[phase] ?? '')] : [])), bar);
      }),
    );
  }

  /** How many are ready to go, once anybody is. */
  private drawGates(view: RunView): void {
    const ready = view.gates.reduce((sum, { votes }) => sum + votes, 0);
    if (ready === 0 && view.gateLeft === null) {
      this.gates.clear();
      return;
    }
    this.gates.draw(JSON.stringify([ready, view.voters, view.gateLeft]), () => [
      create('div', { className: 'run-ready fale-plate' }, uiIcon('check'), create('b', {}, `Przy Bramie ${ready}/${view.voters}`), ...(view.gateLeft === null ? [] : [create('span', {}, `ruszacie za ${Math.ceil(view.gateLeft / 1000)} s`)])),
    ]);
  }

  /** Both places for a Broń; the shade over each goes with its cooldown, frame by frame. */
  private drawArms({ arms, view, canDash }: RunFrame): void {
    const { mine } = view;
    if (!arms) return this.slots.clear();
    const held = arms.slots[arms.active];
    // Neither the light nor a HeadCrasher stops the Ruchome kołki.
    const stopped = held === 'spikes' ? null : arms.disarmed ? 'HEADCRASHER™: TYLKO KOŁKI' : arms.blockedLeft > 0 ? 'ŚWIATŁO GASI BROŃ' : null;
    const other = 1 - arms.active;
    const spare = arms.slots[other];
    const name = (weapon: WeaponId | null | undefined): string => (weapon ? WEAPON_FINDS[weapon].name : 'Puste ręce');
    const picture = (weapon: WeaponId | null | undefined, at: number): HTMLElement => {
      const shade = create('i', { className: 'run-shade' });
      shade.dataset['slot'] = String(at);
      return create('span', { className: 'run-arm' }, ...(weapon ? [lootIcon(weapon, 3)] : []), shade);
    };
    this.slots.draw(JSON.stringify([arms.slots, arms.active, stopped, keyLabel('swap'), keyLabel('breath')]), () => [
      actionSlot(stopped ?? name(held), 'breath', picture(held, arms.active), stopped || !held ? 'empty' : 'chosen'),
      ...(spare ? [actionSlot('Zmień Broń', 'swap', picture(spare, other), 'plain')] : []),
    ]);
    this.slots.node.querySelectorAll<HTMLElement>('.run-shade').forEach((shade) => {
      const at = Number(shade.dataset['slot']);
      shade.style.height = `${Math.round(Math.min(1, arms.waits[at]! / Math.max(1, arms.cooldowns[at]!)) * 100)}%`;
    });
    const owned = (mine.finds.vanish ?? 0) > 0;
    const blocks = held === 'sword';
    const guarding = isGuarding(arms);
    const blockWait = blocks && !guarding ? Math.ceil(arms.guardWait / 1000) : 0;
    this.vanish.draw(JSON.stringify([owned, mine.vanish, mine.vanishWait, canDash, blocks, guarding, blockWait, stopped, keyLabel('vanish'), keyLabel('dash'), keyLabel('block')]), () => [
      ...(blocks ? [actionSlot('Blok', 'block', uiIcon('block', { scale: 4 }), stopped ? 'empty' : guarding ? 'chosen' : blockWait > 0 ? 'wait' : 'plain', blockWait > 0 ? String(blockWait) : '')] : []),
      actionSlot('Zryw', 'dash', uiIcon('red', { scale: 4 }), canDash ? 'red' : 'wait'),
      ...(owned
        ? [actionSlot('Zniknięcie', 'vanish', lootIcon('vanish', 3), mine.vanish > 0 ? 'active' : mine.vanishWait > 0 ? 'wait' : 'blue', mine.vanish > 0 ? `${mine.vanish} s` : mine.vanishWait > 0 ? String(mine.vanishWait) : '')]
        : []),
    ]);
  }

  private drawBag(mine: MineView): void {
    const key = JSON.stringify([mine.finds, mine.curses, mine.plate]);
    const count = countOf(mine);
    this.bag.draw(key, () => {
      const chip = (id: LootId | 'curse', number: number): HTMLElement => {
        const { name, short } = id === 'curse' ? { name: 'Klątwy', short: CURSE_IDS.filter((curse) => mine.curses[curse]).map((curse) => CURSES[curse].name).join(', ') } : lootOf(id);
        const node = create('span', { className: 'run-chip' }, create('span', { className: 'run-chip-tip' }, create('b', {}, name), short), lootIcon(id, FIND_IDS.filter((find) => mine.finds[find]).length > 20 ? 1 : 2), ...(id === 'plate' ? [create('b', {}, `${mine.plate}/${number}`)] : number > 1 ? [create('b', {}, String(number))] : []));
        node.dataset['loot'] = id;
        node.style.setProperty('--quality', id === 'curse' ? CURSE_COLOR : QUALITY_COLORS[lootOf(id).quality]);
        return node;
      };
      const curses = Object.values(mine.curses).reduce((sum, number) => sum + number, 0);
      return [...FIND_IDS.flatMap((id) => (mine.finds[id] ? [chip(id, mine.finds[id])] : [])), ...(curses > 0 ? [chip('curse', curses)] : [])];
    });
    (this.bagButton.node.parentElement as HTMLElement).hidden = count === 0;
    if (count === 0 && this.bagOpen) this.setBagOpen(false);
    this.bagButton.draw(String(count), () => [uiIcon('bag', { alt: '' }), create('span', {}, 'Znaleziska'), create('b', {}, String(count))]);
    this.bagPanel.draw(key, () => {
      const close = create('button', { type: 'button', className: 'fh-ups-close' }, icon('close', 16));
      close.setAttribute('aria-label', 'Zamknij');
      close.addEventListener('click', () => this.setBagOpen(false));
      return [create('div', { className: 'fh-ups-head' }, create('span', { className: 'fale-caption' }, 'TWOJE ZNALEZISKA'), close), create('div', { className: 'fh-ups-list' }, ...findRows(mine))];
    });
  }
}

/** What to press here. */
export function pressLabel(...content: (Node | string)[]): HTMLElement {
  return create('div', { className: 'fh-prompt' }, create('span', { className: 'fale-key' }, keyLabel('interact')), ...content);
}

export const stallLabel = (name: string): HTMLElement => create('div', { className: 'fh-station' }, name);

export function chestLabel(kind: ChestKind, price: number, here: boolean, enough: boolean): HTMLElement {
  const cost = price === 0 ? ['za darmo'] : [uiIcon('brush', { alt: 'Pędzle' }), String(price)];
  if (here) return pressLabel(`${CHEST_NAMES[kind]}: `, ...cost, ...(enough ? [] : [create('span', { className: 'run-short' }, 'za mało')]));
  return create('div', { className: `run-price ${kind}${enough ? '' : ' short'}` }, ...(kind === 'cursed' ? ['Klątwa w środku'] : kind === 'deposit' ? [uiIcon('brush', { alt: 'Pędzle' }), 'za darmo'] : cost));
}

/** Always with its name: whoever wants it takes it. */
export function dropLabel(loot: LootId, curse: CurseId | null, here: boolean): HTMLElement {
  const { name, quality, short } = lootOf(loot);
  const title = create('b', {}, name);
  title.style.color = QUALITY_COLORS[quality];
  const node = create('div', { className: `run-drop${here ? ' here' : ''}` }, create('span', { className: 'run-drop-name' }, ...(here ? [create('span', { className: 'fale-key' }, keyLabel('interact'))] : []), title));
  if (curse) node.append(create('span', { className: 'run-cursed' }, `+ ${CURSES[curse].name}`));
  if (here) node.append(create('small', {}, short), ...(curse ? [create('small', { className: 'run-cursed' }, CURSES[curse].text)] : []));
  return node;
}

export function gateLabel(kind: GateKind, votes: number, voters: number, here: boolean, voted: boolean): HTMLElement {
  const count = create('span', { className: 'run-votes' }, `${votes}/${voters}`);
  if (here) return pressLabel(voted ? 'Jednak zostaję' : `${GATE_NAMES[kind]}: gotowe`, count);
  return create('div', { className: `run-gate ${kind}` }, create('b', {}, GATE_NAMES[kind]), count);
}

/** Over a Strażnik with nobody on his ledge. */
export const shieldLabel = (): HTMLElement => create('div', { className: 'run-shielded' }, 'Osłona! Stańcie przy Posągu');


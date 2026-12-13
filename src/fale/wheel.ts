/**
 * The wheel of Pingi and emotki (§9; canvas: „Koło pingów i emotek”, „Telefon · koło pingów pod kciukiem”).
 * Computer: hold Q and point with the mouse, let go to send; a short tap of Q leaves it open for a click; 1–9 send at
 * once. Phone: hold the button, slide the thumb, let go to send.
 */
import { WAVES } from '../config/gameplay';
import { keyLabel } from '../core/keys';
import { EMOTES, PINGS, type Signal } from '../sim/signals';
import { create } from '../ui/dom';
import { signalIcon, uiIcon } from './ui';

/** In the order of the keys 1–9. */
export const SIGNALS: Signal[] = [
  ...(Object.keys(PINGS) as (keyof typeof PINGS)[]).map((id): Signal => ({ kind: 'ping', id })),
  ...(Object.keys(EMOTES) as (keyof typeof EMOTES)[]).map((id): Signal => ({ kind: 'emote', id })),
];

const SHORT: Record<string, string> = { here: 'Tutaj', help: 'Pomocy', vampire: 'Wampir', shop: 'Sklep', ready: 'Gotowe', wave: 'Cześć', dance: 'Taniec', thanks: 'Dzięki', oops: 'Ups' };
const HINTS: Record<string, string> = {
  here: 'Znacznik tam, gdzie stoisz.',
  help: 'Strzałka do ciebie u wszystkich.',
  vampire: 'Znacznik na najbliższym wampirze.',
  shop: 'Ikona nad twoją postacią.',
  ready: 'W Przerwie: daj znać, że możesz ruszać.',
  wave: 'Postać macha.',
  dance: 'Postać tańczy.',
  thanks: 'Serduszko w dymku.',
  oops: 'Postać łapie się za głowę.',
};
const label = (signal: Signal): string => (signal.kind === 'ping' ? PINGS[signal.id] : EMOTES[signal.id]);

/** A tap of the key shorter than this leaves the wheel open. */
const TAP = 250;
/** Nearer the middle than this picks nothing. */
const DEAD = 40;

export class SignalWheel {
  readonly root: HTMLElement;
  private readonly send: (signal: Signal) => void;
  private readonly say: (text: string) => void;
  private readonly items: HTMLButtonElement[];
  private readonly info: HTMLElement;
  private readonly charges: HTMLElement;
  private readonly help: HTMLElement;
  private chosen: number | null = null;
  private openedAt = 0;
  /** Holding: the key or the thumb; let go sends. */
  private holding: 'key' | 'pointer' | null = null;
  private moved = false;
  private center = { x: 0, y: 0 };
  /** When she sent each of her last Pingi and emotki. */
  private times: number[] = [];

  /** `say` shows short news, also with the wheel closed. */
  constructor(send: (signal: Signal) => void, say: (text: string) => void) {
    this.send = send;
    this.say = say;
    this.items = SIGNALS.map((signal, index) => {
      const node = create('button', { type: 'button', className: `fw-item ${signal.kind}` }, create('span', { className: 'fw-number' }, String(index + 1)), uiIcon(signalIcon(signal), { scale: 3 }), create('span', { className: 'fw-short' }, SHORT[signal.id] ?? label(signal)));
      node.setAttribute('aria-label', `${index + 1}: ${label(signal)}`);
      node.setAttribute('role', 'menuitem');
      node.addEventListener('pointerenter', () => this.choose(index));
      node.addEventListener('focus', () => this.choose(index));
      node.addEventListener('click', () => this.fire(index));
      return node;
    });
    this.info = create('div', { className: 'fw-info fale-plate' });
    this.charges = create('span', { className: 'fw-charges' });
    this.help = create('div', { className: 'fw-help fale-plate' });
    this.root = create(
      'div',
      { className: 'fale-wheel', hidden: true },
      create('div', { className: 'fw-back' }),
      create('div', { className: 'fw-ring' }, ...this.items),
      this.info,
      this.help,
    );
    this.root.setAttribute('role', 'menu');
    this.root.setAttribute('aria-label', 'Pingi i emotki');
    this.root.addEventListener('pointermove', (event) => this.point(event.clientX, event.clientY));
    // A click on the dimmed game closes it.
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root || (event.target as Element).classList.contains('fw-back')) this.close();
    });
    window.addEventListener('pointermove', (event) => {
      if (this.holding === 'pointer') this.point(event.clientX, event.clientY);
    });
    window.addEventListener('pointerup', () => {
      if (this.holding === 'pointer') this.letGo();
    });
    const controls = document.getElementById('controls');
    if (controls) controls.after(this.root);
    else document.body.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Opens it around the middle of the screen, or at the edge by the thumb on a phone. */
  open(how: 'key' | 'click' | 'pointer', at?: { x: number; y: number }): void {
    const edge = how === 'pointer' && at !== undefined;
    this.root.classList.toggle('edge', edge);
    this.root.hidden = false;
    this.layout(edge ? at : null);
    this.holding = how === 'key' ? 'key' : how === 'pointer' ? 'pointer' : null;
    this.openedAt = performance.now();
    this.moved = false;
    this.choose(this.chosen ?? 0, false);
    this.drawHelp(edge);
  }

  close(): void {
    this.root.hidden = true;
    this.holding = null;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open('click');
  }

  /** The key of the wheel went up. */
  keyUp(): void {
    if (this.holding !== 'key') return;
    this.letGo();
  }

  /** 1–9: at once, open or not. */
  fire(index: number): void {
    const signal = SIGNALS[index];
    if (!signal) return;
    const now = performance.now();
    this.times = this.times.filter((time) => now - time < WAVES.signals.within);
    if (this.times.length >= WAVES.signals.most) {
      this.say('Za dużo Pingów naraz. Poczekaj chwilę.');
      return;
    }
    this.times.push(now);
    this.send(signal);
    this.close();
  }

  private letGo(): void {
    const held = performance.now() - this.openedAt;
    const holding = this.holding;
    this.holding = null;
    // A tap opens it for a click; a hold that pointed at something sends that.
    if (this.moved && this.chosen !== null) this.fire(this.chosen);
    else if (holding === 'pointer' || held >= TAP) this.close();
  }

  private layout(at: { x: number; y: number } | null): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (at) {
      // Inner arc Pingi, outer arc emotki, opening to the left of the thumb.
      // The outer arc must fit, so the middle stays a little off the top and bottom.
      const scale = Math.min(1, height / 390);
      const room = Math.min(height / 2, 190 * scale);
      const middle = { x: Math.min(at.x, width - 40), y: Math.max(room, Math.min(height - room, at.y)) };
      this.center = middle;
      const angles = [-60, -30, 0, 30, 60, -40, -13, 13, 40];
      SIGNALS.forEach((signal, index) => {
        const radius = (signal.kind === 'ping' ? 108 : 180) * scale;
        const angle = (angles[index]! * Math.PI) / 180;
        this.place(index, middle.x - radius * Math.cos(angle), middle.y + radius * Math.sin(angle));
      });
      this.root.style.setProperty('--cx', `${middle.x}px`);
      this.root.style.setProperty('--cy', `${middle.y}px`);
      return;
    }
    this.center = { x: width / 2, y: height / 2 };
    const radius = Math.min(172, height * 0.3);
    this.root.style.setProperty('--cx', `${this.center.x}px`);
    this.root.style.setProperty('--cy', `${this.center.y}px`);
    this.root.style.setProperty('--r', `${radius}px`);
    SIGNALS.forEach((_, index) => {
      const angle = (index * 2 * Math.PI) / SIGNALS.length;
      this.place(index, this.center.x + radius * Math.sin(angle), this.center.y - radius * Math.cos(angle));
    });
  }

  private place(index: number, x: number, y: number): void {
    const item = this.items[index]!;
    item.style.left = `${Math.round(x)}px`;
    item.style.top = `${Math.round(y)}px`;
    item.dataset['x'] = String(x);
    item.dataset['y'] = String(y);
  }

  /** The item nearest the pointer, once it is away from the middle. */
  private point(x: number, y: number): void {
    if (!this.isOpen) return;
    if (Math.hypot(x - this.center.x, y - this.center.y) < DEAD) return;
    let best = -1;
    let distance = Infinity;
    this.items.forEach((item, index) => {
      const away = Math.hypot(Number(item.dataset['x']) - x, Number(item.dataset['y']) - y);
      if (away < distance) {
        distance = away;
        best = index;
      }
    });
    if (best >= 0) {
      this.moved = true;
      this.choose(best);
    }
  }

  private choose(index: number, user = true): void {
    if (user) this.moved = true;
    this.chosen = index;
    const signal = SIGNALS[index]!;
    this.items.forEach((item, at) => item.classList.toggle('on', at === index));
    const angle = (index * 360) / SIGNALS.length;
    this.root.style.setProperty('--turn', `${angle - 20}deg`);
    this.info.replaceChildren(
      create('span', { className: `fw-info-icon ${signal.kind}` }, uiIcon(signalIcon(signal), { scale: 4 })),
      create(
        'span',
        { className: 'fw-info-text' },
        create('small', { className: signal.kind }, signal.kind === 'ping' ? 'PING · WIDAĆ NA MAPIE' : 'EMOTKA · ANIMACJA POSTACI'),
        create('b', {}, label(signal)),
        create('span', {}, HINTS[signal.id] ?? ''),
      ),
    );
    this.drawCharges();
  }

  private drawCharges(): void {
    const now = performance.now();
    this.times = this.times.filter((time) => now - time < WAVES.signals.within);
    const left = WAVES.signals.most - this.times.length;
    this.charges.replaceChildren(...Array.from({ length: WAVES.signals.most }, (_, index) => create('span', { className: index < left ? 'on' : '' })));
  }

  private drawHelp(edge: boolean): void {
    this.drawCharges();
    this.help.replaceChildren(
      ...(edge
        ? [create('span', {}, 'Przytrzymaj, przesuń kciuk, ', create('b', {}, 'puść = wyślij'))]
        : [
            create('span', { className: 'fw-legend' }, create('b', { className: 'ping' }, 'PINGI · 1–5'), ' znacznik w świecie'),
            create('span', { className: 'fw-legend' }, create('b', { className: 'emote' }, 'EMOTKI · 6–9'), ' animacja postaci'),
            create('span', {}, create('span', { className: 'fale-key' }, keyLabel('wheel')), ' przytrzymaj i wskaż myszą · 1–9 od razu'),
          ]),
      create('span', { className: 'fw-charge-row' }, 'Pingi', this.charges),
    );
  }
}

import { BLANK, BRUSHES, emptyCells, HEIGHT, mix, MIXES, PALETTE, rewardFor, stroke, WIDTH, type Cells } from '../paint/drawing';
import { create } from './dom';
import type { Screens } from './screens';

const MAX_UNDO = 30;

/** Everything on the easel; it stays while Safed talks in between. */
export interface PaintState {
  cells: Cells;
  color: string;
  size: number;
  /** Mixed colours at hand, newest first. */
  mixes: string[];
  mixing: boolean;
  undo: Cells[];
}

export const newPaintState = (): PaintState => ({ cells: emptyCells(), color: PALETTE[0]!.color, size: BRUSHES[1]!, mixes: [], mixing: false, undo: [] });

export interface PaintOptions {
  title: string;
  subject: string;
  /** Safed pays for it; a gift for a friend shows no reward. */
  paid?: boolean;
  /** The painting is handed over. */
  onDone: () => void;
  onLeave: () => void;
}

const rewardText = (reward: number): string => (reward === 0 ? 'Za mało farby na obraz.' : `Nagroda: ${reward} Pędzli`);

/** The easel: a canvas painted with a finger or the mouse, eight colours that mix like paint, four brushes. */
export function showPaint(screens: Screens, state: PaintState, { title, subject, paid = true, onDone, onLeave }: PaintOptions): void {
  const canvas = create('canvas', { className: 'canvas', width: WIDTH, height: HEIGHT });
  canvas.setAttribute('aria-label', `Płótno: ${subject}`);
  const context = canvas.getContext('2d');
  const reward = create('p', { className: 'reward' });
  const current = create('span', { className: 'current' });
  const swatches = create('div', { className: 'swatches' });
  const mixes = create('div', { className: 'swatches mixes' });
  const sizes = create('div', { className: 'sizes' });

  const tool = (label: string, onSelect: () => void, className = ''): HTMLButtonElement => {
    const button = create('button', { type: 'button', className }, label);
    button.addEventListener('click', onSelect);
    return button;
  };
  const mixButton = tool('Mieszaj', () => {
    state.mixing = !state.mixing;
    update();
  }, 'toggle');
  const undoButton = tool('Cofnij', () => {
    const last = state.undo.pop();
    if (last) state.cells = last;
    update();
  });
  const clearButton = tool('Wyczyść', () => {
    remember();
    state.cells = emptyCells();
    update();
  });

  const remember = (): void => {
    state.undo.push([...state.cells]);
    if (state.undo.length > MAX_UNDO) state.undo.shift();
  };

  /** A colour from the palette or the mixes: taken as it is, or poured into the current one. */
  const choose = (color: string): void => {
    if (state.mixing && color !== state.color) {
      state.color = mix(state.color, color);
      state.mixes = [state.color, ...state.mixes.filter((other) => other !== state.color)].slice(0, MIXES);
    } else {
      state.color = color;
    }
    update();
  };
  const swatch = (color: string, name: string): HTMLButtonElement => {
    const button = tool('', () => choose(color), 'swatch');
    button.style.backgroundColor = color;
    button.title = name;
    button.setAttribute('aria-label', name);
    button.setAttribute('aria-pressed', String(color === state.color));
    return button;
  };

  const draw = (): void => {
    if (!context) return;
    state.cells.forEach((cell, index) => {
      context.fillStyle = cell ?? BLANK;
      context.fillRect(index % WIDTH, Math.floor(index / WIDTH), 1, 1);
    });
  };
  const update = (): void => {
    draw();
    const value = rewardFor(state.cells);
    reward.textContent = paid || value === 0 ? rewardText(value) : 'Gotowy do oddania.';
    current.style.backgroundColor = state.color;
    swatches.replaceChildren(...PALETTE.map(({ color, name }) => swatch(color, name)));
    // Empty places show how many mixes can be kept.
    mixes.replaceChildren(
      ...Array.from({ length: MIXES }, (_, index) => {
        const color = state.mixes[index];
        return color === undefined ? create('span', { className: 'slot' }) : swatch(color, 'Zmieszany kolor');
      }),
    );
    sizes.replaceChildren(
      ...BRUSHES.map((size) => {
        const button = tool('', () => {
          state.size = size;
          update();
        }, 'size');
        button.append(create('span', { className: 'dot' }));
        button.style.setProperty('--size', String(size));
        button.setAttribute('aria-label', `Pędzel ${size}`);
        button.setAttribute('aria-pressed', String(size === state.size));
        return button;
      }),
    );
    mixButton.setAttribute('aria-pressed', String(state.mixing));
    mixButton.textContent = state.mixing ? 'Mieszam…' : 'Mieszaj';
    undoButton.disabled = state.undo.length === 0;
  };

  // ---- Painting with a finger or the mouse ----
  let last: { x: number; y: number } | null = null;
  const cellAt = ({ clientX, clientY }: PointerEvent): { x: number; y: number } => {
    const box = canvas.getBoundingClientRect();
    return {
      x: ((clientX - box.left - canvas.clientLeft) / canvas.clientWidth) * WIDTH,
      y: ((clientY - box.top - canvas.clientTop) / canvas.clientHeight) * HEIGHT,
    };
  };
  const paint = (to: { x: number; y: number }): void => {
    stroke(state.cells, last ?? to, to, state.size, state.color);
    last = to;
    draw();
  };
  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // The pointer has already gone; the stroke ends at the edge of the canvas.
    }
    remember();
    last = null;
    paint(cellAt(event));
  });
  canvas.addEventListener('pointermove', (event) => {
    if (last !== null) paint(cellAt(event));
  });
  const end = (): void => {
    if (last === null) return;
    last = null;
    update();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  const tools = create(
    'div',
    { className: 'tools' },
    reward,
    swatches,
    create('div', { className: 'row' }, current, mixButton),
    mixes,
    sizes,
    create('div', { className: 'row' }, undoButton, clearButton),
  );
  screens.show({
    id: 'paint',
    title,
    text: [`Temat: ${subject}`],
    body: create('div', { className: 'easel-work' }, canvas, tools),
    backdrop: 'dim',
    onBack: onLeave,
    buttons: [],
    footer: [
      { label: 'Oddaj obraz', onSelect: onDone },
      { label: 'Odejdź', onSelect: onLeave },
    ],
  });
  update();
}

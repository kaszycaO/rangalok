import { TILE } from '../config/gameplay';
import { BLOCK_MAX, OWN_GROUP, TEXTURE_FRAMES, TEXTURE_SIZE } from '../level/own';
import type { OwnBlock, OwnTexture } from '../level/types';
import { LEVEL_ID } from '../level/validate';
import { create } from '../ui/dom';

/** Drawing an own Tekstura (16 frames, one for every set of exposed sides) or a Klocek, pixel by pixel. */

export type PixelWork =
  | { kind: 'texture'; id: string | null; value: OwnTexture | null }
  | { kind: 'block'; id: string | null; value: OwnBlock | null };

export type PixelResult = { kind: 'texture'; id: string; value: OwnTexture } | { kind: 'block'; id: string; value: OwnBlock };

interface Options {
  /** Ids a new one may not take: the game's and the other own ones. */
  taken: ReadonlySet<string>;
  /** Stores it; returns why it could not, or null. The window stays open until it can. */
  save: (result: PixelResult) => Promise<string | null>;
}

type PixelTool = 'pencil' | 'eraser' | 'fill' | 'picker';

const TOOLS: [PixelTool, string, string][] = [
  ['pencil', 'Ołówek', 'P'],
  ['eraser', 'Gumka', 'E'],
  ['fill', 'Wiadro', 'F'],
  ['picker', 'Pipeta', 'K'],
];
/** Colours of the game's look, to start from. */
const PALETTE = [
  '#1b0b1e', '#3a0f35', '#5d1c55', '#7a3a7a', '#9a92a4', '#cfc6d2', '#fff1d6', '#ffffff',
  '#e2246f', '#ff4f6d', '#c2173f', '#b4513a', '#8a6a3a', '#e8d3a0', '#fdb51e', '#ffd23f',
  '#2f7d5a', '#5aa469', '#8fe0b0', '#2f7fd8', '#7cc4ff', '#4a4a5a', '#6b6b7b', '#000000',
];
const FRAME_SCALE = 8;
const GAP = 10;
/** Frames of a Tekstura are shown four in a row. */
const PER_ROW = 4;
const MAX_UNDO = 50;
const EDGE = '#ffb31a';
/** A little room seen in the preview: '#' painted with the Tekstura. */
const SAMPLE = ['..####..', '.######.', '########', '###..###', '########'];

const slug = (text: string): string =>
  text.toLocaleLowerCase('pl').replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const hex = (r: number, g: number, b: number): string => `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

export function openPixelEditor(work: PixelWork, { taken, save }: Options): void {
  const isTexture = work.kind === 'texture';
  const initial = work.value;
  let width = isTexture ? TEXTURE_SIZE.width : (work.value as OwnBlock | null)?.width ?? 1;
  let height = isTexture ? TEXTURE_SIZE.height : (work.value as OwnBlock | null)?.height ?? 1;
  /** The picture itself, at its real size. */
  let pixels = create('canvas', { width: isTexture ? width : width * TILE, height: isTexture ? height : height * TILE });
  const ctx = (): CanvasRenderingContext2D => pixels.getContext('2d', { willReadFrequently: true })!;
  let tool: PixelTool = 'pencil';
  let color = '#e8d3a0';
  let frame = 0;
  let copied: ImageData | null = null;
  const undo: ImageData[] = [];
  const recent: string[] = [];

  // ---- Fields ----
  const name = create('input', { type: 'text', value: initial?.label ?? '', maxLength: 40, placeholder: isTexture ? 'np. Kafle w kratkę' : 'np. Skrzynia' });
  const idField = create('input', { type: 'text', value: work.id ?? '', disabled: work.id !== null, placeholder: 'z nazwy' });
  let idTouched = work.id !== null;
  idField.addEventListener('input', () => (idTouched = true));
  name.addEventListener('input', () => {
    if (!idTouched) idField.value = freeId(slug(name.value));
  });
  const freeId = (base: string): string => {
    if (base === '') return '';
    let id = base;
    for (let number = 2; taken.has(id); number++) id = `${base}-${number}`;
    return id;
  };
  const texture = isTexture ? (initial as OwnTexture | null) : null;
  const group = create('input', { type: 'text', value: texture?.group ?? OWN_GROUP, maxLength: 40 });
  const inset = create('input', { type: 'checkbox', checked: texture?.inset === true });
  const sizeSelect = (value: number): HTMLSelectElement => {
    const select = create('select', {}, ...Array.from({ length: BLOCK_MAX }, (_, index) => create('option', { value: String(index + 1) }, String(index + 1))));
    select.value = String(value);
    select.addEventListener('change', () => resize(Number(widthSelect.value), Number(heightSelect.value)));
    return select;
  };
  const widthSelect = sizeSelect(width);
  const heightSelect = sizeSelect(height);
  const labelled = (text: string, input: HTMLElement): HTMLElement => create('label', {}, create('span', {}, text), input);
  const fields = create(
    'div',
    { className: 'pixel-fields' },
    labelled('Nazwa', name),
    labelled('Id', idField),
    ...(isTexture
      ? [labelled('Grupa', group), create('label', { className: 'check' }, inset, create('span', {}, 'Okno lub drzwi: brzegi także na innej teksturze'))]
      : [labelled('Szerokość (kratki)', widthSelect), labelled('Wysokość (kratki)', heightSelect)]),
  );

  // ---- Tools ----
  const toolButtons = TOOLS.map(([value, label, key]) => {
    const node = create('button', { type: 'button', title: `${label} (${key})` }, label);
    node.addEventListener('click', () => setTool(value));
    node.dataset['tool'] = value;
    return node;
  });
  const setTool = (value: PixelTool): void => {
    tool = value;
    for (const node of toolButtons) node.setAttribute('aria-pressed', String(node.dataset['tool'] === value));
  };
  const picker = create('input', { type: 'color', value: color, title: 'Kolor' });
  picker.addEventListener('input', () => setColor(picker.value));
  const swatches = create('div', { className: 'pixel-palette' });
  const setColor = (value: string): void => {
    color = value;
    picker.value = value;
    if (!PALETTE.includes(value) && !recent.includes(value)) recent.unshift(value);
    recent.splice(8);
    drawSwatches();
    if (tool === 'eraser' || tool === 'picker') setTool('pencil');
  };
  const drawSwatches = (): void => {
    swatches.replaceChildren(
      ...[...PALETTE, ...recent].map((value) => {
        const node = create('button', { type: 'button', className: 'swatch', title: value });
        node.style.background = value;
        node.setAttribute('aria-pressed', String(value === color));
        node.addEventListener('click', () => setColor(value));
        return node;
      }),
    );
  };
  const action = (label: string, onClick: () => void, title = ''): HTMLButtonElement => {
    const node = create('button', { type: 'button', title }, label);
    node.addEventListener('click', onClick);
    return node;
  };
  const upload = create('input', { type: 'file', accept: 'image/png', hidden: true });
  const tools = create(
    'div',
    { className: 'bar pixel-tools' },
    ...toolButtons,
    picker,
    action('Cofnij', () => back(), 'Ctrl+Z'),
    ...(isTexture
      ? [
          action('Kopiuj klatkę', () => (copied = ctx().getImageData(frame * TILE, 0, TILE, TILE)), 'Zaznaczoną klatkę'),
          action('Wklej', () => paste([frame]), 'Do zaznaczonej klatki'),
          action('Wklej do wszystkich', () => paste([...Array(TEXTURE_FRAMES).keys()]), 'Do każdej klatki: dalej dorysuj brzegi'),
        ]
      : []),
    action('Wgraj PNG', () => upload.click()),
    upload,
  );

  // ---- Canvases ----
  const board = create('canvas', { className: 'pixel-board' });
  const preview = create('canvas', { className: 'pixel-preview' });
  const message = create('p', { className: 'hint pixel-message' });
  const help = create(
    'p',
    { className: 'hint' },
    isTexture
      ? 'Każda klatka to ta sama kratka z inną stroną odsłoniętą: pomarańczowa kreska pokazuje, gdzie jest brzeg. Klatka 0 to środek ściany. Kliknij klatkę, żeby ją zaznaczyć do kopiowania. Prawy przycisk wymazuje.'
      : 'Klocek stoi jak Teren ze wszystkich stron. Puste piksele są przezroczyste. Prawy przycisk wymazuje.',
  );

  const layout = (): { scale: number; cell: (index: number) => { x: number; y: number } } => {
    if (isTexture) {
      return { scale: FRAME_SCALE, cell: (index) => ({ x: (index % PER_ROW) * (TILE * FRAME_SCALE + GAP) + GAP, y: Math.floor(index / PER_ROW) * (TILE * FRAME_SCALE + GAP) + GAP }) };
    }
    const scale = Math.max(4, Math.floor(384 / (Math.max(width, height) * TILE)));
    return { scale, cell: () => ({ x: GAP, y: GAP }) };
  };

  const fitBoard = (): void => {
    const { scale } = layout();
    if (isTexture) {
      board.width = PER_ROW * (TILE * scale + GAP) + GAP;
      board.height = (TEXTURE_FRAMES / PER_ROW) * (TILE * scale + GAP) + GAP;
    } else {
      board.width = pixels.width * scale + 2 * GAP;
      board.height = pixels.height * scale + 2 * GAP;
    }
  };

  const draw = (): void => {
    const c = board.getContext('2d')!;
    const { scale, cell } = layout();
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#2b082b';
    c.fillRect(0, 0, board.width, board.height);
    const parts = isTexture ? TEXTURE_FRAMES : 1;
    for (let index = 0; index < parts; index++) {
      const { x, y } = cell(index);
      const w = isTexture ? TILE : pixels.width;
      const h = isTexture ? TILE : pixels.height;
      // A checkerboard shows what is see-through.
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          c.fillStyle = (px + py) % 2 === 0 ? '#3c3a44' : '#4a4853';
          c.fillRect(x + px * scale, y + py * scale, scale, scale);
        }
      }
      c.drawImage(pixels, isTexture ? index * TILE : 0, 0, w, h, x, y, w * scale, h * scale);
      c.strokeStyle = 'rgb(255 255 255 / 0.08)';
      c.beginPath();
      for (let line = 1; line < Math.max(w, h); line++) {
        if (line < w) {
          c.moveTo(x + line * scale + 0.5, y);
          c.lineTo(x + line * scale + 0.5, y + h * scale);
        }
        if (line < h) {
          c.moveTo(x, y + line * scale + 0.5);
          c.lineTo(x + w * scale, y + line * scale + 0.5);
        }
      }
      c.stroke();
      if (isTexture) {
        const size = TILE * scale;
        c.fillStyle = EDGE;
        if (index & 1) c.fillRect(x, y - 4, size, 3);
        if (index & 2) c.fillRect(x + size + 1, y, 3, size);
        if (index & 4) c.fillRect(x, y + size + 1, size, 3);
        if (index & 8) c.fillRect(x - 4, y, 3, size);
        c.strokeStyle = index === frame ? '#fff' : 'rgb(255 255 255 / 0.25)';
        c.lineWidth = index === frame ? 2 : 1;
        c.strokeRect(x - 0.5, y - 0.5, size + 1, size + 1);
        c.lineWidth = 1;
        c.fillStyle = '#d8b8d0';
        c.font = '10px system-ui, sans-serif';
        c.fillText(String(index), x + 2, y + 11);
      }
    }
    drawPreview();
  };

  /** The Tekstura on a small room, each tile with the frame of its exposed sides, as the game picks them. */
  const drawPreview = (): void => {
    const scale = 3;
    const c = preview.getContext('2d')!;
    if (!isTexture) {
      preview.width = pixels.width * scale;
      preview.height = pixels.height * scale;
      c.imageSmoothingEnabled = false;
      c.clearRect(0, 0, preview.width, preview.height);
      c.drawImage(pixels, 0, 0, preview.width, preview.height);
      return;
    }
    preview.width = SAMPLE[0]!.length * TILE * scale;
    preview.height = SAMPLE.length * TILE * scale;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, preview.width, preview.height);
    const solid = (column: number, row: number): boolean => SAMPLE[row]?.[column] === '#';
    SAMPLE.forEach((text, row) => {
      for (let column = 0; column < text.length; column++) {
        if (!solid(column, row)) continue;
        const exposed = (solid(column, row - 1) ? 0 : 1) + (solid(column + 1, row) ? 0 : 2) + (solid(column, row + 1) ? 0 : 4) + (solid(column - 1, row) ? 0 : 8);
        c.drawImage(pixels, exposed * TILE, 0, TILE, TILE, column * TILE * scale, row * TILE * scale, TILE * scale, TILE * scale);
      }
    });
  };

  // ---- Painting ----
  const remember = (): void => {
    undo.push(ctx().getImageData(0, 0, pixels.width, pixels.height));
    if (undo.length > MAX_UNDO) undo.shift();
  };
  const back = (): void => {
    const last = undo.pop();
    if (!last) return;
    if (last.width !== pixels.width || last.height !== pixels.height) {
      pixels = create('canvas', { width: last.width, height: last.height });
      if (!isTexture) {
        width = last.width / TILE;
        height = last.height / TILE;
        widthSelect.value = String(width);
        heightSelect.value = String(height);
        fitBoard();
      }
    }
    ctx().putImageData(last, 0, 0);
    draw();
  };

  /** Where on the picture the pointer is, and in which frame. */
  const at = (event: PointerEvent): { x: number; y: number; frame: number } | null => {
    const box = board.getBoundingClientRect();
    const bx = ((event.clientX - box.left) * board.width) / box.width;
    const by = ((event.clientY - box.top) * board.height) / box.height;
    const { scale, cell } = layout();
    const parts = isTexture ? TEXTURE_FRAMES : 1;
    for (let index = 0; index < parts; index++) {
      const { x, y } = cell(index);
      const w = isTexture ? TILE : pixels.width;
      const h = isTexture ? TILE : pixels.height;
      const px = Math.floor((bx - x) / scale);
      const py = Math.floor((by - y) / scale);
      if (px >= 0 && py >= 0 && px < w && py < h) return { x: (isTexture ? index * TILE : 0) + px, y: py, frame: index };
    }
    return null;
  };

  const setPixel = (x: number, y: number, erase: boolean): void => {
    const c = ctx();
    if (erase) c.clearRect(x, y, 1, 1);
    else {
      c.fillStyle = color;
      c.fillRect(x, y, 1, 1);
    }
  };

  /** The pixels of the same colour joined to the one clicked, within its frame. */
  const fill = (x: number, y: number, frameIndex: number): void => {
    const left = isTexture ? frameIndex * TILE : 0;
    const right = isTexture ? left + TILE : pixels.width;
    const c = ctx();
    const image = c.getImageData(0, 0, pixels.width, pixels.height);
    const { data } = image;
    const offset = (px: number, py: number): number => (py * pixels.width + px) * 4;
    const start = offset(x, y);
    const target = [data[start]!, data[start + 1]!, data[start + 2]!, data[start + 3]!];
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    if (target[0] === r && target[1] === g && target[2] === b && target[3] === 255) return;
    const stack: [number, number][] = [[x, y]];
    const same = (index: number): boolean => data[index] === target[0] && data[index + 1] === target[1] && data[index + 2] === target[2] && data[index + 3] === target[3];
    while (stack.length > 0) {
      const [px, py] = stack.pop()!;
      if (px < left || px >= right || py < 0 || py >= pixels.height) continue;
      const index = offset(px, py);
      if (!same(index)) continue;
      data.set([r, g, b, 255], index);
      stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
    c.putImageData(image, 0, 0);
  };

  let painting: { erase: boolean } | null = null;
  board.addEventListener('contextmenu', (event) => event.preventDefault());
  board.addEventListener('pointerdown', (event) => {
    const point = at(event);
    if (!point) return;
    frame = point.frame;
    const erase = event.button === 2 || tool === 'eraser';
    if (tool === 'picker' || event.altKey) {
      const [r, g, b, a] = ctx().getImageData(point.x, point.y, 1, 1).data;
      if (a) setColor(hex(r!, g!, b!));
      draw();
      return;
    }
    remember();
    if (tool === 'fill' && !erase) fill(point.x, point.y, point.frame);
    else {
      setPixel(point.x, point.y, erase);
      painting = { erase };
      board.setPointerCapture(event.pointerId);
    }
    draw();
  });
  board.addEventListener('pointermove', (event) => {
    if (!painting) return;
    const point = at(event);
    if (!point) return;
    setPixel(point.x, point.y, painting.erase);
    draw();
  });
  const stop = (): void => {
    painting = null;
  };
  board.addEventListener('pointerup', stop);
  board.addEventListener('pointercancel', stop);

  const paste = (frames: number[]): void => {
    if (!copied) {
      message.textContent = 'Najpierw skopiuj klatkę.';
      return;
    }
    remember();
    for (const index of frames) ctx().putImageData(copied, index * TILE, 0);
    draw();
  };

  /** A Klocek of another size keeps what fits, from the top left. */
  const resize = (columns: number, rows: number): void => {
    remember();
    const next = create('canvas', { width: columns * TILE, height: rows * TILE });
    next.getContext('2d')!.drawImage(pixels, 0, 0);
    pixels = next;
    width = columns;
    height = rows;
    fitBoard();
    draw();
  };

  upload.addEventListener('change', async () => {
    const file = upload.files?.[0];
    upload.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const image = await loadImage(url);
      remember();
      const c = ctx();
      if (image.width === pixels.width && image.height === pixels.height) {
        c.clearRect(0, 0, pixels.width, pixels.height);
        c.drawImage(image, 0, 0);
      } else if (isTexture && image.width === TILE && image.height === TILE) {
        // One tile: the same in every frame, to add the edges to.
        c.clearRect(0, 0, pixels.width, pixels.height);
        for (let index = 0; index < TEXTURE_FRAMES; index++) c.drawImage(image, index * TILE, 0);
      } else {
        undo.pop();
        message.textContent = isTexture
          ? `PNG musi mieć ${TEXTURE_SIZE.width}×${TEXTURE_SIZE.height} (16 klatek w rzędzie) albo ${TILE}×${TILE} (jedna kratka).`
          : `PNG musi mieć ${pixels.width}×${pixels.height}: zmień najpierw rozmiar klocka.`;
        return;
      }
      message.textContent = '';
      draw();
    } catch {
      message.textContent = 'Nie udało się wczytać pliku.';
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  // ---- The window ----
  const saveButton = create('button', { type: 'button', className: 'primary' }, 'Zapisz na serwerze');
  const cancel = create('button', { type: 'button' }, 'Anuluj');
  const title = `${isTexture ? 'Tekstura' : 'Klocek'}: ${initial ? initial.label : 'nowa'}`.replace('Klocek: nowa', 'Nowy klocek').replace('Tekstura: nowa', 'Nowa tekstura');
  const dialog = create(
    'dialog',
    { className: 'pixel-dialog' },
    create('h2', {}, title),
    fields,
    tools,
    swatches,
    create('div', { className: 'pixel-work' }, board, create('div', { className: 'pixel-side' }, create('span', { className: 'caption' }, 'Podgląd'), preview, help)),
    message,
    create('div', { className: 'pair' }, saveButton, cancel),
  );
  dialog.setAttribute('aria-label', title);
  const close = (): void => {
    dialog.close();
    dialog.remove();
  };
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (undo.length === 0 || confirm('Zamknąć bez zapisu? Narysowane zmiany przepadną.')) close();
  });
  dialog.addEventListener('keydown', (event) => {
    if ((event.target as Element).matches('input, select')) return;
    if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') {
      event.preventDefault();
      back();
      return;
    }
    const chosen = TOOLS.find(([, , key]) => `Key${key}` === event.code);
    if (chosen && !event.ctrlKey && !event.metaKey) setTool(chosen[0]);
  });
  saveButton.addEventListener('click', async () => {
    const label = name.value.trim();
    const id = idField.value.trim();
    if (label === '') {
      message.textContent = 'Podaj nazwę.';
      return;
    }
    if (!LEVEL_ID.test(id)) {
      message.textContent = 'Id: małe litery, cyfry i myślniki, np. kafle-2.';
      return;
    }
    if (work.id === null && taken.has(id)) {
      message.textContent = `Id „${id}” jest już zajęte.`;
      return;
    }
    const image = pixels.toDataURL('image/png');
    const result: PixelResult = isTexture
      ? { kind: 'texture', id, value: { label, ...(group.value.trim() && group.value.trim() !== OWN_GROUP ? { group: group.value.trim() } : {}), ...(inset.checked ? { inset: true } : {}), image } }
      : { kind: 'block', id, value: { label, width, height, image } };
    saveButton.disabled = true;
    message.textContent = 'Zapisuję…';
    const problem = await save(result);
    saveButton.disabled = false;
    if (problem === null) close();
    else message.textContent = problem;
  });

  setTool('pencil');
  drawSwatches();
  fitBoard();
  document.body.append(dialog);
  dialog.showModal();
  if (initial) {
    void loadImage(initial.image).then((image) => {
      ctx().drawImage(image, 0, 0);
      draw();
    });
  }
  draw();
}

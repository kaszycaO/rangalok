import './editor.css';
import { isPlayable, loadLevelIds, TEST_LEVEL, TEST_LEVEL_KEY } from '../level/load';
import type { Level } from '../level/types';
import { LEVEL_ID, parseLevel } from '../level/validate';
import { create } from '../ui/dom';
import { Editor, type Tool } from './editor';
import { createLevel } from './operations';
import { loadStory } from '../story/load';
import { findProblems, renderPanels, setPanelAssets, setPanelStory } from './panels';
import { View } from './view';

const DRAFT_KEY = 'garlic-girl:editor-draft';
const DRAFT_DELAY = 400;

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function say(message: string): void {
  byId('status').textContent = message;
}

function store(key: string, level: Level): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(level));
    return true;
  } catch {
    return false;
  }
}

function loadDraft(): Level | null {
  try {
    return parseLevel(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).level;
  } catch {
    return null;
  }
}

/** Editing needs a mouse or a pen; phones get a preview. */
const readOnly = !matchMedia('(any-pointer: fine)').matches;
document.body.classList.toggle('read-only', readOnly);

const view = new View(byId<HTMLCanvasElement>('canvas'));
let draftTimer = 0;
let drafted: Level | null = null;

const saveDraft = (): void => {
  clearTimeout(draftTimer);
  if (readOnly || drafted === editor.level) return;
  if (store(DRAFT_KEY, editor.level)) drafted = editor.level;
  else say('Nie można zapisać szkicu w przeglądarce. Eksportuj planszę, żeby jej nie stracić.');
};

// Panels are rebuilt at most once per frame, and never under a pressed button: it would lose its click.
let panelsQueued = false;
let pressing = false;
const queuePanels = (): void => {
  if (panelsQueued || pressing) {
    panelsQueued = true;
    return;
  }
  panelsQueued = true;
  requestAnimationFrame(() => {
    panelsQueued = false;
    if (pressing) panelsQueued = true;
    else renderPanels(editor);
  });
};
document.addEventListener('pointerdown', (event) => (pressing = event.target !== view.canvas), true);
for (const type of ['pointerup', 'pointercancel'] as const) {
  document.addEventListener(
    type,
    () =>
      setTimeout(() => {
        pressing = false;
        if (!panelsQueued) return;
        panelsQueued = false;
        queuePanels();
      }),
    true,
  );
}

const editor: Editor = new Editor(view, loadDraft() ?? createLevel(), readOnly, () => {
  queuePanels();
  clearTimeout(draftTimer);
  draftTimer = window.setTimeout(saveDraft, DRAFT_DELAY);
});
window.addEventListener('pagehide', saveDraft);
document.addEventListener('visibilitychange', saveDraft);

function openText(text: string, name: string): void {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    say(`${name}: to nie jest poprawny JSON.`);
    return;
  }
  const { level, errors } = parseLevel(input);
  if (!level) {
    say(`${name}: ${errors.slice(0, 3).join(' ')}`);
    return;
  }
  editor.open(level);
  say(`Otwarto ${name}.`);
}

byId('new').addEventListener('click', () => {
  editor.open(createLevel());
  say('Nowa plansza. Poprzednią przywrócisz przez Cofnij.');
});

const file = byId<HTMLInputElement>('file');
byId('open').addEventListener('click', () => file.click());
file.addEventListener('change', async () => {
  const chosen = file.files?.[0];
  // Cleared so that choosing the same file again still opens it.
  file.value = '';
  if (chosen) openText(await chosen.text(), chosen.name);
});

const library = byId<HTMLSelectElement>('library');
library.addEventListener('change', async () => {
  const id = library.value;
  library.value = '';
  if (!LEVEL_ID.test(id)) return;
  try {
    const response = await fetch(`../levels/${id}.json`);
    if (!response.ok) throw new Error(String(response.status));
    openText(await response.text(), id);
  } catch {
    say(`Nie udało się wczytać planszy ${id}.`);
  }
});

byId('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(editor.level, null, 2)}\n`], { type: 'application/json' }));
  const name = `${editor.level.id}.json`;
  create('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say(`Zapisano ${name}. Dodaj go do gry: npm run level:import -- ${name}`);
});

const problemsDialog = byId<HTMLDialogElement>('test-problems');

byId('test').addEventListener('click', () => {
  const { errors } = findProblems(editor);
  if (errors.length === 0) {
    playTest();
    return;
  }
  byId('test-errors').replaceChildren(...errors.map((message) => create('li', {}, message)));
  const playable = isPlayable(editor.level);
  byId('test-anyway').hidden = !playable;
  byId('test-hint').textContent = playable
    ? 'Możesz ją sprawdzić mimo to. Przed dodaniem do gry popraw błędy.'
    : 'Bez Startu nie da się jej uruchomić.';
  problemsDialog.showModal();
});
byId('test-anyway').addEventListener('click', () => {
  problemsDialog.close();
  playTest();
});
byId('test-close').addEventListener('click', () => problemsDialog.close());

function playTest(): void {
  if (!store(TEST_LEVEL_KEY, editor.level)) {
    say('Przeglądarka nie pozwala przekazać planszy do gry.');
    return;
  }
  saveDraft();
  const address = `../?level=${encodeURIComponent(TEST_LEVEL)}`;
  // A blocked window must not look like a dead button; the draft is safe and the game leads back here.
  if (!window.open(address, '_blank')) location.assign(address);
}

byId('undo').addEventListener('click', () => editor.undo());
byId('redo').addEventListener('click', () => editor.redo());
const snapping = byId<HTMLInputElement>('snap');
snapping.addEventListener('change', () => {
  editor.snapping = snapping.checked;
});

const TOOL_KEYS: Record<string, Tool> = { KeyV: 'select', KeyB: 'paint', KeyG: 'erase', KeyR: 'rectangle', KeyI: 'pick', Escape: 'select' };
const NUDGES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

window.addEventListener('keydown', (event) => {
  if (readOnly || (event.target as Element).matches('input, select, textarea, dialog, dialog *')) return;
  const { code, shiftKey } = event;
  const nudge = NUDGES[code];
  if (event.ctrlKey || event.metaKey) {
    if (code === 'KeyZ') (shiftKey ? editor.redo() : editor.undo());
    else if (code === 'KeyY') editor.redo();
    else if (code === 'KeyD') editor.duplicateSelection();
    else return;
  } else if (code === 'Delete' || code === 'Backspace') {
    editor.removeSelection();
  } else if (nudge && editor.selection.length > 0) {
    const step = shiftKey ? 16 : 1;
    editor.nudge(nudge[0] * step, nudge[1] * step);
  } else if (TOOL_KEYS[code]) {
    editor.setTool(TOOL_KEYS[code]);
  } else {
    return;
  }
  event.preventDefault();
});

editor.showArea(editor.level.main.id);
void view.loadSprites('../assets/').then((manifest) => {
  setPanelAssets(manifest);
  queuePanels();
}).catch(() => say('Nie udało się wczytać grafik.'));
void loadStory('../').then((story) => {
  setPanelStory(story);
  queuePanels();
});
void loadLevelIds('../')
  .then((ids) => {
    library.append(...ids.map((id) => create('option', { value: id }, id)));
  })
  .catch(() => say('Nie udało się wczytać listy plansz.'));

// Used by end-to-end tests.
(window as unknown as { garlicEditor: unknown }).garlicEditor = { editor, view };

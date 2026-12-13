import '@fontsource/jersey-10/latin.css';
import '@fontsource/jersey-10/latin-ext.css';
import './editor.css';
import { isPlayable, loadLevelIds, TEST_LEVEL, TEST_LEVEL_KEY } from '../level/load';
import { LEVEL_ID } from '../level/validate';
import { create } from '../ui/dom';
import { createDistrict, fileOf, parseDocument } from './district';
import { Editor, type Tool } from './editor';
import type { EditorDoc } from './kinds';
import { createLevel } from './operations';
import { loadStory } from '../story/load';
import { findProblems, renderPanels, setPanelAssets, setPanelContext, setPanelStory } from './panels';
import { listSaved, loadSaved, removeSaved, savedKeyOf, saveLevel } from './saved';
import { captureStamp, loadStamps, stampArea, storeStamps, type Stamp } from './stamps';
import { View } from './view';
import { ApiError, createApi } from '../account/api';
import { OwnLibrary, type OwnKind } from './ownLibrary';
import { openPixelEditor } from './pixels';

const DRAFT_KEY = 'garlic-girl:editor-draft';
const DRAFT_DELAY = 400;

const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

function say(message: string): void {
  byId('status').textContent = message;
}

function store(key: string, doc: EditorDoc): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(fileOf(doc)));
    return true;
  } catch {
    return false;
  }
}

function loadDraft(): EditorDoc | null {
  try {
    return parseDocument(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')).doc;
  } catch {
    return null;
  }
}

/** Editing needs a mouse or a pen; phones get a preview. */
const readOnly = !matchMedia('(any-pointer: fine)').matches;
document.body.classList.toggle('read-only', readOnly);

const view = new View(byId<HTMLCanvasElement>('canvas'));
/** Own Tekstury and Klocki, kept on the server for every level. */
const own = new OwnLibrary(createApi('../api/'));
let draftTimer = 0;
let drafted: EditorDoc | null = null;

const saveDraft = (): void => {
  clearTimeout(draftTimer);
  showSaveState();
  if (readOnly || drafted === editor.level) return;
  if (store(DRAFT_KEY, editor.level)) drafted = editor.level;
  else say('Nie można zapisać szkicu w przeglądarce. Eksportuj planszę, żeby jej nie stracić.');
};

// ---- Levels saved in the editor ----

/** The document as last saved or opened from the saved ones: what the current one is compared with. */
let savedText: string | null = null;
/** Where it is saved in the browser; see savedKeyOf. */
let savedKey: string | null = null;
let savedAt: number | null = null;

function showSaveState(): void {
  const text = JSON.stringify(editor.level);
  const clean = savedText === text;
  byId('save').classList.toggle('dirty', !clean);
  const time = savedAt === null ? '' : new Date(savedAt).toLocaleTimeString('pl', { hour: '2-digit', minute: '2-digit' });
  byId('save-state').textContent = clean ? `Zapisano ${time}` : savedKey === null ? 'Niezapisana' : 'Niezapisane zmiany';
}

function remember(key: string | null, at: number | null): void {
  savedKey = key;
  savedAt = at;
  savedText = key === null ? null : JSON.stringify(editor.level);
  showSaveState();
}

/** How the documents are called in messages. */
const nounOf = (doc: EditorDoc): string => (doc.district ? 'Dzielnica' : 'plansza');

function saveInEditor(): void {
  const { level } = editor;
  const key = savedKeyOf(level);
  const other = listSaved().find((saved) => saved.key === key);
  if (other && savedKey !== key && !confirm(`W edytorze jest już zapisana ${nounOf(level)} „${level.id}” (${other.name}). Zastąpić ją?`)) return;
  const now = Date.now();
  if (!saveLevel(level, now)) {
    say(`Przeglądarka nie ma miejsca na zapis. Eksportuj plik albo usuń stare zapisy.`);
    return;
  }
  remember(key, now);
  say(`Zapisano „${level.name}” w edytorze.`);
}

const savedDialog = byId<HTMLDialogElement>('saved-dialog');

function showSavedList(): void {
  const saved = listSaved();
  const items = saved.map(({ key, id, name, district, savedAt: at }) => {
    const open = create('button', { type: 'button' }, 'Otwórz');
    open.addEventListener('click', () => {
      const level = loadSaved(key);
      savedDialog.close();
      if (!level) {
        say(`Nie udało się wczytać zapisu ${id}.`);
        return;
      }
      editor.open(level);
      remember(key, at);
      say(`Otwarto zapis ${id}.`);
    });
    const remove = create('button', { type: 'button', title: `Usuń zapis ${id}` }, 'Usuń');
    remove.addEventListener('click', () => {
      if (!confirm(`Usunąć zapis „${name}” (${id})? Tego nie da się cofnąć.`)) return;
      removeSaved(key);
      if (savedKey === key) remember(null, null);
      showSavedList();
    });
    const when = new Date(at).toLocaleString('pl', { dateStyle: 'short', timeStyle: 'short' });
    return create('li', {}, create('span', {}, name, create('small', {}, `${district ? 'Dzielnica · ' : ''}${id} · ${when}`)), open, remove);
  });
  byId('saved-list').replaceChildren(...(items.length > 0 ? items : [create('li', {}, 'Nic tu jeszcze nie ma. Zapisz planszę przyciskiem Zapisz albo Ctrl+S.')]));
  if (!savedDialog.open) savedDialog.showModal();
}

byId('save').addEventListener('click', saveInEditor);
byId('saved').addEventListener('click', showSavedList);
byId('saved-close').addEventListener('click', () => savedDialog.close());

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
  const { doc, errors } = parseDocument(input);
  if (!doc) {
    say(`${name}: ${errors.slice(0, 3).join(' ')}`);
    return;
  }
  // What it brought of own Tekstury and Klocki joins the library; the document itself never keeps them.
  editor.open(own.adopt(doc));
  remember(null, null);
  say(`Otwarto ${name}.`);
}

byId('new').addEventListener('click', () => {
  editor.open(createLevel());
  remember(null, null);
  say('Nowa plansza. Poprzednią przywrócisz przez Cofnij.');
});

byId('new-district').addEventListener('click', () => {
  editor.open(createDistrict());
  remember(null, null);
  say('Nowa Dzielnica Fal. Poprzedni dokument przywrócisz przez Cofnij.');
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
  const url = URL.createObjectURL(new Blob([`${JSON.stringify(fileOf(own.attach(editor.level)), null, 2)}\n`], { type: 'application/json' }));
  const name = `${editor.level.id}.json`;
  create('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say(editor.level.district ? `Zapisano ${name}. Dodaj go do gry: skopiuj do public/districts/.` : `Zapisano ${name}. Dodaj go do gry: npm run level:import -- ${name}`);
});

const problemsDialog = byId<HTMLDialogElement>('test-problems');

byId('test').addEventListener('click', () => {
  if (editor.kind === 'district') return;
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
  if (!store(TEST_LEVEL_KEY, own.attach(editor.level))) {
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

const TOOL_KEYS: Record<string, Tool> = { KeyV: 'select', KeyB: 'paint', KeyG: 'erase', KeyR: 'rectangle', KeyI: 'pick', KeyO: 'capture', Escape: 'select' };
const NUDGES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

window.addEventListener('keydown', (event) => {
  if (readOnly) return;
  const { code, shiftKey } = event;
  if ((event.ctrlKey || event.metaKey) && code === 'KeyS' && !document.querySelector('dialog[open]')) {
    // Saves also from a field: leaving it commits the value first.
    (document.activeElement as HTMLElement | null)?.blur();
    event.preventDefault();
    saveInEditor();
    return;
  }
  if ((event.target as Element).matches('input, select, textarea, dialog, dialog *')) return;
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

// ---- Own objects ----

let stamps: Stamp[] = loadStamps();

function keepStamps(next: Stamp[]): boolean {
  if (!storeStamps(next)) {
    say('Przeglądarka nie ma miejsca na zapis obiektu.');
    return false;
  }
  stamps = next;
  queuePanels();
  return true;
}

const stampDialog = byId<HTMLDialogElement>('stamp-dialog');
const stampName = byId<HTMLInputElement>('stamp-name');
let captured: Stamp | null = null;

editor.onCapture = (from, to) => {
  captured = captureStamp(editor.level, editor.area.id, from, to, '');
  if (!captured) {
    say('W tym prostokącie nic nie ma: ani Terenu, ani Tła, ani obiektów.');
    return;
  }
  const { terrain, objects } = captured;
  byId('stamp-hint').textContent = `${terrain[0]!.length}×${terrain.length} kratek, obiektów: ${objects.length}. Puste kratki będą przezroczyste.`;
  stampName.value = '';
  stampDialog.showModal();
};
stampDialog.addEventListener('close', () => {
  const name = stampName.value.trim();
  if (stampDialog.returnValue !== 'save' || !captured || name === '') return;
  const { area, textures } = stampArea(captured);
  const stamp: Stamp = { ...captured, name, picture: view.snapshot(area, editor.level.theme, textures, editor.rules) };
  captured = null;
  if (!keepStamps([...stamps, stamp])) return;
  editor.useStamp(stamp);
  say(`Zapisano obiekt „${name}”. Jest w katalogu w Moich obiektach; kliknij na planszy, żeby go wstawić.`);
});

// ---- Own Tekstury and Klocki ----

own.onChange = () => {
  view.setOwn({ textures: own.textures, blocks: own.blocks });
  queuePanels();
};
view.onOwnLoaded = queuePanels;

const OWN_NAMES: Record<OwnKind, string> = { texture: 'teksturę', block: 'klocek' };

function drawOwn(kind: OwnKind, id: string | null): void {
  // The game's ones and the own ones: a new one must not take an id of either.
  const taken = new Set(Object.keys(kind === 'texture' ? view.allTextures : view.allBlocks));
  const work = kind === 'texture' ? { kind, id, value: id === null ? null : (own.textures[id] ?? null) } : { kind, id, value: id === null ? null : (own.blocks[id] ?? null) };
  openPixelEditor(work, {
    taken,
    save: async (result) => {
      try {
        if (result.kind === 'texture') await own.save('texture', result.id, result.value);
        else await own.save('block', result.id, result.value);
        say(`Zapisano ${OWN_NAMES[result.kind]} „${result.value.label}” na serwerze: jest w katalogu w każdej planszy.`);
        return null;
      } catch (error) {
        if (error instanceof ApiError && error.code === 'not-admin') return 'Zapisywać może tylko admin.';
        if (error instanceof ApiError && error.code === 'signed-out') return 'Zaloguj się w grze jako admin i spróbuj jeszcze raz.';
        return 'Serwer nie przyjął zapisu. Spróbuj jeszcze raz.';
      }
    },
  });
}

async function removeOwn(kind: OwnKind, id: string): Promise<void> {
  const label = (kind === 'texture' ? own.textures[id] : own.blocks[id])?.label ?? id;
  if (!confirm(`Usunąć ${OWN_NAMES[kind]} „${label}” z serwera? Plansze, które jej używają, stracą ją, póki nie dodasz jej do gry.`)) return;
  try {
    await own.remove(kind, id);
    say(`Usunięto „${label}”.`);
  } catch {
    say(`Nie udało się usunąć „${label}”.`);
  }
}

setPanelContext({
  view,
  own: () => ({ textures: own.textures, blocks: own.blocks, admin: own.admin, state: own.state, onDraw: drawOwn, onRemove: (kind, id) => void removeOwn(kind, id) }),
  stamps: () => stamps,
  onRemoveStamp: (stamp) => {
    if (!confirm(`Usunąć obiekt „${stamp.name}” z katalogu? Wstawione już kopie zostaną.`)) return;
    if (keepStamps(stamps.filter(({ id }) => id !== stamp.id)) && editor.stamp?.id === stamp.id) editor.setTool('select');
  },
  onRenameStamp: (stamp) => {
    const name = prompt('Nowa nazwa obiektu', stamp.name)?.trim().slice(0, 40);
    if (name) keepStamps(stamps.map((other) => (other.id === stamp.id ? { ...other, name } : other)));
  },
});

editor.showArea(editor.level.main.id);
// The draft is compared with its save, if it has one.
{
  const saved = listSaved().find(({ key }) => key === savedKeyOf(editor.level));
  if (saved) {
    savedKey = saved.key;
    savedAt = saved.savedAt;
    savedText = JSON.stringify(loadSaved(saved.key));
  }
  showSaveState();
}
void view.loadSprites('../assets/').then((manifest) => {
  setPanelAssets(manifest);
  queuePanels();
}).catch(() => say('Nie udało się wczytać grafik.'));
void own.load();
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
(window as unknown as { garlicEditor: unknown }).garlicEditor = { editor, view, own };

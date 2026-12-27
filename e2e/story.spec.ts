import { readFileSync } from 'node:fs';
import { expect as baseExpect, fromMenu, startNewGame, test, type Page } from './fixtures';

/** What Hulia, Jaro and Safed say comes from the real story. */
const { talk } = JSON.parse(readFileSync('public/story/chapter-1.json', 'utf8'));

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;
const line = (text: string, speaker = 'dadi') => ({ speaker, text });
const story = {
  talk,
  characters: { lomdi: { name: 'Lomdi' }, dadi: { name: 'Dadi Lahsun', relation: 2 } },
  tutorials: { brush: 'about-brush', stomp: 'about-stomp', pigment: 'about-pigment' },
  scenes: {
    talk: {
      title: 'Rozmowa próbna',
      steps: [
        line('Pierwsza kwestia.'),
        {
          choice: 'c1',
          character: 'dadi',
          options: [
            { id: 'kind', text: 'Dobra odpowiedź', sentiment: 1, reply: [line('Dziękuję, beti.')] },
            { id: 'rude', text: 'Zła odpowiedź', sentiment: -1, reply: [line('Accha.')] },
          ],
        },
        line('Koniec.'),
      ],
    },
    'about-brush': { title: 'Pędzel', steps: [line('To pędzel.')] },
    'about-stomp': { title: 'Kołki', steps: [line('To kołki.')] },
    'about-pigment': { title: 'Pigment', steps: [line('To pigment.')] },
  },
};

async function open(page: Page, objects: object[], tutorials = false, ownStory = true): Promise<void> {
  const level = {
    formatVersion: 1,
    id: 'one',
    name: 'One',
    tutorials,
    hiddenRooms: [],
    main: {
      id: 'main',
      name: 'Main',
      terrain: Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(60)),
      objects: [{ id: 'start', type: 'start', x: 40, y: FLOOR }, { id: 'finish', type: 'finish', x: 920, y: FLOOR }, ...objects],
    },
  };
  if (ownStory) await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  if (ownStory) await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: story }));
  await page.route('**/levels/chapters.json', (route) => route.fulfill({ json: { chapters: [{ id: 'r', name: 'R', levels: ['one'] }] } }));
  await page.route('**/levels/one.json', (route) => route.fulfill({ json: level }));
  await page.goto('/');
  await startNewGame(page);
  await expect.poll(async () => (await state(page).catch(() => null))?.onGround).toBe(true);
}

const state = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState);
const place = (page: Page, x: number, y = FLOOR) =>
  page.evaluate(([px, py]) => (window as any).garlicGirl.gameScene.heroine.respawn(px, py), [x, y] as const);
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name }).tap();
const saved = (page: Page): Promise<any> => page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save') ?? 'null'));
const dialogue = (page: Page) => page.locator('#dialogue');
const exactStart = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
const tab = (page: Page, name: string) => page.locator('#screen .book-tabs').getByRole('tab', { name: exactStart(name) });
const entry = (page: Page, name: string) => page.locator('#screen .entries').getByRole('button', { name: exactStart(name) });
const tap = (page: Page) => page.touchscreen.tap(page.viewportSize()!.width / 2, 100);

/** Taps until the given text is on the screen. */
async function tapTo(page: Page, text: string, timeout = 10_000): Promise<void> {
  await expect(async () => {
    const shown = (await dialogue(page).textContent()) ?? '';
    if (shown.includes(text)) return;
    await tap(page);
    throw new Error(`Still showing ${shown}`);
  }).toPass({ timeout, intervals: [700] });
}

async function finish(page: Page): Promise<void> {
  await expect(async () => {
    if (await dialogue(page).isHidden()) return;
    await tap(page);
    throw new Error('Still open');
  }).toPass({ timeout: 10_000, intervals: [150] });
}

const trigger = { id: 't', type: 'trigger', x: 400, y: FLOOR, sceneId: 'talk' };

test('a scene stops the game, keeps the answer at once and never returns', async ({ page }) => {
  await open(page, [trigger]);
  await place(page, 400);
  await expect(dialogue(page)).toBeVisible();
  await expect(page.locator('#controls')).toBeHidden();
  await tapTo(page, 'Zła odpowiedź');
  await page.waitForTimeout(400);
  await dialogue(page).getByRole('button', { name: 'Zła odpowiedź' }).tap();
  await expect(page.locator('.note')).toHaveText('Dadi Lahsun to zapamięta');
  expect((await saved(page)).choices).toEqual({ c1: 'rude' });
  await tapTo(page, 'Accha.');
  await finish(page);
  await expect(page.locator('#controls')).toBeVisible();
  expect((await saved(page)).scenes).toEqual(['talk']);
  await place(page, 300);
  await place(page, 400);
  await page.waitForTimeout(700);
  await expect(dialogue(page)).toBeHidden();

  await page.locator('#pause').tap();
  await choose(page, 'Kronika');
  await expect(tab(page, 'Relacje')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#screen .entry')).toHaveText(['Dadi LahsunNeutralna']);
  await tab(page, 'Scenki').tap();
  await expect(page.locator('#screen .entry.missing')).toHaveCount(3);
  await entry(page, 'Rozmowa próbna').tap();
  await choose(page, 'Obejrzyj ponownie');
  await tapTo(page, 'Zła odpowiedź');
  await finish(page);
  // Back on the same page of the chronicle.
  await expect(page.locator('#screen[data-screen="chronicle"]')).toBeVisible();
  await expect(tab(page, 'Scenki')).toHaveAttribute('aria-selected', 'true');
  // Every answer given in any game; the others stay unknown.
  await tab(page, 'Wybory').tap();
  await expect(page.locator('#screen .leaf-title')).toHaveText('WYBORY · ODPOWIEDZI 1 Z 2');
  await entry(page, 'Rozmowa próbna').tap();
  // In the order of the story: the kind answer, never given, comes first.
  await expect(page.locator('#screen .answers li').nth(1)).toContainText('„Zła odpowiedź” · w tej grze');
  await expect(page.locator('#screen .answers .unknown')).toHaveText('?' + '???');
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('garlic-girl:chronicle')))!).answers).toEqual({ c1: ['rude'] });
});

test('skipping stops at a choice', async ({ page }) => {
  await open(page, [trigger]);
  await place(page, 400);
  await expect(dialogue(page)).toBeVisible();
  await page.waitForTimeout(400);
  await page.locator('#dialogue .skip').tap();
  await expect(dialogue(page).getByRole('button', { name: 'Dobra odpowiedź' })).toBeVisible();
  await page.locator('#dialogue .skip').tap();
  await expect(dialogue(page)).toBeVisible();
  for (const button of await dialogue(page).locator('.answers button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  }
});

test('talking to a character needs the interact button', async ({ page }) => {
  await open(page, [{ id: 'n', type: 'npc', x: 300, y: FLOOR, characterId: 'dadi', sceneId: 'talk' }]);
  await place(page, 300);
  const button = page.locator('[data-action="interact"]');
  await expect(button).toBeVisible();
  await page.waitForTimeout(700);
  await expect(dialogue(page)).toBeHidden();
  await button.tap();
  await expect(dialogue(page)).toBeVisible();
});

test('a bubble does not stop the game', async ({ page }) => {
  await open(page, [{ id: 'b', type: 'bubble', x: 300, y: FLOOR, characterId: 'dadi', lines: ['Cześć!'] }]);
  await place(page, 300);
  await expect(page.locator('#bubble')).toBeVisible();
  await expect(page.locator('#bubble')).toHaveText('Cześć!');
  await expect(page.locator('#controls')).toBeVisible();
  await expect(page.locator('#bubble')).toBeHidden();
});

test('new things are explained once, stakes and pigment together', async ({ page }) => {
  await open(page, [{ id: 'b', type: 'brush', x: 300, y: FLOOR - 4 }, { id: 'v', type: 'vampireMother', x: 600, y: FLOOR }], true);
  await place(page, 240);
  await expect(dialogue(page)).toContainText('To pędzel.');
  await finish(page);
  await place(page, 600, 80);
  await expect(dialogue(page)).toContainText('To kołki.');
  await tapTo(page, 'To pigment.');
  await finish(page);
  expect((await saved(page)).scenes.sort()).toEqual(['about-brush', 'about-pigment', 'about-stomp']);
});

test('the chronicle keeps its tabs and buttons on the screen', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('garlic-girl:chronicle', JSON.stringify({ version: 1, scenes: { 'P-01': {}, '1-01': {} } })),
  );
  await page.goto('/');
  await fromMenu(page, 'Kronika');
  const screen = page.locator('#screen');
  await tab(page, 'Scenki').tap();
  await expect(screen).toContainText('Pilot');
  const { width, height } = page.viewportSize()!;
  expect(await screen.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
  for (const button of await screen.locator('.ui-top button, .book-tabs button, .leaf.detail button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  await choose(page, 'Menu');
  await expect(page.locator('#screen[data-screen="menu"]')).toBeVisible();
});

test('a kind answer brings garlic and a rangoli drawn in a scene brings colours', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => {
    const steps = [
      line('Rysuj.', 'chotu'),
      { choice: 'c9', character: 'chotu', options: [{ id: 'a', text: 'Ładnie!', sentiment: 1, reply: [] }, { id: 'b', text: 'Brzydko.', sentiment: -1, reply: [] }] },
      { stage: 'draw', actor: 'chotu' },
      { stage: 'draw', actor: 'chotu' },
      { stage: 'bloom', actor: 'chotu' },
      { stage: 'ambush' },
      { stage: 'rescue' },
      line('Mam kolor!', 'chotu'),
    ];
    return route.fulfill({ json: { characters: { ...story.characters, chotu: { name: 'Chotu', relation: 2, regains: 'draw' } }, tutorials: {}, scenes: { draw: { title: 'Rangoli', steps } } } });
  });
  const level = {
    formatVersion: 1, id: 'draw', name: 'Draw', theme: 'rangmahal', hiddenRooms: [],
    main: {
      id: 'main', name: 'Main',
      terrain: Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(60)),
      objects: [
        { id: 'start', type: 'start', x: 40, y: FLOOR },
        { id: 'finish', type: 'finish', x: 920, y: FLOOR },
        { id: 'c', type: 'npc', x: 480, y: FLOOR, characterId: 'chotu', sceneId: '' },
        { id: 'r', type: 'decor', x: 440, y: FLOOR, decorId: 'rangoli' },
        { id: 't', type: 'trigger', x: 400, y: FLOOR, sceneId: 'draw' },
        { id: 'g', type: 'garlic', x: 400, y: FLOOR - 4, liked: 'chotu' },
      ],
    },
  };
  await page.route('**/levels/draw.json', (route) => route.fulfill({ json: level }));
  await page.goto('/?level=draw');
  await expect.poll(async () => (await state(page).catch(() => null))?.onGround).toBe(true);
  await place(page, 400);
  await expect(dialogue(page)).toContainText('Rysuj.');
  expect((await state(page)).hasGarlic).toBe(false);
  await page.waitForTimeout(400);
  await tapTo(page, 'Ładnie!');
  await page.waitForTimeout(400);
  await dialogue(page).getByRole('button', { name: 'Ładnie!' }).tap();
  await tapTo(page, 'Mam kolor!', 20_000);
  const look = await page.evaluate(() => {
    const { world } = (window as any).garlicGirl.gameScene;
    return [world.actor('chotu').sprite.texture.key, world.rangoliNear(440).frame.name];
  });
  expect(look).toEqual(['npc-chotu-color', 6]);
  await finish(page);
  await expect.poll(async () => (await state(page)).hasGarlic).toBe(true);
  expect(errors).toEqual([]);
});

const book = { title: 'Dziennik', pages: ['Strona pierwsza.', 'Strona druga.'] };
const recipe = { title: 'Dal tadka', item: 'garlic', dadi: 'Gotuj.', ingredients: ['soczewica'], steps: ['Ugotuj.'] };
async function openWithBooks(page: Page, objects: object[]): Promise<void> {
  await page.addInitScript(() => (Math.random = () => 0.1));
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: { ...story, books: { b1: book }, recipes: { r1: recipe } } }));
  await open(page, objects, false, false);
}

test('a book is read by interaction, unlocks what comes after it and stays in the chronicle', async ({ page }) => {
  await openWithBooks(page, [
    { id: 'k', type: 'book', x: 300, y: FLOOR, bookId: 'b1' },
    { id: 'u', type: 'bubble', x: 300, y: FLOOR, characterId: 'dadi', lines: ['Książka?'], until: 'b1' },
    { id: 'a', type: 'bubble', x: 300, y: FLOOR, characterId: 'dadi', lines: ['Aha!'], after: 'b1' },
  ]);
  await place(page, 300);
  await expect(page.locator('#bubble')).toHaveText('Książka?');
  await page.locator('[data-action="interact"]').tap();
  const screen = page.locator('#screen[data-screen="reading"]');
  await expect(screen).toContainText('Strona pierwsza.');
  await choose(page, 'Następna');
  await expect(screen).toContainText('Strona druga.');
  await choose(page, 'Odłóż');
  await expect(screen).toBeHidden();
  await expect(page.locator('#bubble')).toHaveText('Aha!');
  expect((await saved(page)).scenes).toEqual(['b1']);
  await page.locator('#pause').tap();
  await choose(page, 'Kronika');
  await expect(tab(page, 'Książki')).toContainText('1/1');
  await tab(page, 'Książki').tap();
  await entry(page, 'Dziennik').tap();
  await expect(page.locator('#screen .leaf.detail')).toContainText('Strona pierwsza.');
});

test('Hulia gives two recipes for an onion and a life, saved at once', async ({ page }) => {
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: { ...story, books: { b1: book }, recipes: { r1: recipe, r2: { ...recipe, title: 'Cebulowe pakory', item: 'onion' } } } }));
  await open(page, [{ id: 'o', type: 'onion', x: 200, y: FLOOR - 2 }, { id: 'h', type: 'cook', x: 300, y: FLOOR }], false, false);
  await place(page, 300);
  await expect(page.locator('#bubble')).toContainText('Mysza');
  await page.locator('[data-action="interact"]').tap();
  await expect(dialogue(page)).toContainText(/bez Cebuli|Pustymi rękami|Nie ma Cebuli/);
  await finish(page);
  await expect(dialogue(page).getByRole('button', { name: 'Proszę, oto Cebula.' })).toHaveCount(0);
  await place(page, 200);
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.session.data.lives)).toBe(4);
  await place(page, 300);
  await expect.poll(async () => (await state(page)).onGround).toBe(true);
  await page.locator('[data-action="interact"]').tap();
  await tapTo(page, 'Proszę, oto Cebula.');
  await dialogue(page).getByRole('button', { name: 'Proszę, oto Cebula.' }).tap();
  await finish(page);
  await expect(page.locator('#screen[data-screen="cook-given"]')).toContainText('Dal tadka');
  await expect(page.locator('#screen[data-screen="cook-given"]')).toContainText('Cebulowe pakory');
  expect(await saved(page)).toMatchObject({ lives: 3, traded: ['one/o'] });
  await choose(page, 'Cebulowe pakory');
  await expect(page.locator('#screen[data-screen="reading"]')).toContainText('Cebulowe pakory');
  await choose(page, 'Wróć');
  await choose(page, 'Dalej');
  await page.locator('[data-action="interact"]').tap();
  await expect(dialogue(page)).toContainText(/już wszystko|Cała moja kuchnia/);
  await finish(page);
  await page.locator('#pause').tap();
  await choose(page, 'Kronika');
  await expect(tab(page, 'Przepisy')).toContainText('2/2');
});

test('books and recipes fit a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  const real = await (await page.request.get('/story/chapter-1.json')).json();
  await page.addInitScript(
    ([books, recipes]) => localStorage.setItem('garlic-girl:chronicle', JSON.stringify({ scenes: {}, books, recipes })),
    [Object.keys(real.books), Object.keys(real.recipes)] as const,
  );
  await page.goto('/');
  // Pages may scroll inside the book, never the screen or sideways.
  const fits = async () => {
    expect(await page.locator('#screen').evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
    expect(await page.locator('#screen .leaf.detail').evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await expect(page.locator('#screen .leaf.detail h2')).toBeInViewport();
  };
  await fromMenu(page, 'Kronika');
  await tab(page, 'Książki').tap();
  for (const { title, pages } of Object.values<any>(real.books)) {
    await entry(page, title).tap();
    for (let left = pages.length; left > 0; left--) {
      await fits();
      if (left > 1) await choose(page, 'Następna strona');
    }
  }
  await tab(page, 'Przepisy').tap();
  for (const { title } of Object.values<any>(real.recipes)) {
    await entry(page, title).tap();
    await fits();
  }
});

test('a character with topics asks what to talk about, and lets her go without a word', async ({ page }) => {
  await open(page, [{ id: 'n', type: 'npc', x: 300, y: FLOOR, characterId: 'dadi', sceneId: 'talk', topics: [{ sceneId: 'about-brush' }, { sceneId: 'about-stomp', after: 'nothing' }] }]);
  await place(page, 300);
  const button = page.locator('[data-action="interact"]');
  await expect(button).toBeVisible();
  await page.waitForTimeout(700);
  await button.tap();
  const answers = dialogue(page).locator('.answers button');
  // A topic whose condition is not met is not offered.
  await expect(answers).toHaveText(['Rozmowa próbna', 'Pędzel', 'Nic, dziękuję']);
  await page.waitForTimeout(400);
  await dialogue(page).getByRole('button', { name: 'Nic, dziękuję' }).tap();
  await expect(dialogue(page)).toBeHidden();
  await expect(button).toBeVisible();
  await button.tap();
  await page.waitForTimeout(400);
  await dialogue(page).getByRole('button', { name: 'Pędzel' }).tap();
  await expect(dialogue(page)).toContainText('To pędzel.');
  await expect(async () => {
    if (await dialogue(page).isHidden()) return;
    await tap(page);
    throw new Error('Still talking');
  }).toPass({ timeout: 10_000, intervals: [400] });
  // Heard already: still offered, only paler.
  await button.tap();
  await expect(dialogue(page).getByRole('button', { name: 'Pędzel' })).toHaveClass(/seen/);
});

test('Trytytka wears her own face, then the mask, and the mask falls in the middle of a scene', async ({ page }) => {
  const said = (text: string) => ({ speaker: 'trytytka', text });
  const masked = {
    ...story,
    characters: { ...story.characters, trytytka: { name: 'Trytytka', looks: [{ look: 'vampire', after: 'unmask' }, { look: 'mask', after: 'bite' }] } },
    scenes: {
      ...story.scenes,
      bite: { title: 'Ugryzienie', steps: [said('Jeszcze ja.')] },
      unmask: { title: 'Maska', steps: [said('W masce.'), { stage: 'unmask', actor: 'trytytka' }, said('Bez maski.')] },
    },
  };
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: masked }));
  await open(page, [
    { id: 't1', type: 'trigger', x: 300, y: FLOOR, sceneId: 'bite' },
    { id: 't2', type: 'trigger', x: 500, y: FLOOR, sceneId: 'unmask' },
    { id: 'n', type: 'npc', x: 560, y: FLOOR, characterId: 'trytytka', sceneId: '', after: 'bite' },
  ], false, false);
  const portrait = () => dialogue(page).locator('.portrait.right').getAttribute('data-shown');
  const sprite = () => page.evaluate(() => (window as any).garlicGirl.gameScene.world.npcs.map((npc: any) => npc.sprite.texture.key));
  await place(page, 300);
  await tapTo(page, 'Jeszcze ja.');
  expect(await portrait()).toBe('trytytka ');
  await expect(async () => {
    if (await dialogue(page).isHidden()) return;
    await tap(page);
    throw new Error('Still talking');
  }).toPass({ timeout: 10_000, intervals: [400] });
  // A new visit of the area shows her as she is now.
  await place(page, 500);
  await tapTo(page, 'W masce.');
  expect(await portrait()).toBe('trytytka mask');
  expect(await sprite()).toEqual(['npc-trytytka-mask']);
  await tapTo(page, 'Bez maski.');
  expect(await portrait()).toBe('trytytka vampire');
  expect(await sprite()).toEqual(['npc-trytytka-vampire']);
});

test('Sovereign is not seen before Lomdi calls his name', async ({ page }) => {
  const { scenes } = JSON.parse(readFileSync('public/story/chapter-2.json', 'utf8'));
  const sacrifice = {
    ...story,
    characters: { ...story.characters, trytytka: { name: 'Trytytka' }, bechehra: { name: 'Bechehra', relation: 8 }, sovereign: { name: 'Sovereign', sameAs: 'bechehra' } },
    scenes: { ...story.scenes, sacrifice: scenes['R2-B-03'] },
  };
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: sacrifice }));
  await open(page, [
    { id: 't', type: 'trigger', x: 300, y: FLOOR, sceneId: 'sacrifice' },
    { id: 'n1', type: 'npc', x: 380, y: FLOOR, characterId: 'trytytka', sceneId: '' },
    { id: 'n2', type: 'npc', x: 250, y: FLOOR, characterId: 'bechehra', sceneId: '' },
  ], false, false);
  const portrait = async () => (await dialogue(page).locator('.portrait.right').getAttribute('data-shown'))?.trim();
  await place(page, 300);
  await tapTo(page, 'Trytytka podrywa się');
  expect(await portrait()).toBe('trytytka');
  await tapTo(page, 'Bechehra wskakuje');
  expect(await portrait()).toBe('bechehra');
  await tapTo(page, 'Bechehra ma twarz');
  expect(await portrait()).toBe('bechehra');
  await tapTo(page, '…Sovereign?');
  expect(await portrait()).toBe('sovereign');
});

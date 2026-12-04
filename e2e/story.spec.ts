import { expect as baseExpect, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;
const line = (text: string, speaker = 'dadi') => ({ speaker, text });
const story = {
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
  if (ownStory) await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: story }));
  await page.route('**/levels/chapters.json', (route) => route.fulfill({ json: { chapters: [{ id: 'r', name: 'R', levels: ['one'] }] } }));
  await page.route('**/levels/one.json', (route) => route.fulfill({ json: level }));
  await page.goto('/');
  await choose(page, 'Nowa gra');
  await choose(page, 'Łatwy');
  await expect.poll(async () => (await state(page).catch(() => null))?.onGround).toBe(true);
}

const state = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState);
const place = (page: Page, x: number, y = FLOOR) =>
  page.evaluate(([px, py]) => (window as any).garlicGirl.gameScene.heroine.respawn(px, py), [x, y] as const);
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name }).tap();
const saved = (page: Page): Promise<any> => page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save') ?? 'null'));
const dialogue = (page: Page) => page.locator('#dialogue');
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
  await choose(page, 'Relacje');
  await expect(page.locator('.relation')).toHaveText('Dadi LahsunNeutralna');
  await choose(page, 'Wróć');
  await choose(page, 'Scenki');
  await expect(page.locator('#screen').getByRole('button', { name: '???' })).toHaveCount(3);
  await choose(page, 'Rozmowa próbna');
  await tapTo(page, 'Zła odpowiedź');
  await finish(page);
  await expect(page.locator('#screen[data-screen="scenes"]')).toBeVisible();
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

test('the chronicle pages keep their buttons on the screen', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('garlic-girl:chronicle', JSON.stringify({ version: 1, scenes: { 'P-01': {}, '1-01': {} } })),
  );
  await page.goto('/');
  await choose(page, 'Kronika');
  await choose(page, 'Scenki');
  const screen = page.locator('#screen');
  await expect(screen).toContainText('Pilot');
  for (let left = 10; ; left--) {
    expect(left).toBeGreaterThan(0);
    expect(await screen.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
    for (const button of await screen.locator('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    }
    if (await screen.getByRole('button', { name: 'Następna' }).isDisabled()) break;
    await choose(page, 'Następna');
  }
  await choose(page, 'Wróć');
  await expect(screen.getByRole('button', { name: 'Relacje' })).toBeVisible();
});

test('a kind answer brings garlic and a rangoli drawn in a scene brings colours', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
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
  await expect(page.locator('#screen')).toContainText('Książki: 1 z 1');
  await choose(page, 'Książki');
  await choose(page, 'Dziennik');
  await expect(screen).toContainText('Strona pierwsza.');
});

test('Hulia gives two recipes for an onion and a life, saved at once', async ({ page }) => {
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: { ...story, books: { b1: book }, recipes: { r1: recipe, r2: { ...recipe, title: 'Cebulowe pakory', item: 'onion' } } } }));
  await open(page, [{ id: 'o', type: 'onion', x: 200, y: FLOOR - 2 }, { id: 'h', type: 'cook', x: 300, y: FLOOR }], false, false);
  await place(page, 300);
  await expect(page.locator('#bubble')).toContainText('Mysza');
  await page.locator('[data-action="interact"]').tap();
  const screen = page.locator('#screen');
  await expect(dialogue(page)).toContainText('bez Cebuli');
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
  await expect(dialogue(page)).toContainText('już wszystko');
  await finish(page);
  await page.locator('#pause').tap();
  await choose(page, 'Kronika');
  await expect(screen).toContainText('Przepisy: 2 z 2');
});

test('books and recipes fit a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  const real = await (await page.request.get('/story/chapter-1.json')).json();
  await page.addInitScript(
    ([books, recipes]) => localStorage.setItem('garlic-girl:chronicle', JSON.stringify({ scenes: {}, books, recipes })),
    [Object.keys(real.books), Object.keys(real.recipes)] as const,
  );
  await page.goto('/');
  const fits = async () => {
    const over = await page.evaluate(() => {
      const bottom = document.querySelector('#screen .footer')!.getBoundingClientRect().top;
      const top = document.querySelector('#screen .intro')!.getBoundingClientRect().bottom;
      return [...document.querySelectorAll('#screen .actions button, #screen .page p')].filter((node) => {
        const box = node.getBoundingClientRect();
        return box.top < top - 1 || box.bottom > bottom + 1;
      }).map(({ textContent }) => textContent);
    });
    expect(over).toEqual([]);
  };
  const read = async (title: string, pages: number) => {
    await choose(page, title);
    for (let left = pages; left > 0; left--) {
      await fits();
      if (left > 1) await choose(page, 'Następna');
    }
    await choose(page, 'Wróć');
  };
  await choose(page, 'Kronika');
  await choose(page, 'Książki');
  await fits();
  for (const { title, pages } of Object.values<any>(real.books)) await read(title, pages.length);
  await choose(page, 'Wróć');
  await choose(page, 'Przepisy');
  for (const item of ['garlic', 'onion']) {
    await fits();
    for (const { title } of Object.values<any>(real.recipes).filter((one) => one.item === item)) await read(title, 2);
    if (item === 'garlic') await choose(page, 'Następna');
  }
});

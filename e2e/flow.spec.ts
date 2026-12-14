import { expect as baseExpect, fromMenu, startNewGame, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;

const level = (id: string) => ({
  formatVersion: 1,
  id,
  name: id,
  main: {
    id: 'main',
    name: 'Main',
    terrain: Array.from({ length: 16 }, (_, row) => (row >= 12 ? `${'#'.repeat(50)}....${'#'.repeat(6)}` : '.'.repeat(60))),
    objects: [
      { id: 'start', type: 'start', x: 40, y: FLOOR },
      { id: 'finish', type: 'finish', x: 920, y: FLOOR },
      { id: 'c1', type: 'checkpoint', x: 296, y: FLOOR },
      { id: 'c2', type: 'checkpoint', x: 600, y: FLOOR },
      { id: 'b', type: 'brush', x: 400, y: FLOOR - 4 },
      { id: 'b2', type: 'brush', x: 480, y: FLOOR - 4 },
      { id: 'o', type: 'onion', x: 440, y: FLOOR - 4 },
    ],
  },
  hiddenRooms: [],
});

const state = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState);
const eventually = (page: Page, key: string) =>
  expect.poll(async () => (await state(page).catch(() => null))?.[key], { intervals: [50] });
const place = (page: Page, x: number, y = FLOOR) =>
  page.evaluate(([px, py]) => (window as any).garlicGirl.gameScene.heroine.respawn(px, py), [x, y] as const);
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name }).tap();
const saved = (page: Page): Promise<any> => page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save') ?? 'null'));
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);

async function newGame(page: Page, mode = 'Łatwy'): Promise<void> {
  await startNewGame(page, mode);
  await eventually(page, 'onGround').toBe(true);
}

/** Uses up every life in the hole. */
async function loseAll(page: Page): Promise<void> {
  for (let lives = 2; lives >= 0; lives--) {
    await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.busy)).toBe(false);
    await place(page, 832, FLOOR + 40);
    await expect(page.locator('[data-hud="lives"]')).toHaveText(String(lives));
  }
  await expect(screen(page, 'game-over')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.route('**/levels/chapters.json', (route) =>
    route.fulfill({ json: { chapters: [{ id: 'r1', name: 'R1', levels: ['one', 'two'] }] } }),
  );
  for (const id of ['one', 'two']) await page.route(`**/levels/${id}.json`, (route) => route.fulfill({ json: level(id) }));
  await page.goto('/');
  await expect(screen(page, 'menu')).toBeVisible();
});

test('the menu fits the screen and offers only what makes sense', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Kontynuuj' })).toHaveCount(0);
  // Nothing to buy with before the first game.
  await expect(page.getByRole('button', { name: 'Sklep' })).toHaveCount(0);
  await expect(page.locator('#controls')).toBeHidden();
  const { width, height } = page.viewportSize()!;
  // A closed dock hides its tiles below the screen.
  for (const button of await page.locator('#screen button:not([inert] *)').all()) {
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(48);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  expect(await page.evaluate(() => document.querySelector('#screen')!.scrollWidth)).toBeLessThanOrEqual(width);
});

test('a checkpoint saves, and death returns to it; earlier checkpoints do not undo it', async ({ page }) => {
  await newGame(page);
  await place(page, 600);
  await expect(page.locator('#toast')).toHaveText('Checkpoint!');
  await place(page, 296);
  await page.waitForTimeout(300);
  expect((await saved(page)).checkpointId).toBe('c2');
  await place(page, 832, FLOOR + 40);
  await eventually(page, 'lives').toBe(2);
  await eventually(page, 'x').toBe(600);
  expect((await saved(page)).lives).toBe(2);
});

test('continue restores the checkpoint and belongings after a reload', async ({ page }) => {
  await newGame(page);
  await place(page, 400);
  await eventually(page, 'brushes').toBe(1);
  await place(page, 296);
  await expect.poll(async () => (await saved(page)).checkpointId).toBe('c1');
  await page.reload();
  await choose(page, 'Kontynuuj');
  await eventually(page, 'x').toBe(296);
  expect(await state(page)).toMatchObject({ brushes: 1, lives: 3 });
  await place(page, 400);
  await page.waitForTimeout(400);
  expect((await state(page)).brushes).toBe(1);
});

test('saving by hand keeps new items without moving the checkpoint', async ({ page }) => {
  await newGame(page);
  await place(page, 400);
  await eventually(page, 'brushes').toBe(1);
  await page.locator('#pause').tap();
  await choose(page, 'Zapisz');
  await expect(screen(page, 'pause')).toContainText('Zapisano');
  expect(await saved(page)).toMatchObject({ brushes: 1, checkpointId: null });
  await choose(page, 'Menu');
  await choose(page, 'Kontynuuj');
  await eventually(page, 'x').toBe(40);
});

test('leaving with unsaved items asks first', async ({ page }) => {
  await newGame(page);
  await place(page, 400);
  await eventually(page, 'brushes').toBe(1);
  await page.locator('#pause').tap();
  await choose(page, 'Menu');
  await expect(screen(page, 'quit')).toBeVisible();
  await choose(page, 'Wyjdź bez zapisu');
  expect((await saved(page)).brushes).toBe(0);
  await choose(page, 'Kontynuuj');
  await eventually(page, 'brushes').toBe(0);
});

test('pausing stops the world', async ({ page }) => {
  await newGame(page);
  // No dash before the red is back.
  await expect(page.locator('[data-action="dash"]')).toBeHidden();
  await place(page, 200, 60);
  await page.locator('#pause').tap();
  const { y } = await state(page);
  await page.waitForTimeout(500);
  expect((await state(page)).y).toBe(y);
  await choose(page, 'Wznów');
  await eventually(page, 'onGround').toBe(true);
});

test('reloading after death does not give the life back', async ({ page }) => {
  await newGame(page);
  await place(page, 832, FLOOR + 40);
  await eventually(page, 'lives').toBe(2);
  await page.reload();
  await choose(page, 'Kontynuuj');
  await eventually(page, 'lives').toBe(2);
});

test('finishing leads through the chapter, then to the level list', async ({ page }) => {
  await newGame(page);
  await place(page, 400);
  await eventually(page, 'brushes').toBe(1);
  await place(page, 920);
  // Every brush is not found, but no vampire is left and no life lost: two lamps.
  await expect(screen(page, 'finish').locator('.summary-goal')).toHaveText([/Pędzle1 z 2/, /KolorBez wampirów/, /Bez poprawekBez straty życia/]);
  await expect(screen(page, 'finish').locator('.summary-goal .diya.lit')).toHaveCount(2);
  await expect(screen(page, 'finish')).toContainText('Czas: 0:');
  await choose(page, 'Następny poziom');
  await eventually(page, 'x').toBe(40);
  expect((await saved(page)).levelId).toBe('two');
  await place(page, 920);
  await expect(screen(page, 'finish')).toContainText('Rozdział ukończony');
  // The red is back, and the account keeps it.
  expect((await saved(page)).dash).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:chronicle')!).chapters)).toEqual(['r1']);
  await choose(page, 'Menu');
  await choose(page, 'Kontynuuj');
  await expect(screen(page, 'levels')).toBeVisible();
  await page.locator('#screen').getByRole('tab', { name: /^POZIOM 1:/ }).tap();
  const card = page.getByRole('region', { name: 'POZIOM 1: one' });
  await expect(card.locator('.record-row')).toContainText('Najlepszy czas');
  await expect(card.locator('.record-row .diya.lit')).toHaveCount(2);
  await card.getByRole('button', { name: 'Zagraj ponownie' }).tap();
  await eventually(page, 'x').toBe(40);
  await expect(page.locator('[data-action="dash"]')).toBeVisible();
  await place(page, 400);
  await page.waitForTimeout(400);
  expect((await state(page)).brushes).toBe(1);
  // A new game begins with the red of the account.
  await page.locator('#pause').tap();
  await choose(page, 'Menu');
  await newGame(page);
  await expect(page.locator('[data-action="dash"]')).toBeVisible();
});

for (const [mode, expected] of [['Łatwy', 'two'], ['Klasyczny', 'one']] as const) {
  test(`game over in mode ${mode} starts from level ${expected}`, async ({ page }) => {
    test.setTimeout(60_000);
    await newGame(page, mode);
    await place(page, 920);
    await choose(page, 'Następny poziom');
    await eventually(page, 'x').toBe(40);
    await place(page, 600);
    await expect.poll(async () => (await saved(page)).checkpointId).toBe('c2');
    await loseAll(page);
    expect(await saved(page)).toMatchObject({ levelId: expected, lives: 3, checkpointId: null });
    await choose(page, 'Zacznij od nowa');
    await eventually(page, 'x').toBe(40);
    expect((await state(page)).lives).toBe(3);
  });
}

test('a new game shows what it overwrites before starting', async ({ page }) => {
  await newGame(page);
  await place(page, 296);
  await expect.poll(async () => (await saved(page)).checkpointId).toBe('c1');
  await page.reload();
  await fromMenu(page, 'Nowa gra');
  // The dialog says what is lost before anything is.
  await expect(screen(page, 'new-game')).toContainText('ZACZYNA SIĘ OD NOWA');
  await page.locator('#screen').getByRole('radio', { name: 'Klasyczny' }).tap();
  await choose(page, 'Anuluj');
  expect(await saved(page)).toMatchObject({ mode: 'easy', checkpointId: 'c1' });
  await startNewGame(page, 'Klasyczny');
  await eventually(page, 'x').toBe(40);
  expect(await saved(page)).toMatchObject({ mode: 'classic', checkpointId: null });
});

test('a damaged save is ignored', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('garlic-girl:save', '{"version":1,"lives":-5}'));
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kontynuuj' })).toHaveCount(0);
});

test('settings change the controls and survive a reload', async ({ page }) => {
  await choose(page, 'Ustawienia');
  await page.locator('#screen').getByRole('tab', { name: 'Sterowanie' }).tap();
  await page.locator('#screen').getByRole('slider', { name: 'Rozmiar przycisków' }).fill('140');
  await choose(page, 'Strzałki po prawej');
  await page.reload();
  await newGame(page);
  const jump = (await page.locator('[data-action="jump"]').boundingBox())!;
  const dpad = (await page.locator('#dpad').boundingBox())!;
  expect(dpad.x).toBeGreaterThan(jump.x);
  expect(jump.width).toBeGreaterThan(60);
});

test('the last level finishes the chapter, and its epilogue follows with the new colour', async ({ page }) => {
  await page.route('**/levels/chapters.json', (route) =>
    route.fulfill({ json: { chapters: [{ id: 'r1', name: 'R1', levels: ['one', 'two'], epilogue: 'three' }] } }),
  );
  await page.route('**/levels/three.json', (route) => route.fulfill({ json: level('three') }));
  await page.reload();
  await newGame(page);
  await place(page, 920);
  await choose(page, 'Następny poziom');
  await eventually(page, 'x').toBe(40);
  await place(page, 920);
  await expect(screen(page, 'finish')).toContainText('Rozdział ukończony');
  expect((await saved(page)).dash).toBe(true);
  await choose(page, 'Epilog');
  await eventually(page, 'x').toBe(40);
  expect((await saved(page)).levelId).toBe('three');
  await place(page, 920);
  await expect(screen(page, 'finish')).toContainText('Epilog ukończony');
  await expect(screen(page, 'finish').getByRole('button', { name: 'Następny poziom' })).toHaveCount(0);
  await choose(page, 'Menu');
  await choose(page, 'Kontynuuj');
  await expect(screen(page, 'levels')).toBeVisible();
  await expect(page.locator('#screen').getByRole('tab', { name: /^EPILOG:/ })).toBeVisible();
});

test('a level still to come waits behind „Już wkrótce”, with the epilogue after it', async ({ page }) => {
  await page.route('**/levels/chapters.json', (route) =>
    route.fulfill({ json: { chapters: [{ id: 'r1', name: 'R1', levels: ['one', 'two'], epilogue: 'three', upcoming: ['two'] }] } }),
  );
  await page.reload();
  await newGame(page);
  await place(page, 920);
  await expect(screen(page, 'finish')).toContainText('Poziom ukończony');
  await expect(screen(page, 'finish')).toContainText('Następny Poziom już wkrótce.');
  await expect(screen(page, 'finish').getByRole('button', { name: 'Następny poziom' })).toHaveCount(0);
  await choose(page, 'Menu');
  await choose(page, 'Kontynuuj');
  await expect(screen(page, 'levels')).toBeVisible();
  await expect(page.locator('#screen')).toContainText('JUŻ WKRÓTCE');
  expect((await saved(page)).levelId).toBe('one');
});

test('an admin plays the levels still to come', async ({ page }) => {
  await page.route('**/api/me', (route) => route.fulfill({ json: { id: 1, nick: 'Admin', admin: true, revision: 0, lastWrite: null, state: {} } }));
  await page.route('**/levels/chapters.json', (route) =>
    route.fulfill({ json: { chapters: [{ id: 'r1', name: 'R1', levels: ['one', 'two'], upcoming: ['two'] }] } }),
  );
  await page.reload();
  await newGame(page);
  await place(page, 920);
  await expect(screen(page, 'finish')).not.toContainText('już wkrótce');
  await choose(page, 'Następny poziom');
  await eventually(page, 'x').toBe(40);
  expect((await saved(page)).levelId).toBe('two');
});

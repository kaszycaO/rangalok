import { expect, test, type Page } from './fixtures';

const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name, exact: true }).tap();
const room = (page: Page): Promise<any> => page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:room')!));
const PLACED = { id: 'plant', surface: 'floor', u: 0.5, v: 0.5 };

test.beforeEach(async ({ page }) => {
  const text = JSON.stringify({ owned: ['plant', 'garlic-braid', 'wall-mandala'], placed: [PLACED, { id: 'garlic-braid', surface: 'back', u: 0.5, v: 0.3 }], wallpaper: null, flooring: null });
  await page.addInitScript((value) => { if (!localStorage.getItem('garlic-girl:room')) localStorage.setItem('garlic-girl:room', value); }, text);
  await page.goto('/');
  await expect(screen(page, 'menu')).toBeVisible();
  await expect(page.locator('#room')).toBeVisible();
  await choose(page, 'Mój pokój');
});

const drag = async (page: Page, from: [number, number], to: [number, number]): Promise<void> => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
  await page.mouse.up();
};

test('things are dragged, on walls from one to another, and stay after a reload', async ({ page }) => {
  const { width, height } = page.viewportSize()!;
  // Just above the plant's foot: the middle of the floor.
  await drag(page, [width * 0.5, height * 0.81], [width * 0.3, height * 0.81]);
  await expect(page.locator('.hint')).toHaveText('Monstera');
  await drag(page, [width * 0.5, height * 0.34], [width * 0.06, height * 0.4]);
  await expect(page.locator('.hint')).toHaveText('Warkocz czosnku');
  const check = async (): Promise<void> => {
    const { placed } = await room(page);
    expect(placed.find(({ id }: any) => id === 'plant').u).toBeLessThan(0.4);
    expect(placed.find(({ id }: any) => id === 'garlic-braid').surface).toBe('left');
  };
  await check();
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();
  await check();
});

test('things go to the box and back, and walls change', async ({ page }) => {
  await choose(page, 'Wybierz');
  await expect(page.locator('.hint')).toHaveText('Monstera');
  await page.keyboard.press('ArrowLeft');
  expect((await room(page)).placed.find(({ id }: any) => id === 'plant').u).toBeLessThan(0.5);
  await choose(page, 'Schowaj');
  expect((await room(page)).placed.map(({ id }: any) => id)).toEqual(['garlic-braid']);
  await choose(page, 'Rzeczy');
  await page.getByRole('button', { name: 'Monstera' }).tap();
  await expect(screen(page, 'room')).toBeVisible();
  expect((await room(page)).placed).toHaveLength(2);
  await choose(page, 'Rzeczy');
  await page.getByRole('button', { name: 'Tapeta w mandale' }).tap();
  expect((await room(page)).wallpaper).toBe('wall-mandala');
  await choose(page, 'Wróć');
  await expect(screen(page, 'menu')).toBeVisible();
});

test('the shop takes brushes once and shows what was bought', async ({ page }) => {
  const save = { version: 1, mode: 'easy', levelId: 'bazar', checkpointId: null, lives: 4, brushes: 100, hasGarlic: false, collected: {}, completed: [] };
  await page.evaluate((text) => localStorage.setItem('garlic-girl:save', text), JSON.stringify(save));
  await page.reload();
  await choose(page, 'Sklep');
  const item = (name: string) => screen(page, 'shop').getByRole('button', { name });
  await expect(page.locator('#screen .intro p')).toHaveText('Masz Pędzli: 100');
  await item('Łóżko z baldachimem').tap();
  await choose(page, 'Nie teraz');
  await item('Łóżko z baldachimem').tap();
  await choose(page, 'Kup');
  await expect(item('Łóżko z baldachimem')).toBeDisabled();
  await expect(item('Łóżko z baldachimem')).toContainText('Kupione');
  await expect(item('Biurko')).toBeDisabled();
  await expect(item('Biurko')).toContainText('brakuje 40');
  // Saved at once, both of them.
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save')!).brushes)).toBe(20);
  expect((await room(page)).owned).toContain('bed');
  expect((await room(page)).placed.map(({ id }: any) => id)).toContain('bed');
});

test('the tools fit the screen', async ({ page }) => {
  const { width, height } = page.viewportSize()!;
  for (const button of await page.locator('.tools button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(box.height).toBeGreaterThanOrEqual(48);
  }
});

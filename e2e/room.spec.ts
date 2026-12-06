import { expect, fromMenu, test, type Page } from './fixtures';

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
  await fromMenu(page, 'Urządź');
});
const chosen = (page: Page) => page.locator('.thing-tools .name');

const drag = async (page: Page, from: [number, number], to: [number, number]): Promise<void> => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
  await page.mouse.up();
};

test('things are dragged, on walls from one to another, and stay after a reload', async ({ page }) => {
  const { width, height } = page.viewportSize()!;
  // The plant's leaves, above the tray.
  await drag(page, [width * 0.5, height * 0.7], [width * 0.3, height * 0.7]);
  await expect(chosen(page)).toHaveText('Monstera');
  await drag(page, [width * 0.5, height * 0.34], [width * 0.06, height * 0.4]);
  await expect(chosen(page)).toHaveText('Warkocz czosnku');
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
  // The first arrow chooses the bottom thing, the next ones move it.
  await page.keyboard.press('ArrowLeft');
  await expect(chosen(page)).toHaveText('Monstera');
  await page.keyboard.press('ArrowLeft');
  expect((await room(page)).placed.find(({ id }: any) => id === 'plant').u).toBeLessThan(0.5);
  await choose(page, 'Schowaj');
  expect((await room(page)).placed.map(({ id }: any) => id)).toEqual(['garlic-braid']);
  const stash = () => page.getByRole('button', { name: /^Schowane/ }).tap();
  await stash();
  await page.getByRole('button', { name: 'Monstera: wyjmij do pokoju' }).tap();
  // The box closes and the thing stands in the room, chosen.
  await expect(page.locator('.stash')).toBeHidden();
  await expect(chosen(page)).toHaveText('Monstera');
  await expect(screen(page, 'room')).toBeVisible();
  expect((await room(page)).placed).toHaveLength(2);
  await stash();
  await page.getByRole('button', { name: 'Tapeta w mandale: użyj' }).tap();
  expect((await room(page)).wallpaper).toBe('wall-mandala');
  await stash();
  await expect(page.getByRole('button', { name: 'Tapeta w mandale: zdejmij' })).toBeVisible();
  await choose(page, 'Wróć');
  await choose(page, 'Gotowe');
  await expect(screen(page, 'menu')).toBeVisible();
});

test('the shop takes brushes once and shows what was bought', async ({ page }) => {
  const save = { version: 1, mode: 'easy', levelId: 'bazar', checkpointId: null, lives: 4, brushes: 100, hasGarlic: false, collected: {}, completed: [] };
  await page.evaluate((text) => localStorage.setItem('garlic-girl:save', text), JSON.stringify(save));
  await page.reload();
  await fromMenu(page, 'Sklep');
  const shop = screen(page, 'shop');
  const item = (name: string) => shop.getByRole('button', { name: new RegExp(`^${name},`) });
  await expect(shop.locator('.ui-head')).toContainText('100');
  // Chosen first: it stands in the room only as a preview.
  await item('Łóżko z baldachimem').tap();
  await expect(shop).toContainText('Podgląd: Łóżko z baldachimem');
  expect((await room(page)).owned).not.toContain('bed');
  // The preview closes and the shop stays open.
  await shop.getByRole('button', { name: 'Zamknij podgląd' }).tap();
  await expect(shop).not.toContainText('Podgląd:');
  await expect(shop).toContainText('Wybierz rzecz');
  await item('Łóżko z baldachimem').tap();
  await choose(page, 'Kup za 80');
  await expect(item('Łóżko z baldachimem')).toContainText('Kupione');
  await expect(shop.getByRole('button', { name: 'Kupione', exact: true })).toBeDisabled();
  await item('Biurko').tap();
  await expect(shop).toContainText('Brakuje 40 Pędzli.');
  await expect(shop.getByRole('button', { name: 'Kup za 60' })).toBeDisabled();
  // Saved at once, both of them.
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save')!).brushes)).toBe(20);
  expect((await room(page)).owned).toContain('bed');
  expect((await room(page)).placed.map(({ id }: any) => id)).toContain('bed');
});

test('the buttons fit the screen', async ({ page }) => {
  const { width, height } = page.viewportSize()!;
  for (const button of await page.locator('.furnish-top button, .stash-open').all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(box.height).toBeGreaterThanOrEqual(48);
  }
});

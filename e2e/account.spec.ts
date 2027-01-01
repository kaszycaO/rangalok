import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// The whole way, with the real server.
test.describe.configure({ mode: 'serial' });

const invite = (...args: string[]): string => execFileSync('node', ['server/invite.ts', ...args], { env: { ...process.env, ...API_ENV } }).toString().trim();
const nickFor = (name: string): string => `${name}_${Math.random().toString(36).slice(2, 8)}`;
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name }).click();

async function register(page: Page, nick: string, code: string): Promise<void> {
  await page.goto('/');
  await choose(page, 'Mam zaproszenie');
  await page.getByLabel('Kod').fill(code);
  await page.getByLabel('Nick').fill(nick);
  await page.getByLabel('Hasło').fill('password1');
  await choose(page, 'Załóż konto');
}

async function login(page: Page, nick: string): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Nick').fill(nick);
  await page.getByLabel('Hasło').fill('password1');
  await choose(page, 'Zaloguj');
  await expect(screen(page, 'menu')).toBeVisible();
}

test('nobody plays without an account, not even a single level', async ({ page }) => {
  for (const address of ['/', '/?level=poligon']) {
    await page.goto(address);
    await expect(screen(page, 'login')).toBeVisible();
  }
  await register(page, nickFor('x'), 'NIEMAKODU');
  await expect(page.getByRole('alert')).toHaveText('Ten kod nie działa albo jest już użyty.');
  await expect(screen(page, 'register')).toBeVisible();
});

test('an old game moves to the account and then to another device', async ({ page, browser }) => {
  await page.goto('/');
  const save = { version: 1, mode: 'easy', levelId: 'bazar', checkpointId: null, lives: 4, brushes: 12, hasGarlic: false, collected: {}, completed: [] };
  await page.evaluate((text) => localStorage.setItem('garlic-girl:save', text), JSON.stringify(save));
  const nick = nickFor('gracz');
  await register(page, nick, invite());
  await expect(page.locator('#screen').getByRole('button', { name: 'Kontynuuj' })).toBeVisible();

  const context = await browser.newContext();
  const other = await context.newPage();
  await login(other, nick);
  await expect(other.locator('#screen').getByRole('button', { name: 'Kontynuuj' })).toBeVisible();
  expect(await other.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save')!).brushes)).toBe(12);
  await context.close();

  await choose(page, 'Konto');
  await choose(page, 'Wyloguj');
  await expect(screen(page, 'login')).toBeVisible();
});

test('the form fits the screen', async ({ page }) => {
  await page.goto('/');
  await choose(page, 'Mam zaproszenie');
  const { width, height } = page.viewportSize()!;
  for (const item of await page.locator('#screen :is(input, button)').all()) {
    const box = (await item.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
  }
});

test('the admin invites and loads a scenario', async ({ page, browser }) => {
  const admin = nickFor('admin');
  const nick = nickFor('ola');
  await register(page, admin, invite('--admin'));
  await expect(screen(page, 'menu')).toBeVisible();
  await page.goto('/admin/');
  await expect(page.getByRole('heading', { name: 'Stan serwera' })).toBeVisible();
  await page.getByRole('tab', { name: 'Balans Fal' }).click();
  await expect(page.getByRole('heading', { name: 'Balans Fal' })).toBeVisible();
  await page.getByRole('tab', { name: 'Balans Wypraw' }).click();
  await expect(page.getByRole('heading', { name: 'Balans Wypraw' })).toBeVisible();
  await expect(page.locator('#tab-content')).not.toContainText('Wczytuję');
  await expect(page.locator('#tab-content')).not.toContainText('Nie udało się');
  await page.getByRole('tab', { name: 'Zaproszenia' }).click();
  await page.getByPlaceholder('Dla kogo').fill('Ola');
  await page.getByRole('button', { name: 'Utwórz kod' }).click();
  await expect(page.locator('#message')).toContainText('Kod: ');
  const code = (await page.locator('#message').textContent())!.replace('Kod: ', '');

  const context = await browser.newContext();
  const player = await context.newPage();
  await register(player, nick, code);
  await expect(screen(player, 'menu')).toBeVisible();
  await player.goto('/admin/');
  await expect(player.locator('#message')).toHaveText('Panel jest tylko dla admina.');

  const name = nickFor('Boss');
  page.on('dialog', (dialog) => void dialog.accept(name));
  await page.reload();
  await page.getByRole('tab', { name: 'Scenariusze' }).click();
  await page.locator('section').filter({ hasText: 'Scenariusze' }).locator('select').first().selectOption('ogrody');
  await page.getByRole('spinbutton').nth(1).fill('300');
  await page.getByRole('button', { name: 'Nowy', exact: true }).click();
  await page.getByRole('button', { name: 'Zapisz', exact: true }).click();
  await expect(page.locator('#message')).toContainText('Zapisano scenariusz');
  await page.getByRole('button', { name: 'Wróć' }).click();
  await page.getByRole('tab', { name: 'Konta' }).click();
  await page.getByRole('row').filter({ hasText: nick }).first().locator('select').first().selectOption(name);
  await expect(page.locator('#message')).toContainText('Wczytano');

  // Only Multiplayer, then the Fabuła again, with her game as it was.
  const row = page.getByRole('row').filter({ hasText: nick }).first();
  await row.locator('select').nth(1).selectOption('Zablokuj fabułę');
  await expect(row).toContainText('tylko multi');
  await player.goto('/?level=ogrody');
  await expect(player.locator('#screen').getByRole('button', { name: 'Graj', exact: true })).toBeVisible();
  for (const name of ['Rozdziały', 'Kronika', 'Nowa gra', 'Kontynuuj']) await expect(player.locator('#screen').getByText(name, { exact: true })).toHaveCount(0);
  await player.locator('#screen').getByRole('button', { name: 'Graj', exact: true }).click();
  await expect(player.locator('#screen')).toContainText('Wyprawa');
  await row.locator('select').nth(1).selectOption('Odblokuj fabułę');
  await expect(row).not.toContainText('tylko multi');

  await player.goto('/');
  await expect(player.locator('#screen').getByRole('button', { name: 'Kontynuuj' })).toBeVisible();
  expect(await player.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save')!))).toMatchObject({ levelId: 'ogrody', brushes: 300 });
  await context.close();
});

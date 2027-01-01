import { execFileSync } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches: into public games that go on (Fale §12.3).
// Two games at once, and two accounts made on the way.
test.setTimeout(120_000);

const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const press = (page: Page, name: string | RegExp): Promise<void> => page.locator('#screen').getByRole('button', { name }).click();

async function newPlayer(browser: Browser, name: string, path = '/'): Promise<{ page: Page; nick: string }> {
  const page = await (await browser.newContext()).newPage();
  const nick = `${name}${Math.random().toString(36).slice(2, 6)}`;
  await page.goto(path);
  await press(page, 'Mam zaproszenie');
  await page.getByLabel('Kod').fill(invite());
  await page.getByLabel('Nick').fill(nick);
  await page.getByLabel('Hasło').fill('password1');
  await press(page, 'Załóż konto');
  return { page, nick };
}

async function openMultiplayer(page: Page): Promise<void> {
  await expect(screen(page, 'menu')).toBeVisible();
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await expect(screen(page, 'fale')).toBeVisible();
}

const playing = (page: Page, mode: 'fale' | 'wyprawa'): Promise<boolean> =>
  page.evaluate((key) => (window as unknown as { garlicGirl: { game: { scene: { isActive: (key: string) => boolean } } } }).garlicGirl.game.scene.isActive(key), mode);

test('a stranger finds a Wyprawa that goes on in the list, and is with the team at once', async ({ browser }) => {
  const host = await newPlayer(browser, 'host');
  await openMultiplayer(host.page);
  await host.page.getByRole('radio', { name: 'Wyprawa' }).click();
  await press(host.page, 'Lista gier');
  await expect(screen(host.page, 'fale-games')).toBeVisible();
  await press(host.page, 'Utwórz publiczną Poczekalnię');
  await expect(screen(host.page, 'fale-lobby')).toBeVisible();

  const late = await newPlayer(browser, 'late');
  await openMultiplayer(late.page);
  await press(late.page, 'Lista gier');
  const row = late.page.locator('.mp-game', { hasText: host.nick });
  await expect(row).toContainText('Czeka na graczy');
  await press(host.page, /^Start/);
  await expect.poll(() => playing(host.page, 'wyprawa')).toBe(true);
  // The list changes by itself.
  await expect(row).toContainText('Gra trwa · 1. Kraina');
  await expect(row).toContainText('1/6');
  await row.getByRole('button', { name: /Dołącz/ }).click();
  await expect.poll(() => playing(late.page, 'wyprawa')).toBe(true);
  await expect(late.page.locator('#run-hud .fh-mate')).toContainText(host.nick);
  await expect(host.page.locator('#run-hud .fh-mate')).toContainText(late.nick);
  await expect(host.page.locator('#run-hud .fh-mate .fale-hearts')).toBeVisible();
});

test('a link with a code leads into the Poczekalnia, also through the making of an account', async ({ browser }) => {
  const host = await newPlayer(browser, 'host');
  await openMultiplayer(host.page);
  await press(host.page, 'Utwórz');
  const code = (await host.page.locator('.fale-code').textContent())!.replace('-', '');
  const guest = await newPlayer(browser, 'guest', `/?poczekalnia=${code}`);
  await expect(screen(guest.page, 'fale-lobby')).toBeVisible();
  await expect(guest.page.locator('.fale-place:not(.empty)')).toHaveCount(2);
  // Not again after a reload.
  expect(new URL(guest.page.url()).search).toBe('');
});

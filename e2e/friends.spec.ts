import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches.
test.describe.configure({ mode: 'serial' });

const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);

/** A new account in a new browser, in the main menu. */
async function newPlayer(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Mam zaproszenie' }).click();
  await page.getByLabel('Kod').fill(invite());
  await page.getByLabel('Nick').fill(`${name}${Math.random().toString(36).slice(2, 6)}`);
  await page.getByLabel('Hasło').fill('password1');
  await page.locator('#screen').getByRole('button', { name: 'Załóż konto' }).click();
  await expect(screen(page, 'menu')).toBeVisible();
  return page;
}

async function openFale(page: Page): Promise<void> {
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await expect(screen(page, 'fale')).toBeVisible();
}


async function openFriends(page: Page): Promise<void> {
  await page.locator('#screen').getByRole('button', { name: /^Znajomi/ }).click();
  await expect(screen(page, 'friends')).toBeVisible();
}

test('friends add each other by nick#numer and one invites the other into Fale', async ({ browser }) => {
  const host = await newPlayer(browser, 'host');
  const friend = await newPlayer(browser, 'friend');
  await openFriends(host);
  const hostTag = (await host.locator('.friend-me b').textContent())!;
  expect(hostTag).toMatch(/^host\w+#\d{4}$/);
  await host.locator('#screen').getByRole('button', { name: 'Zamknij' }).click();

  await openFriends(friend);
  await friend.getByLabel('Nick i numer znajomego').fill(hostTag);
  await friend.locator('#screen').getByRole('button', { name: 'Dodaj' }).click();
  await expect(friend.locator('#screen [role="status"]')).toHaveText('Zaproszenie wysłane.');
  await expect(friend.locator('.friend-list')).toContainText('wysłane');

  await openFriends(host);
  await host.locator('#screen').getByRole('button', { name: 'Przyjmij' }).click();
  await expect(host.locator('.friend-list li')).toHaveCount(1);
  await expect(host.locator('.friend-status')).toHaveText('w menu');
  await host.locator('#screen').getByRole('button', { name: 'Zamknij' }).click();

  await openFale(host);
  await host.locator('#screen').getByRole('button', { name: 'Utwórz' }).click();
  await expect(screen(host, 'fale-lobby')).toBeVisible();
  await host.locator('#screen').getByRole('button', { name: 'Zaproś', exact: true }).first().click();
  await expect(screen(host, 'friends-invite')).toBeVisible();
  await host.locator('#screen').getByRole('button', { name: 'Zaproś' }).click();
  await expect(host.locator('.ui-shade [role="status"]')).toHaveText(/^Zaproszono/);
  await host.locator('#screen').getByRole('button', { name: 'Zamknij' }).click();
  await expect(screen(host, 'fale-lobby')).toBeVisible();

  // She hears of it the next time her page says where she is; a reload says it at once.
  await friend.reload();
  await expect(screen(friend, 'menu')).toBeVisible();
  const toast = friend.locator('.game-invite');
  await expect(toast).toContainText(`${hostTag} zaprasza do Fal`);
  await toast.getByRole('button', { name: 'Dołącz' }).click();
  await expect(screen(friend, 'fale-lobby')).toBeVisible();
  await expect(host.locator('.fale-place:not(.empty)')).toHaveCount(2);
});

test('the window Zaproś notices a friend who comes online while it is open, and nobody is asked twice', async ({ browser }) => {
  const host = await newPlayer(browser, 'host');
  const friend = await newPlayer(browser, 'friend');
  await openFriends(host);
  const hostTag = (await host.locator('.friend-me b').textContent())!;
  await openFriends(friend);
  const friendTag = (await friend.locator('.friend-me b').textContent())!;
  const ask = async (page: Page, tag: string): Promise<void> => {
    await page.getByLabel('Nick i numer znajomego').fill(tag);
    await page.locator('#screen').getByRole('button', { name: 'Dodaj' }).click();
  };
  const said = (page: Page) => page.locator('#screen [role="status"]:not([inert] *)');

  await ask(friend, hostTag);
  await expect(said(friend)).toHaveText('Zaproszenie wysłane.');
  await ask(friend, hostTag);
  await expect(said(friend)).toHaveText('Zaproszenie już wysłane, czeka na odpowiedź.');
  // Asking back says yes.
  await ask(host, friendTag);
  await expect(said(host)).toHaveText('Jesteście znajomymi!');
  await ask(host, friendTag);
  await expect(said(host)).toHaveText('Już jesteście znajomymi.');

  // The friend is away: her page is closed and the server has not heard of her for long.
  const context = friend.context();
  await friend.close();
  const db = new DatabaseSync(API_ENV.DB_PATH);
  db.exec('PRAGMA busy_timeout = 5000');
  db.prepare('UPDATE accounts SET presence_at = 0 WHERE nick = ?').run(friendTag.split('#')[0]!);
  db.close();
  await host.locator('#screen').getByRole('button', { name: 'Zamknij' }).click();
  await openFale(host);
  await host.locator('#screen').getByRole('button', { name: 'Utwórz' }).click();
  await host.locator('#screen').getByRole('button', { name: 'Zaproś', exact: true }).first().click();
  await expect(screen(host, 'friends-invite')).toContainText('Nikt ze znajomych nie jest teraz online.');
  await expect(host.locator('.friend-list li')).toContainText(`${friendTag}offline`);

  // She opens the game; the host's window stays open.
  const back = await context.newPage();
  await back.goto('/');
  await expect(screen(back, 'menu')).toBeVisible();
  await expect(host.locator('.friend-status')).toHaveText('w menu');
  await host.locator('#screen').getByRole('button', { name: 'Zaproś', exact: true }).click();
  await expect(said(host)).toHaveText(`Zaproszono: ${friendTag}.`);
  await expect(back.locator('.game-invite')).toContainText(`${hostTag} zaprasza do Fal`);
});

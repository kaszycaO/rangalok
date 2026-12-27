import { execFileSync } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches.
test.describe.configure({ mode: 'serial' });

const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);

const nicks = new WeakMap<Page, string>();

/** A new account in a new browser, in the main menu. */
async function newPlayer(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Mam zaproszenie' }).click();
  await page.getByLabel('Kod').fill(invite());
  const nick = `${name}${Math.random().toString(36).slice(2, 6)}`;
  nicks.set(page, nick);
  await page.getByLabel('Nick').fill(nick);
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

/** As if her account had played Fale on another device: the match server writes these statistics. */
async function played(page: Page, stats: { best: Record<string, number>; feats: string[]; sieges: number }): Promise<void> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(API_ENV.DB_PATH);
  try {
    const row = db.prepare('SELECT id FROM accounts WHERE nick = ?').get(nicks.get(page)!) as { id: number };
    db.prepare("INSERT INTO fale_stats (account_id, matches, best, feats, sieges) VALUES (?, 1, ?, ?, ?)").run(row.id, JSON.stringify(stats.best), JSON.stringify(stats.feats), stats.sieges);
  } finally {
    db.close();
  }
}

test('Kamienie milowe and Osiągnięcia of Fale come to her account (§15)', async ({ browser }) => {
  const page = await newPlayer(browser, 'milestone');
  await played(page, { best: { 2: 26 }, feats: ['legendary'], sieges: 2 });
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();
  await expect(page.locator('#award')).toContainText('Nagroda za Fale', { timeout: 30_000 });
  const owned = await page.evaluate(() => (JSON.parse(localStorage.getItem('garlic-girl:room') ?? '{}') as { owned: string[] }).owned);
  expect(owned).toEqual(expect.arrayContaining(['character-bazaarLomdi', 'character-trytytka', 'garlic-wreath']));
  expect(owned).not.toContain('character-trytytkaBare');
  expect(owned.filter((id) => id.startsWith('painting-siege-'))).toHaveLength(2);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:achievements') ?? '[]') as string[])).toEqual(expect.arrayContaining(['faleShift', 'faleGuard', 'faleGambler']));

  await openFale(page);
  await page.locator('#screen').getByRole('button', { name: 'Postać' }).click();
  await expect(screen(page, 'fale-creator')).toBeVisible();
  await page.getByRole('tab', { name: 'Gotowe' }).click();
  await expect(page.getByRole('button', { name: 'Lomdi w stroju bazarowym', exact: true })).not.toHaveClass(/locked/);
  await expect(page.getByRole('button', { name: 'Zamaskowana Wampirzyca', exact: true })).not.toHaveClass(/locked/);
  await expect(page.getByRole('button', { name: /Trytytka bez maski/ })).toHaveCount(0);
});

import { execFileSync } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches.
const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);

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

async function openMultiplayer(page: Page): Promise<void> {
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();
}

type Game = { garlicGirl: { game: { scene: { isActive: (key: string) => boolean; getScene: (key: string) => { predictor: { character: { mover: { body: { x: number } } } | null } } } } } };
const playing = (page: Page): Promise<boolean> => page.evaluate(() => (window as unknown as Game).garlicGirl.game.scene.isActive('wyprawa'));
const ownX = (page: Page): Promise<number | null> => page.evaluate(() => (window as unknown as Game).garlicGirl.game.scene.getScene('wyprawa').predictor.character?.mover.body.x ?? null);

test('two friends set out on a Wyprawa, one comes back after a reload', async ({ browser }) => {
  test.setTimeout(60_000);
  const host = await newPlayer(browser, 'host');
  const friend = await newPlayer(browser, 'friend');
  await openMultiplayer(host);
  await expect(screen(host, 'fale')).toBeVisible();
  await host.getByRole('radio', { name: 'Wyprawa' }).click();
  await expect(host.locator('#screen h1')).toHaveText('Multiplayer');
  await host.locator('#screen').getByRole('button', { name: 'Utwórz' }).click();
  await expect(screen(host, 'fale-lobby')).toBeVisible();
  await expect(host.locator('#screen')).toContainText('Wyprawa');
  const code = (await host.locator('.fale-code').textContent())!;

  await openMultiplayer(friend);
  await friend.getByRole('button', { name: 'Mam kod' }).click();
  await friend.getByLabel('Kod Poczekalni').fill(code);
  await friend.locator('#screen').getByRole('button', { name: 'Dołącz', exact: true }).click();
  await friend.locator('#screen').getByRole('button', { name: 'Gotowe' }).click();
  await host.locator('#screen').getByRole('button', { name: 'Start' }).click();
  await expect.poll(() => playing(host)).toBe(true);
  await expect.poll(() => playing(friend)).toBe(true);
  await expect(host.locator('#screen')).toBeHidden();
  await expect(host.locator('#run-hud')).toContainText(/Dachy bazaru|Stare Miasto/);
  await expect(host.locator('#run-hud .run-threshold')).toHaveText('Spokojnie');

  // After the countdown she walks, and the server agrees with where she is.
  await expect.poll(() => ownX(host)).not.toBeNull();
  await host.waitForTimeout(3500);
  const before = (await ownX(host))!;
  await host.keyboard.down('ArrowRight');
  await host.waitForTimeout(500);
  await host.keyboard.up('ArrowRight');
  await expect.poll(async () => Math.abs((await ownX(host))! - before)).toBeGreaterThan(20);

  // A reload loses the line: within the minute she is back.
  await friend.reload();
  await expect(screen(friend, 'menu')).toBeVisible();
  await openMultiplayer(friend);
  await expect.poll(() => playing(friend)).toBe(true);
  await expect(friend.locator('#run-hud')).toContainText(/Dachy bazaru|Stare Miasto/);

  await friend.keyboard.press('Escape');
  await expect(screen(friend, 'run-menu')).toBeVisible();
  await friend.locator('#screen').getByRole('button', { name: 'Opuść Wyprawę' }).click();
  await expect(screen(friend, 'menu')).toBeVisible();
  expect(await playing(host)).toBe(true);
});

test('what a Wyprawa proved comes to her account, with the Ranking and the numbers in the Konto', async ({ browser }) => {
  const page = await newPlayer(browser, 'traveller');
  const nick = await page.evaluate(async () => ((await (await fetch('/api/me')).json()) as { nick: string }).nick);
  // As the match server writes them.
  const db = new DatabaseSync(API_ENV.DB_PATH);
  const { id } = db.prepare('SELECT id FROM accounts WHERE nick = ?').get(nick) as { id: number };
  db.prepare('INSERT INTO run_stats (account_id, runs, wins, kills, farthest, fastest, feats) VALUES (?, 2, 1, 321, 4, 1500000, ?)').run(id, JSON.stringify(['firstLand', 'audience', 'taxman']));
  db.prepare("INSERT INTO run_results (players, completed, reached, won, time, beaten, nicks, team_key, season, created_at) VALUES (1, 4, 1400000, 1, 1500000, 321, ?, ?, 1, 1)").run(JSON.stringify([nick]), `,${id},`);
  db.close();
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();
  await expect(page.locator('#award')).toContainText('Nagroda za Wyprawę', { timeout: 30_000 });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:achievements') ?? '[]') as string[])).toEqual(expect.arrayContaining(['runFirst', 'runAudience']));

  await openMultiplayer(page);
  await page.getByRole('radio', { name: 'Wyprawa' }).click();
  await page.locator('#screen').getByRole('button', { name: 'Postać' }).click();
  await page.getByRole('tab', { name: 'Gotowe' }).click();
  await expect(page.getByRole('button', { name: 'Poborca Barw', exact: true })).not.toHaveClass(/locked/);
  await expect(page.getByRole('button', { name: 'Komendant Straży', exact: true })).not.toHaveClass(/locked/);
  await page.keyboard.press('Escape');
  await page.locator('#screen').getByRole('button', { name: 'Ranking' }).click();
  // The farthest first; the header of the time sorts by it.
  await expect(page.locator('.fale-entry.you').getByRole('cell', { name: '4', exact: true })).toBeVisible();
  await page.locator('.fale-ranking-list').getByRole('button', { name: 'Czas' }).click();
  await expect(page.locator('.fale-entry.you')).toContainText('25:00');
});

import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches.
const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);

/** As if her account had picked them up: the match server writes them. */
async function giveFinds(nick: string, finds: readonly string[]): Promise<void> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(API_ENV.DB_PATH, { timeout: 5000 });
  try {
    for (const loot of finds) db.prepare('INSERT INTO collection (account_id, loot) SELECT id, ? FROM accounts WHERE nick = ?').run(loot, nick);
  } finally {
    db.close();
  }
}

test('the Kolekcja tells all about what she has had, and only the name of the rest', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Mam zaproszenie' }).click();
  await page.getByLabel('Kod').fill(invite());
  const nick = `zbieracz${Math.random().toString(36).slice(2, 6)}`;
  await page.getByLabel('Nick').fill(nick);
  await page.getByLabel('Hasło').fill('password1');
  await page.locator('#screen').getByRole('button', { name: 'Załóż konto' }).click();
  await expect(screen(page, 'menu')).toBeVisible();
  await giveFinds(nick, ['sharp', 'oath', 'knife']);
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();

  // The four buttons of the head are all within the screen.
  await expect(screen(page, 'fale')).toBeVisible();
  const { width } = page.viewportSize()!;
  for (const name of [/^Sklep/, /^Kolekcja/, /^Ranking/, /^Znajomi/]) {
    const box = (await page.locator('#screen').getByRole('button', { name }).first().boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  await page.locator('#screen').getByRole('button', { name: 'Kolekcja' }).click();
  await expect(screen(page, 'fale-collection')).toBeVisible();
  const detail = page.locator('.mp-collected');
  await expect(page.locator('.mp-find.mine')).toHaveCount(2);

  await page.getByRole('button', { name: 'Ostry czosnek', exact: true }).click();
  await expect(detail).toContainText('Zwykły');
  await expect(detail).toContainText('max 10');
  await page.getByRole('button', { name: 'Masz mój miecz', exact: true }).click();
  await expect(detail).toContainText('tylko w drużynie');
  await page.getByRole('button', { name: 'Dalej – nieznalezione' }).click();
  await expect(detail).toContainText('Jeszcze nie znalezione');
  await expect(detail).not.toContainText('zasięg');

  await page.locator('#screen').getByText('Broń', { exact: true }).click();
  await expect(page.locator('.mp-find.mine')).toHaveCount(1);
  await page.getByRole('button', { name: 'Nóż do czosnku', exact: true }).click();
  await expect(detail).toContainText('Krwawienie');
  await page.locator('#screen').getByRole('button', { name: 'Wróć' }).click();
  await expect(screen(page, 'fale')).toBeVisible();
});

test('a finger lifted over a window that opened under it presses nothing, the next tap does', async ({ page, browserName, hasTouch }) => {
  test.skip(browserName !== 'chromium' || !hasTouch, 'The touches of this test need Chromium');
  await page.goto('/');
  const button = page.locator('#screen').getByRole('button', { name: 'Mam zaproszenie' });
  await expect(button).toBeEnabled();
  const box = (await button.boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  // As Interakcja of the touch controls: it goes away under the finger, and the window is there.
  await page.evaluate(({ x, y }) => {
    const control = document.createElement('div');
    control.id = 'control';
    control.style.cssText = `position:fixed;z-index:999;width:60px;height:60px;left:${x - 30}px;top:${y - 30}px`;
    control.addEventListener('pointerdown', () => control.remove());
    document.body.append(control);
  }, at);
  const touches = await page.context().newCDPSession(page);
  const tap = async (): Promise<void> => {
    await touches.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await page.waitForTimeout(100);
    await touches.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await tap();
  await expect(page.locator('#control')).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(button).toBeVisible();
  await expect(page.getByLabel('Kod')).toHaveCount(0);
  await tap();
  await expect(page.getByLabel('Kod')).toBeVisible();
});

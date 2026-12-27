import { execFileSync } from 'node:child_process';
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches; the line between them is cut here.
const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const press = (page: Page, name: string | RegExp) => page.locator('#screen').getByRole('button', { name }).first().click();

/** The line to the match server: `cut` breaks it, and the next `refused` tries fail as on a phone with no network yet. */
class Line {
  refused = 0;
  opened = 0;
  private open: WebSocketRoute | null = null;
  async watch(page: Page): Promise<void> {
    await page.routeWebSocket(/\/api\/match/, (socket) => {
      if (this.refused > 0) {
        this.refused--;
        void socket.close({ code: 4000 });
        return;
      }
      this.opened++;
      this.open = socket;
      socket.connectToServer();
    });
  }
  async cut(refused: number): Promise<void> {
    this.refused = refused;
    await this.open!.close({ code: 4000 });
  }
}

/** The screen of the phone goes off, or on. */
const phoneScreen = (page: Page, on: boolean): Promise<void> =>
  page.evaluate((shown) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => !shown });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (shown ? 'visible' : 'hidden') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);

test('a phone whose screen went off comes back to Multiplayer and its Poczekalnia by itself (§11.4)', async ({ page }) => {
  const line = new Line();
  await line.watch(page);
  await page.goto('/');
  await press(page, 'Mam zaproszenie');
  await page.getByLabel('Kod').fill(invite());
  await page.getByLabel('Nick').fill(`ekran${Math.random().toString(36).slice(2, 6)}`);
  await page.getByLabel('Hasło').fill('password1');
  await press(page, 'Załóż konto');
  await expect(screen(page, 'menu')).toBeVisible();
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await expect(screen(page, 'fale')).toBeVisible();
  await expect.poll(() => line.opened).toBe(1);

  // On the first screen: nothing is said when the line comes back at once, and the buttons work.
  await phoneScreen(page, false);
  await line.cut(0);
  await phoneScreen(page, true);
  await expect.poll(() => line.opened).toBe(2);
  await expect(page.locator('#screen')).not.toContainText('Rozłączono');

  // A window over it stays open, and what she presses with no line is done once there is one.
  await press(page, 'Zmień postać');
  await line.cut(2);
  await expect.poll(() => line.opened).toBe(3);
  await expect(screen(page, 'fale-creator')).toBeVisible();
  await press(page, 'Wróć');
  await line.cut(2);
  await press(page, 'Utwórz');
  await expect(screen(page, 'fale-lobby')).toBeVisible();
  const code = await page.locator('.fale-code').textContent();

  // The Poczekalnia waits for a phone with its screen off, also when the first tries after it find no network.
  await phoneScreen(page, false);
  await line.cut(3);
  await page.waitForTimeout(500);
  await phoneScreen(page, true);
  await expect.poll(() => line.opened).toBe(5);
  await expect(page.locator('.fale-code')).toHaveText(code!);
  await expect(page.locator('#screen')).not.toContainText('Łączę ponownie');
  await press(page, /^Klasa/);
  await press(page, 'Zamknij');

  // Out of it, she stays out.
  await press(page, 'Wyjdź');
  await line.cut(0);
  await expect.poll(() => line.opened).toBe(6);
  await page.waitForTimeout(1200);
  await expect(screen(page, 'fale')).toBeVisible();

  // One that no longer exists is said so, and a new one can be made at once.
  await press(page, 'Utwórz');
  await expect(screen(page, 'fale-lobby')).toBeVisible();
  await line.cut(0);
  await expect(page.locator('#screen')).toContainText('Tej Poczekalni już nie ma');
  await press(page, 'Utwórz');
  await expect(screen(page, 'fale-lobby')).toBeVisible();
});

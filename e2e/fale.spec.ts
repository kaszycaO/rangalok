import { execFileSync } from 'node:child_process';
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

const playing = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as { garlicGirl: { game: { scene: { isActive: (key: string) => boolean } } } }).garlicGirl.game.scene.isActive('fale'));

test('two friends meet by a code and play a Mecz of Fale', async ({ browser }) => {
  // A whole match, two players, the Ranking and the Konto: longer than one screen.
  test.setTimeout(120_000);
  const host = await newPlayer(browser, 'host');
  const friend = await newPlayer(browser, 'friend');
  await openFale(host);
  // Her Postać: hair of another colour, saved with the account (§2.1).
  await host.locator('#screen').getByRole('button', { name: 'Postać' }).click();
  await expect(screen(host, 'fale-creator')).toBeVisible();
  await host.locator('#screen').getByRole('button', { name: 'Włosy' }).click();
  await host.locator('.creator-palette').getByRole('button', { name: 'Zielony' }).click();
  await host.locator('#screen').getByRole('button', { name: 'Zapisz' }).click();
  await expect(host.locator('#screen [role="status"]')).toHaveText(/Zapisane/);
  expect(await host.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:characters')!).designs[0].colors.hair)).toBe('#4d9a3a');
  await host.locator('#screen').getByRole('button', { name: 'Wróć' }).click();
  await expect(screen(host, 'fale')).toBeVisible();
  await host.locator('#screen').getByRole('button', { name: 'Utwórz' }).click();
  await expect(screen(host, 'fale-lobby')).toBeVisible();
  const code = (await host.locator('.fale-code').textContent())!;
  expect(code).toMatch(/^[A-HJKMNP-Z2-9]{3}-[A-HJKMNP-Z2-9]{3}$/);

  await openFale(friend);
  await friend.getByRole('button', { name: 'Mam kod' }).click();
  await friend.getByLabel('Kod Poczekalni').fill(code.toLowerCase());
  await friend.locator('#screen').getByRole('button', { name: 'Dołącz', exact: true }).click();
  await expect(screen(friend, 'fale-lobby')).toBeVisible();
  await expect(host.locator('.fale-place:not(.empty)')).toHaveCount(2);
  await expect(host.locator('.fale-place .look-preview')).toHaveCount(2);
  await expect(host.locator('#screen').getByRole('button', { name: 'Start', exact: true })).toBeDisabled();

  await friend.locator('#screen').getByRole('button', { name: 'Gotowe' }).click();
  await host.locator('#screen').getByRole('button', { name: 'Start' }).click();
  await expect.poll(() => playing(host)).toBe(true);
  await expect.poll(() => playing(friend)).toBe(true);
  await expect(host.locator('#screen')).toBeHidden();

  // In Przerwa 0 the host walks to Sovereign and sees her own three (§7.2).
  const ownX = (): Promise<number> =>
    host.evaluate(() => (window as unknown as { garlicGirl: { game: { scene: { getScene: (key: string) => { predictor: { character: { mover: { body: { x: number } } } } } } } } }).garlicGirl.game.scene.getScene('fale').predictor.character.mover.body.x);
  await host.waitForTimeout(3500);
  // Short steps, so she stops at the Stanowisko.
  for (let tries = 0; tries < 60 && (await ownX()) < 270; tries++) {
    await host.keyboard.down('ArrowRight');
    await host.waitForTimeout(60);
    await host.keyboard.up('ArrowRight');
  }
  await host.waitForTimeout(300);
  expect(Math.abs((await ownX()) - 280)).toBeLessThan(28);
  await host.keyboard.press('KeyE');
  await expect(screen(host, 'fale-shop')).toBeVisible();
  await expect(host.locator('#screen h1')).toHaveText('Sovereign');
  await expect(host.locator('#screen').getByRole('button', { name: /Czerwień I · 40 Pędzli/ })).toBeDisabled();
  await expect(host.locator('#screen').getByRole('button', { name: /Przelosuj/ })).toBeVisible();
  await host.locator('#screen').getByRole('button', { name: 'Zamknij' }).click();
  await expect(host.locator('#screen')).toBeHidden();

  // Pauza of the Przerwa stops it for the friend too (§10).
  await host.keyboard.press('Escape');
  await host.locator('#screen').getByRole('button', { name: /Pauza/ }).click();
  await expect(screen(friend, 'fale-pause')).toBeVisible();
  await expect(friend.locator('#screen h1')).toHaveText(/^Pauza – host/);
  await expect(friend.locator('#screen').getByRole('button', { name: 'Wznów' })).toBeDisabled();
  await host.locator('#screen').getByRole('button', { name: 'Wznów' }).click();
  await expect(friend.locator('#screen')).toBeHidden();

  // A reload loses the line: within the minute she is back in the same match (§11.4).
  await friend.reload();
  await expect(screen(friend, 'menu')).toBeVisible();
  const tab = friend.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await friend.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await expect.poll(() => playing(friend)).toBe(true);
  await expect(friend.locator('#screen')).toBeHidden();

  // Out of the match: the friend is told nothing breaks, the host plays on.
  await friend.keyboard.press('Escape');
  await friend.locator('#screen').getByRole('button', { name: 'Opuść mecz' }).click();
  await expect(screen(friend, 'menu')).toBeVisible();
  expect(await playing(host)).toBe(true);

  // The Ranking, by number of players and table (§14.1); her numbers in the Konto (§14.2).
  await openFale(friend);
  await friend.locator('#screen').getByRole('button', { name: 'Ranking' }).click();
  await expect(screen(friend, 'fale-ranking')).toBeVisible();
  await friend.getByRole('radio', { name: '2', exact: true }).click();
  await friend.locator('.fale-ranking-list').getByRole('button', { name: 'Punkty' }).click();
  await expect(friend.locator('.fale-ranking-list')).toContainText(/Jeszcze nikt|to ty|\d/);
  await friend.locator('#screen').getByRole('button', { name: 'Wróć' }).click();
  await expect(screen(friend, 'fale')).toBeVisible();
  await friend.locator('#screen').getByRole('button', { name: 'Wróć' }).click();
  await expect(screen(friend, 'menu')).toBeVisible();
  await friend.locator('#screen').getByRole('button', { name: 'Konto', exact: true }).click();
  await friend.getByRole('tab', { name: 'Multiplayer' }).click();
  await expect(friend.locator('.fale-stats')).toContainText('Rozegrane mecze');
});

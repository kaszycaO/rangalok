import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches.
const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);

/** As if her account had played: the match server writes the Kromki. */
async function giveBread(nick: string, bread: number): Promise<void> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(API_ENV.DB_PATH, { timeout: 5000 });
  try {
    db.prepare(`INSERT INTO skins (account_id, bread, emotes) SELECT id, ?, '["fire"]' FROM accounts WHERE nick = ?`).run(bread, nick);
  } finally {
    db.close();
  }
}

test('she buys a Skin for Kromki chleba, draws something new, sets her wheel and wears the Skin (§20)', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Mam zaproszenie' }).click();
  await page.getByLabel('Kod').fill(invite());
  const nick = `skin${Math.random().toString(36).slice(2, 6)}`;
  await page.getByLabel('Nick').fill(nick);
  await page.getByLabel('Hasło').fill('password1');
  await page.locator('#screen').getByRole('button', { name: 'Załóż konto' }).click();
  await expect(screen(page, 'menu')).toBeVisible();
  await giveBread(nick, 370);
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();

  await page.locator('#screen').getByRole('button', { name: 'Sklep, masz 370 Kromek chleba' }).click();
  await expect(screen(page, 'fale-shop-skins')).toBeVisible();
  // Too dear, or only drawn.
  await expect(page.getByRole('button', { name: /^Kup: Lord Wiader/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /^Kup: Gerard/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Kup: Eman Hunter/ }).click();
  await page.getByRole('button', { name: /^Potwierdź: Eman Hunter/ }).click();
  await expect(page.locator('.mp-draw')).toContainText('Masz nowy skin: Eman Hunter!');
  await expect(page.locator('.mp-shop-balance')).toHaveText('70');

  await page.getByRole('button', { name: 'Losuj za 60 Kromek chleba' }).click();
  await expect(page.locator('.fs-reel')).toBeVisible();
  await page.getByRole('button', { name: 'Pomiń' }).click();
  await expect(page.locator('.mp-draw .creator-note')).toContainText(/Nowy skin|Nowa emotka/, { timeout: 15_000 });
  await expect(page.locator('.mp-shop-balance')).toHaveText('10');
  await expect(page.getByRole('button', { name: /^Losuj za/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Wróć do listy' }).click();
  await page.getByRole('tab', { name: 'Skiny' }).click();
  const skins = await page.locator('.mp-skin.mine').count();
  await page.getByRole('tab', { name: 'Emotki' }).click();
  // With the Emotka she had: two new things in all.
  expect(skins + (await page.locator('.mp-emote.mine').count())).toBe(3);

  await page.getByRole('button', { name: 'Ustaw koło' }).click();
  await expect(page.getByRole('radio', { name: 'Miejsce 6: Cześć!' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Ogień!', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Miejsce 6: Ogień!' })).toBeVisible();
  // One already in the wheel changes places.
  await page.getByRole('radio', { name: 'Miejsce 9: Ups' }).click();
  await page.getByRole('button', { name: /^Taniec/ }).click();
  await expect(page.getByRole('radio', { name: 'Miejsce 7: Ups' })).toBeVisible();
  await page.getByRole('button', { name: 'Zapisz' }).click();
  await expect(page.locator('.creator-note')).toContainText('Emotki są w kole');
  await page.locator('#screen').getByRole('button', { name: 'Wróć' }).click();
  await page.locator('#screen').getByRole('button', { name: /^Sklep, masz 10/ }).click();

  await page.getByRole('button', { name: 'Załóż: Eman Hunter' }).click();
  await expect(screen(page, 'fale-creator')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Skiny' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Eman Hunter', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Zapisz' }).click();
  await expect(page.locator('.creator-note')).toContainText('Zapisane');
  await page.locator('#screen').getByRole('button', { name: 'Wróć' }).click();
  await expect(screen(page, 'fale')).toBeVisible();
  // The match server lets her wear it.
  await page.locator('#screen').getByRole('button', { name: 'Utwórz' }).click();
  await expect(screen(page, 'fale-lobby')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('#screen .fale-message')).toHaveCount(0);

  // In the Mecz her Emotka is on the key 6.
  await page.locator('#screen .fale-start').click();
  await expect(page.locator('#screen')).toBeHidden({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  await page.keyboard.press('6');
  await expect(page.locator('.fh-emote .fale-icon')).toHaveAttribute('src', /emote-fire/);
});

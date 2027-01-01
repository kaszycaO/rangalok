import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches.
const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);

async function newPlayer(browser: Browser, name: string): Promise<{ page: Page; nick: string }> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Mam zaproszenie' }).click();
  await page.getByLabel('Kod').fill(invite());
  const nick = `${name}${Math.random().toString(36).slice(2, 6)}`;
  await page.getByLabel('Nick').fill(nick);
  await page.getByLabel('Hasło').fill('password1');
  await page.locator('#screen').getByRole('button', { name: 'Załóż konto' }).click();
  await expect(screen(page, 'menu')).toBeVisible();
  return { page, nick };
}

async function openMultiplayer(page: Page): Promise<void> {
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await expect(screen(page, 'fale')).toBeVisible();
}

/** As if her account had earned it: the match server writes it. */
function earnFencer(nick: string): void {
  const db = new DatabaseSync(API_ENV.DB_PATH);
  db.prepare('INSERT INTO fale_stats (account_id, classes) SELECT id, \'["fencer"]\' FROM accounts WHERE nick = ?').run(nick);
  db.close();
}

type Game = {
  garlicGirl: { game: { scene: { isActive: (key: string) => boolean; getScene: (key: string) => { snapshots: { latest: { phase: string; players: { sword: boolean; guarding: boolean }[] } | null } } } } };
};
const view = (page: Page) =>
  page.evaluate(() => {
    const { scene } = (window as unknown as Game).garlicGirl.game;
    return scene.isActive('wyprawa') ? scene.getScene('wyprawa').snapshots.latest : null;
  });

test('the Szermierz: chosen for a Wyprawa, a Miecz in her hand, and a Blok the other player sees', async ({ browser }) => {
  const { page, nick } = await newPlayer(browser, 'miecz');
  const friend = (await newPlayer(browser, 'widz')).page;
  const classes = page.locator('#screen').getByRole('button', { name: /^Klasa: .*, zmień$/ });
  const card = page.locator('#screen').getByRole('radio', { name: 'Szermierz' });

  await openMultiplayer(page);
  await page.getByRole('radio', { name: 'Wyprawa' }).click();
  await page.locator('#screen').getByRole('button', { name: 'Utwórz' }).click();
  await classes.click();
  // On a phone a row of the list opens the whole Klasa, also one she has not got.
  const whole = page.locator('#screen .fale-class-detail');
  const choose = page.locator('#screen').getByRole('button', { name: 'Wybierz: Szermierz' });
  await card.click();
  await expect(whole).toContainText('Pokonaj Kołkami 30 wampirów w jednej Wyprawie.');
  await expect(choose).toHaveCount(0);
  await page.locator('#screen').getByRole('button', { name: 'Zamknij' }).click();
  earnFencer(nick);
  await classes.click();
  await card.click();
  await choose.click();
  await expect(classes).toHaveAccessibleName('Klasa: Szermierz, zmień');

  // In Fale she would play the Podstawowa: it cannot be taken there.
  const place = page.locator('#screen').getByRole('button', { name: /^Gdzie gracie/ });
  await place.click();
  await page.locator('#screen').getByRole('radio', { name: 'Bazar' }).click();
  await expect(classes).toHaveAccessibleName('Klasa: Podstawowa, zmień');
  await classes.click();
  await card.click();
  await expect(whole).toContainText('Tylko w Wyprawie.');
  await expect(choose).toHaveCount(0);
  await page.locator('#screen').getByRole('button', { name: 'Zamknij' }).click();
  await place.click();
  await page.locator('#screen').getByRole('radio', { name: 'Wyprawa' }).click();
  await expect(classes).toHaveAccessibleName('Klasa: Szermierz, zmień');

  const code = (await page.locator('.fale-code').textContent())!;
  await openMultiplayer(friend);
  await friend.getByRole('button', { name: 'Mam kod' }).click();
  await friend.getByLabel('Kod Poczekalni').fill(code);
  await friend.locator('#screen').getByRole('button', { name: 'Dołącz', exact: true }).click();
  await friend.locator('#screen').getByRole('button', { name: 'Gotowe' }).click();
  await page.locator('#screen').getByRole('button', { name: 'Start' }).click();
  await expect.poll(async () => (await view(friend))?.phase, { timeout: 20_000 }).toBe('play');
  await expect.poll(async () => (await view(friend))?.players.map(({ sword }) => sword)).toEqual([true, false]);

  const block = page.locator('#actions [data-action="block"]');
  await expect(block).toBeVisible();
  await expect(friend.locator('#actions [data-action="block"]')).toBeHidden();
  // Over no other button, whichever of them she has.
  const wheel = async () => (await page.locator('#run-hud .fh-wheel').boundingBox())!;
  for (const [left, size] of [[false, 1], [true, 1], [false, 1.2], [false, 1.5]] as const) {
    await page.evaluate((scale) => {
      document.documentElement.style.setProperty('--button-scale', String(scale));
      document.documentElement.classList.toggle('big-buttons', scale >= 1.2);
    }, size);
    const ping = await wheel();
    const boxes = await page.locator('#actions .button').evaluateAll((buttons, leftHanded) => {
      document.documentElement.classList.toggle('left-handed', leftHanded);
      const hidden = buttons.map((button) => (button as HTMLElement).hidden);
      for (const button of buttons) (button as HTMLElement).hidden = false;
      const found = buttons.map((button) => button.getBoundingClientRect().toJSON() as { left: number; right: number; top: number; bottom: number });
      buttons.forEach((button, at) => ((button as HTMLElement).hidden = hidden[at]!));
      document.documentElement.classList.remove('left-handed');
      return found;
    }, left);
    const width = await page.evaluate(() => innerWidth);
    // On the side of that hand.
    if (size === 1) expect(boxes.every((box) => (left ? box.right < width / 2 : box.left > width / 2))).toBe(true);
    boxes.push({ left: ping.x, right: ping.x + ping.width, top: ping.y, bottom: ping.y + ping.height });
    // And apart enough for a thumb.
    const gap = 8;
    boxes.forEach((one, at) => {
      for (const other of boxes.slice(at + 1)) expect(one.right + gap <= other.left || other.right + gap <= one.left || one.bottom + gap <= other.top || other.bottom + gap <= one.top, `${size} ${left}: ${JSON.stringify([one, other])}`).toBe(true);
    });
  }
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--button-scale', '1');
    document.documentElement.classList.remove('big-buttons');
  });

  const seen = friend.waitForFunction(() => (window as unknown as Game).garlicGirl.game.scene.getScene('wyprawa').snapshots.latest?.players[0]?.guarding, undefined, { polling: 30 });
  await block.tap();
  await seen;
  // Then it waits, and the button counts the seconds.
  await expect(block.locator('.wait')).toHaveText(/^[1-4]$/);
  await expect(block.locator('.wait')).toHaveText('', { timeout: 8000 });
});

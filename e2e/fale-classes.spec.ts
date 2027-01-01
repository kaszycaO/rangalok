import { execFileSync } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { API_ENV } from '../playwright.config';

// With the real servers of accounts and matches.
test.describe.configure({ mode: 'serial' });

const invite = (): string => execFileSync('node', ['server/invite.ts'], { env: { ...process.env, ...API_ENV } }).toString().trim();
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);

/** A new account in a new browser, in the main menu. */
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

async function openFale(page: Page): Promise<void> {
  const tab = page.locator('#screen .dock-tab');
  if ((await tab.getAttribute('aria-expanded')) === 'false') await tab.click();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await expect(screen(page, 'fale')).toBeVisible();
}

/** The backgrounds on screen whose file is missing: a wrong address shows only in the built game. */
const missingPictures = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const urls = new Set<string>();
    for (const node of document.querySelectorAll('#screen *')) {
      for (const part of [null, '::before', '::after']) for (const [, url] of getComputedStyle(node, part).backgroundImage.matchAll(/url\("([^"]+)"\)/g)) urls.add(url!);
    }
    const files = [...urls].filter((url) => !url.startsWith('data:'));
    if (files.length === 0) return ['no pictures at all'];
    const found = await Promise.all(files.map(async (url) => ((await fetch(url)).headers.get('content-type') ?? '').startsWith('image/')));
    return files.filter((_, at) => !found[at]);
  });

/** As if her account had earned these Klasy in a Mecz: the match server writes them. */
async function earned(nick: string, classes: string[]): Promise<void> {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(API_ENV.DB_PATH);
  try {
    db.prepare('INSERT INTO fale_stats (account_id, matches, classes) SELECT id, 1, ? FROM accounts WHERE nick = ? ON CONFLICT (account_id) DO UPDATE SET classes = excluded.classes').run(JSON.stringify(classes), nick);
  } finally {
    db.close();
  }
}

test('she picks a Klasa in the Poczekalnia and plays it (§17.5)', async ({ browser }) => {
  const { page, nick } = await newPlayer(browser, 'klasa');
  await openFale(page);
  expect(await missingPictures(page)).toEqual([]);
  await page.locator('#screen').getByRole('button', { name: 'Utwórz' }).click();
  await expect(screen(page, 'fale-lobby')).toBeVisible();
  const place = (now: string) => page.locator('#screen').getByRole('button', { name: new RegExp(`^Gdzie gracie.*${now}`) });
  await place('').click();
  await expect(screen(page, 'fale-place')).toBeVisible();
  expect(await missingPictures(page)).toEqual([]);
  await page.locator('#screen').getByRole('radio', { name: 'Wyprawa' }).click();
  await expect(page.locator('.mp-run')).toBeAttached();
  expect(await missingPictures(page)).toEqual([]);
  await place('Wyprawa').click();
  await page.locator('#screen').getByRole('radio', { name: 'Bazar' }).click();
  await expect(place('Bazar')).toBeVisible();
  // A new account has the Podstawowa only; the others tell how to earn them.
  await page.locator('#screen').getByRole('button', { name: 'Klasa: Podstawowa, zmień' }).click();
  await expect(screen(page, 'fale-class')).toBeVisible();
  const card = (name: string) => page.locator('#screen').getByRole('radio', { name });
  await expect(card('Podstawowa')).toBeChecked();
  for (const name of ['Medyk', 'Tank', 'Hazardzista', 'Fanatyk czosnku', 'Łasuch']) await expect(card(name)).toHaveClass(/locked/);
  // On a phone one Klasa at a time is shown whole.
  await card('Tank').click();
  await expect(page.locator('.fale-class-detail')).toContainText('Przyjmij 10 trafień');
  await expect(page.locator('.fale-class-detail').getByRole('button')).toHaveCount(0);
  await page.locator('#screen').getByRole('button', { name: 'Zamknij' }).click();
  await expect(screen(page, 'fale-lobby')).toBeVisible();

  await earned(nick, ['tank', 'medic', 'garlicFan']);
  await page.locator('#screen').getByRole('button', { name: 'Klasa: Podstawowa, zmień' }).click();
  await expect(card('Tank')).not.toHaveClass(/locked/);
  await expect(card('Hazardzista')).toHaveClass(/locked/);
  await card('Tank').click();
  await page.getByRole('button', { name: 'Wybierz: Tank' }).click();
  await expect(page.locator('#screen').getByRole('button', { name: 'Klasa: Tank, zmień' })).toBeVisible();

  // A phone that loads the page anew comes back to its Poczekalnia (§11.4).
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();
  await page.locator('#dock').getByRole('button', { name: 'Multiplayer', exact: true }).click();
  await expect(screen(page, 'fale-lobby')).toBeVisible();
  // The last choice is remembered in the next one too.
  await page.locator('#screen').getByRole('button', { name: 'Wyjdź' }).click();
  await expect(screen(page, 'fale')).toBeVisible();
  await page.locator('#screen').getByRole('button', { name: 'Utwórz' }).click();
  await expect(page.locator('#screen').getByRole('button', { name: 'Klasa: Tank, zmień' })).toBeVisible();

  await page.locator('#screen').getByRole('button', { name: /^Start/ }).click();
  await expect(page.locator('#fale-hud')).toBeVisible();
  await expect(page.locator('.fh-me').getByRole('img', { name: 'Tank' })).toBeVisible();
  await expect(page.locator('.fh-me').getByRole('img', { name: 'Serca: 5 z 5' })).toBeVisible();
});

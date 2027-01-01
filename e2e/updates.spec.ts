import { expect as baseExpect, startNewGame, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;

const level = {
  formatVersion: 1,
  id: 'one',
  name: 'one',
  main: {
    id: 'main',
    name: 'Main',
    terrain: Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#'.repeat(60) : '.'.repeat(60))),
    objects: [
      { id: 'start', type: 'start', x: 40, y: FLOOR },
      { id: 'finish', type: 'finish', x: 920, y: FLOOR },
    ],
  },
  hiddenRooms: [],
};

const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name }).tap();
const onGround = (page: Page) =>
  expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState?.onGround).catch(() => null), { intervals: [50] });

/** The next look at version.json finds a newer build; later ones find the one running, as after a real reload. */
async function publish(page: Page): Promise<void> {
  await page.route('**/version.json', (route) => route.fulfill({ json: { build: 'newer' } }), { times: 1 });
  await page.evaluate(() => {
    (window as any).beforeUpdate = true;
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

const reloaded = (page: Page) => expect.poll(() => page.evaluate(() => (window as any).beforeUpdate ?? false).catch(() => true)).toBe(false);

test.beforeEach(async ({ page }) => {
  await page.route('**/levels/chapters.json', (route) => route.fulfill({ json: { chapters: [{ id: 'r1', name: 'R1', levels: ['one'] }] } }));
  await page.route('**/levels/one.json', (route) => route.fulfill({ json: level }));
  await page.goto('/');
  await expect(screen(page, 'menu')).toBeVisible();
});

test('the menu loads a newer version at once', async ({ page }) => {
  await publish(page);
  await reloaded(page);
  await expect(screen(page, 'menu')).toBeVisible();
});

test('play goes on; the newer version loads in the menu', async ({ page }) => {
  await startNewGame(page);
  await onGround(page).toBe(true);
  await publish(page);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as any).beforeUpdate)).toBe(true);
  await page.locator('#pause').tap();
  await choose(page, 'Menu');
  await reloaded(page);
  await expect(screen(page, 'menu')).toBeVisible();
});

test('a level chosen just before the reload starts after it', async ({ page }) => {
  await startNewGame(page);
  await onGround(page).toBe(true);
  await page.locator('#pause').tap();
  await choose(page, 'Menu');
  await expect(screen(page, 'menu')).toBeVisible();
  // What starting a level leaves behind when it reloads into a newer version.
  await page.evaluate(() => sessionStorage.setItem('garlic-girl:resume', 'menu'));
  await page.reload();
  await onGround(page).toBe(true);
  await expect(page.locator('#screen')).toBeHidden();
});

test('the settings show which version runs, at the end of the tab Gra', async ({ page }) => {
  await choose(page, 'Ustawienia');
  const build = page.locator('#screen .build');
  await expect(build).toBeHidden();
  await page.locator('#screen').getByRole('tab', { name: 'Gra' }).tap();
  await build.scrollIntoViewIfNeeded();
  await expect(build).toBeInViewport();
  await expect(build).toHaveText(/^Wersja [0-9a-f]+\+? · \d\d\.\d\d \d\d:\d\d$/);
  await page.screenshot({ path: 'test-results/settings-version.png' });
});

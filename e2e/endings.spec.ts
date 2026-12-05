import { ACHIEVEMENT_IDS } from '../src/core/achievements';
import { expect as baseExpect, fromMenu, startNewGame, test, type Page } from './fixtures';

/** The real story and levels. */
const expect = baseExpect.configure({ timeout: 10_000 });
const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name }).tap();
const dialogue = (page: Page) => page.locator('#dialogue');
const saved = (page: Page): Promise<any> => page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save') ?? 'null'));
const area = (page: Page) => expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState?.area).catch(() => null));
const shot = (page: Page, name: string) => (process.env['SHOTS'] ? page.screenshot({ path: `${process.env['SHOTS']}/${name}.png` }) : undefined);

async function enter(page: Page, id: string, x: number, y: number): Promise<void> {
  await page.evaluate(([to, px, py]) => {
    const { gameScene } = (window as any).garlicGirl;
    const { main, hiddenRooms } = gameScene.level;
    gameScene.enter([main, ...hiddenRooms].find((one: any) => one.id === to), { x: px, y: py });
  }, [id, x, y] as const);
}

async function talkTo(page: Page, done: () => Promise<boolean>): Promise<void> {
  await expect(async () => {
    if (await done()) return;
    if (await dialogue(page).isVisible()) await page.touchscreen.tap(page.viewportSize()!.width / 2, 100);
    throw new Error('Not yet');
  }).toPass({ timeout: 40_000, intervals: [400] });
}

async function answer(page: Page, text: string): Promise<void> {
  const button = dialogue(page).getByRole('button', { name: text, exact: true });
  await talkTo(page, () => button.isVisible());
  await page.waitForTimeout(500);
  await button.tap();
}

async function toOffice(page: Page): Promise<void> {
  await page.goto('/');
  await startNewGame(page);
  await area(page).toBe('main');
  await enter(page, 'office', 184, 176);
  await expect(dialogue(page)).toBeVisible();
}

test('agreeing once too often ends the game on the way home', async ({ page }) => {
  test.setTimeout(120_000);
  await toOffice(page);
  await answer(page, 'Dobrze. Zrobię.');
  await talkTo(page, () => dialogue(page).isHidden());
  await page.evaluate(() => (window as any).garlicGirl.gameScene.heroine.respawn(72, 176));
  await page.locator('[data-action="interact"]').tap();
  await area(page).toBe('corridor');
  // Nobody bites her here.
  await page.waitForTimeout(1500);
  await expect(dialogue(page)).toBeHidden();
  await enter(page, 'main', 1760, 208);
  await page.evaluate(() => (window as any).garlicGirl.gameScene.controls.setDirection('test', -1));
  await expect(dialogue(page)).toBeVisible();
  await talkTo(page, async () => ((await dialogue(page).textContent()) ?? '').includes('musiałam'));
  await shot(page, 'collapse');
  await talkTo(page, () => screen(page, 'game-end').isVisible());
  await expect(page.locator('#award')).toContainText('Co Cię nie zabije…');
  await shot(page, 'game-end');
  expect(await saved(page)).toMatchObject({ levelId: 'pilot', scenes: [], choices: {} });
  await page.waitForTimeout(700);
  await choose(page, 'Menu');
  // The chronicle remembers the scenes of the lost game.
  await fromMenu(page, 'Kronika');
  await expect(screen(page, 'chronicle')).toBeVisible();
  await shot(page, 'chronicle');
  await choose(page, 'Menu');
  await page.locator('#screen').getByRole('button', { name: 'Konto', exact: true }).tap();
  await expect(screen(page, 'account')).toContainText(`Osiągnięcia · 1 z ${ACHIEVEMENT_IDS.length}`);
  await expect(page.locator('.award-card.earned')).toHaveText(/Co Cię nie zabije/);
  await page.waitForTimeout(3500);
  await shot(page, 'achievements');
  const { height } = page.viewportSize()!;
  expect(await page.locator('#screen').evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1);
  expect((await page.locator('#screen .ui-dialog').boundingBox())!.y).toBeGreaterThanOrEqual(0);
  expect(await page.locator('#screen .ui-dialog').evaluate((node) => node.getBoundingClientRect().bottom)).toBeLessThanOrEqual(height);
});

test('refusing leads to Rangalok as before', async ({ page }) => {
  test.setTimeout(90_000);
  await toOffice(page);
  await answer(page, 'Nie.');
  await talkTo(page, () => page.evaluate(() => (window as any).garlicGirl.gameScene.level.id === 'bazar'));
  await expect(page.locator('#award')).toContainText('Nie znaczy nie');
});

test('the buttons of a finished level are below its text, on the screen', async ({ page }) => {
  await page.goto('/?level=poligon');
  await area(page).toBe('main');
  await page.evaluate(() => (window as any).garlicGirl.gameScene.finish());
  await expect(screen(page, 'finish')).toBeVisible();
  await page.waitForTimeout(700);
  await shot(page, 'finish');
  const text = (await page.locator('#screen .intro').boundingBox())!;
  for (const button of await page.locator('#screen button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(text.y + text.height);
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  }
});

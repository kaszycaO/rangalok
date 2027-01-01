import { expect, test, type Page } from './fixtures';

const middle = async (page: Page, selector: string): Promise<{ x: number; y: number }> => {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
async function drag(page: Page, selector: string, to: { x: number; y: number }): Promise<void> {
  const from = await middle(page, selector);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();
}
async function openArrange(page: Page): Promise<void> {
  await page.locator('#pause').click();
  await page.locator('#screen').getByRole('button', { name: 'Ustawienia' }).click();
  await page.getByRole('tab', { name: 'Sterowanie' }).click();
  await page.getByRole('button', { name: 'Ułóż przyciski na ekranie' }).click();
  await expect(page.locator('.arrange')).toBeVisible();
}
const save = (page: Page) => page.locator('.arrange').getByRole('button', { name: 'Zapisz' });

test('buttons of the touch screen go where she drags them, and stay there', async ({ page }) => {
  await page.goto('/?level=poligon');
  const jump = '[data-action="jump"]';
  await expect(page.locator(jump)).toBeVisible();
  const first = await middle(page, jump);
  await openArrange(page);
  // Also those she has not got yet.
  for (const action of ['block', 'vanish', 'swap', 'dash', 'interact']) await expect(page.locator(`[data-action="${action}"]`)).toBeVisible();
  await expect(page.locator('.clash')).toHaveCount(0);

  // One on another is marked; given up, nothing has changed.
  await drag(page, jump, await middle(page, '[data-action="breath"]'));
  expect(await page.locator('.clash').count()).toBeGreaterThan(1);
  await expect(page.locator('.arrange [role="status"]')).toContainText('nachodzą');
  await page.locator('.arrange').getByRole('button', { name: 'Anuluj' }).click();
  await expect(page.locator('.arrange')).toHaveCount(0);
  await expect(page.locator('[data-action="block"]')).toBeHidden();

  const size = page.viewportSize()!;
  const to = { x: size.width * 0.5, y: size.height * 0.7 };
  await page.getByRole('button', { name: 'Ułóż przyciski na ekranie' }).click();
  await drag(page, jump, to);
  // Not over „Zapisz”: it goes back.
  const dash = await middle(page, '[data-action="dash"]');
  await drag(page, '[data-action="dash"]', await middle(page, '.arrange-row'));
  expect(await middle(page, '[data-action="dash"]')).toEqual(dash);
  // Over the edge it stops at it.
  await drag(page, '#dpad', { x: 1, y: size.height - 1 });
  await save(page).click();
  const near = async (): Promise<void> => {
    const now = await middle(page, jump);
    expect(Math.hypot(now.x - to.x, now.y - to.y)).toBeLessThan(3);
    const arrows = (await page.locator('#dpad').boundingBox())!;
    expect(arrows.x).toBeGreaterThanOrEqual(0);
    expect(arrows.y + arrows.height).toBeLessThanOrEqual(size.height);
  };
  await page.reload();
  await expect(page.locator(jump)).toBeVisible();
  await near();
  // And it works there.
  const y = () => page.evaluate(() => (window as unknown as { garlicGirl: { gameScene: { heroineState: { y: number; onGround: boolean } } } }).garlicGirl.gameScene.heroineState);
  await expect.poll(async () => (await y().catch(() => null))?.onGround).toBe(true);
  const ground = (await y()).y;
  await page.locator(jump).tap();
  await expect.poll(async () => (await y()).y, { intervals: [30] }).toBeLessThan(ground - 2);

  await openArrange(page);
  await page.locator('.arrange').getByRole('button', { name: 'Domyślne' }).click();
  await save(page).click();
  await page.reload();
  await expect(page.locator(jump)).toBeVisible();
  const back = await middle(page, jump);
  expect(Math.hypot(back.x - first.x, back.y - first.y)).toBeLessThan(1);
});

test('on a phone every part of the Ustawienia has its tab in sight, under no other button', async ({ page }) => {
  await page.goto('/?level=poligon');
  await page.locator('#pause').click();
  await page.locator('#screen').getByRole('button', { name: 'Ustawienia' }).click();
  for (const [width, height] of [[863, 360], [667, 375], [740, 360], [568, 320]] as const) {
    await page.setViewportSize({ width, height });
    const box = async (role: 'tab' | 'button', name: string) => (await page.locator('#screen').getByRole(role, { name, exact: true }).boundingBox())!;
    const buttons = [await box('button', 'Przywróć domyślne'), await box('button', 'Gotowe'), await box('button', 'Zamknij'), (await page.locator('#screen-title').boundingBox())!];
    const account = page.getByRole('tab', { name: 'Konto' });
    await account.scrollIntoViewIfNeeded();
    const tab = (await account.boundingBox())!;
    if (height >= 360) expect((await box('tab', 'Dźwięk')).y, `${width}`).toBeGreaterThan(buttons[0]!.y + buttons[0]!.height);
    expect(tab.y + tab.height).toBeLessThanOrEqual(height);
    const all = [tab, ...buttons];
    all.forEach((one, at) => {
      for (const other of all.slice(at + 1)) expect(one.x + one.width <= other.x || other.x + other.width <= one.x || one.y + one.height <= other.y || other.y + other.height <= one.y, `${width}: ${JSON.stringify([one, other])}`).toBe(true);
    });
    await account.click({ trial: true });
  }
});

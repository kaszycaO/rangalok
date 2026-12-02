import { expect, test, type Page } from '@playwright/test';

/** Counts what the game really starts playing. */
async function spy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const started: { loop: boolean }[] = [];
    Object.assign(window, { started });
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      started.push({ loop: this.loop });
      return original.apply(this, args as []);
    };
  });
}
const count = (page: Page, loop: boolean) =>
  page.evaluate((wanted) => (window as any).started.filter((item: any) => item.loop === wanted).length, loop);

test('music loops and buttons sound after the first touch', async ({ page }) => {
  await spy(page);
  await page.goto('/');
  await expect.poll(() => count(page, true)).toBe(1);
  const settings = page.getByRole('button', { name: 'Ustawienia' });
  await settings.tap();
  // The first touch only wakes the sound up.
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Wróć' }).tap();
  await expect.poll(() => count(page, false)).toBeGreaterThan(0);
  expect(await count(page, true)).toBe(1);
});

test('missing sounds do not stop the game', async ({ page }) => {
  await page.route('**/sounds/*.wav', (route) => route.fulfill({ status: 404 }));
  await page.goto('/?level=akademia');
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);
});

test('the heroine does not tremble against the camera while running', async ({ page }) => {
  await page.goto('/?level=poligon');
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);
  const positions = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const { game, gameScene } = (window as any).garlicGirl;
        gameScene.session.invulnerableLeft = 1e9;
        gameScene.heroine.respawn(800, 272);
        gameScene.followX.snap(800);
        gameScene.controls.setDirection('test', 1);
        const found: number[] = [];
        game.events.on('postrender', () => {
          const { x } = gameScene.heroineState;
          // A straight run without walls, after the view has settled.
          if (x > 1050 && x < 1130) found.push(Math.round(x) - Math.round(gameScene.cameras.main.scrollX));
          if (x >= 1130 || found.length > 60) resolve(found);
        });
      }),
  );
  expect(positions.length).toBeGreaterThan(3);
  expect(Math.max(...positions) - Math.min(...positions)).toBeLessThanOrEqual(1);
});

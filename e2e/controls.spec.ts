import { expect as baseExpect, test, type Page } from '@playwright/test';

// Software rendering in CI is slow to start and to draw.
const expect = baseExpect.configure({ timeout: 10_000 });

interface HeroineState { x: number; y: number; velocityX: number; velocityY: number; onGround: boolean }
type TestWindow = Window & { garlicGirl: { game: { scene: { isActive(k: string): boolean; isPaused(k: string): boolean } }; gameScene: { heroineState: HeroineState } } };

const heroine = (page: Page) =>
  page.evaluate(() => (window as unknown as TestWindow).garlicGirl.gameScene.heroineState);

const touch = (page: Page, selector: string, type: string, id = 1, side: 'left' | 'center' | 'right' = 'center') =>
  page.locator(selector).evaluate(
    (node, args) => {
      // Synthetic pointers cannot be captured by the browser.
      (node as HTMLElement).setPointerCapture = () => undefined;
      const box = node.getBoundingClientRect();
      const part = { left: 0.25, center: 0.5, right: 0.75 }[args.side];
      node.dispatchEvent(new PointerEvent(args.type, {
        pointerId: args.id, pointerType: 'touch', bubbles: true, cancelable: true,
        clientX: box.left + box.width * part, clientY: box.top + box.height / 2,
      }));
    },
    { type, id, side },
  );

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?level=poligon');
  await expect.poll(async () => (await heroine(page).catch(() => null))?.onGround).toBe(true);
  expect(errors).toEqual([]);
});

test('canvas fills the screen and controls stay inside it', async ({ page }) => {
  const size = page.viewportSize()!;
  const canvas = (await page.locator('canvas').boundingBox())!;
  expect(canvas.width).toBeGreaterThanOrEqual(size.width - 1);
  expect(canvas.height).toBeGreaterThanOrEqual(size.height - 1);
  for (const name of ['#dpad', '[data-action="jump"]', '[data-action="breath"]']) {
    const box = (await page.locator(name).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(56);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  }
});

test('runs and jumps at the same time, and turns when the thumb slides', async ({ page }) => {
  const start = await heroine(page);
  await touch(page, '#dpad', 'pointerdown', 1, 'right');
  await expect.poll(async () => (await heroine(page)).x).toBeGreaterThan(start.x + 10);
  await touch(page, '[data-action="jump"]', 'pointerdown', 2);
  await expect.poll(async () => (await heroine(page)).y).toBeLessThan(start.y - 10);
  expect((await heroine(page)).velocityX).toBeGreaterThan(0);
  await touch(page, '[data-action="jump"]', 'pointerup', 2);
  await touch(page, '#dpad', 'pointermove', 1, 'left');
  await expect.poll(async () => (await heroine(page)).velocityX).toBeLessThan(0);
  await touch(page, '#dpad', 'pointerup', 1);
  await expect.poll(async () => (await heroine(page)).velocityX).toBe(0);
});

test('a real tap on jump lifts the heroine', async ({ page }) => {
  const start = await heroine(page);
  await page.locator('[data-action="jump"]').tap();
  await expect.poll(async () => (await heroine(page)).y, { intervals: [30] }).toBeLessThan(start.y - 2);
});

test('interaction appears only at the portal', async ({ page }) => {
  const button = page.locator('[data-action="interact"]');
  const place = (x: number) =>
    page.evaluate((to) => (window as any).garlicGirl.gameScene.heroine.respawn(to, 272), x);
  await expect(button).toBeHidden();
  await place(144);
  await expect(button).toBeVisible();
  await place(190);
  await expect(button).toBeHidden();
});

test('runs at full speed right after start, whatever the frame rate', async ({ page }) => {
  await touch(page, '#dpad', 'pointerdown', 1, 'right');
  await expect.poll(async () => (await heroine(page)).velocityX).toBe(130);
  const speed = await page.evaluate(async () => {
    const { gameScene } = (window as unknown as TestWindow).garlicGirl;
    const from = gameScene.heroineState.x;
    const started = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 800));
    await new Promise(requestAnimationFrame);
    return ((gameScene.heroineState.x - from) * 1000) / (performance.now() - started);
  });
  expect(speed).toBeGreaterThan(105);
  expect(speed).toBeLessThan(155);
});

test('falling into a hole returns the heroine to the start', async ({ page }) => {
  const start = await heroine(page);
  await touch(page, '#dpad', 'pointerdown', 1, 'right');
  await expect.poll(async () => (await heroine(page)).y, { intervals: [30] }).toBeGreaterThan(start.y + 30);
  await touch(page, '#dpad', 'pointerup', 1);
  await expect.poll(async () => (await heroine(page)).x).toBeLessThan(start.x + 60);
});

test('turning the phone upright pauses until the player resumes', async ({ page }) => {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect(page.locator('#rotate')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).garlicGirl.game.scene.isPaused('game'))).toBe(true);
  await page.setViewportSize(size);
  await expect(page.locator('#rotate')).toBeHidden();
  await page.getByRole('button', { name: 'Wznów' }).tap();
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).garlicGirl.game.scene.isActive('game'))).toBe(true);
});

test('rotate button locks landscape in fullscreen, and is hidden where unsupported', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, { rotateCalls: calls });
    Element.prototype.requestFullscreen = async () => void calls.push('fullscreen');
    const orientation = screen.orientation as unknown as Record<string, unknown> | undefined;
    if (orientation && 'lock' in orientation) orientation['lock'] = async (to: string) => void calls.push(to);
  });
  await page.reload();
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect(page.locator('#rotate')).toBeVisible();
  const button = page.locator('#rotate button');
  if (browserName === 'webkit') {
    await expect(button).toBeHidden();
    return;
  }
  await button.tap();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { rotateCalls: string[] }).rotateCalls))
    .toEqual(['fullscreen', 'landscape']);
});

test('a missing or broken level shows a message instead of a blank screen', async ({ page }) => {
  await page.goto('/?level=nope');
  await expect(page.locator('#screen[data-screen="error"]')).toContainText('nope');
  await page.route('**/levels/broken.json', (route) => route.fulfill({ json: { formatVersion: 1, id: '<b>x' } }));
  await page.goto('/?level=broken');
  await expect(page.locator('#screen li').first()).toBeVisible();
});

test('nothing at the top covers the HUD', async ({ page }) => {
  const hud = (await page.locator('#hud').boundingBox())!;
  for (const other of ['#pause', '#fullscreen']) {
    const box = await page.locator(other).boundingBox();
    if (!box) continue;
    const apart = box.x >= hud.x + hud.width || box.y >= hud.y + hud.height;
    expect(apart, other).toBe(true);
  }
});

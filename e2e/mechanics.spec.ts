import { expect as baseExpect, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;

/** A flat level: each test adds only the objects it needs. */
async function play(page: Page, objects: object[], room: object[] = []): Promise<void> {
  const terrain = Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(60));
  const hole = (row: string) => `${row.slice(0, 50)}....${row.slice(54)}`;
  const level = {
    formatVersion: 1,
    id: 'e2e',
    name: 'E2E',
    main: {
      id: 'main',
      name: 'Main',
      terrain: terrain.map(hole),
      objects: [
        { id: 'start', type: 'start', x: 40, y: FLOOR },
        { id: 'finish', type: 'finish', x: 920, y: FLOOR },
        ...objects,
      ],
    },
    hiddenRooms: room.length > 0 ? [{ id: 'room', name: 'Room', terrain: terrain.map((row) => row.slice(0, 30)), objects: room }] : [],
  };
  await page.route('**/levels/e2e.json', (route) => route.fulfill({ json: level }));
  await page.goto('/?level=e2e');
  await expect.poll(async () => (await state(page).catch(() => null))?.onGround).toBe(true);
}

const state = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState);
const place = (page: Page, x: number, y = FLOOR) =>
  page.evaluate(([px, py]) => (window as any).garlicGirl.gameScene.heroine.respawn(px, py), [x, y] as const);
const give = (page: Page) => page.evaluate(() => void ((window as any).garlicGirl.gameScene.session.data.hasGarlic = true));
const types = async (page: Page): Promise<string[]> => (await state(page)).enemies.map((enemy: any) => enemy.type);
const eventually = (page: Page, key: string) => expect.poll(async () => (await state(page))[key], { intervals: [50] });

test('items fill the HUD', async ({ page }) => {
  await play(page, [
    { id: 'b', type: 'brush', x: 200, y: FLOOR - 4 },
    { id: 'o', type: 'onion', x: 204, y: FLOOR - 4 },
    { id: 'g', type: 'garlic', x: 208, y: FLOOR - 4 },
  ]);
  await place(page, 204);
  await eventually(page, 'brushes').toBe(1);
  await expect(page.locator('[data-hud="lives"]')).toHaveText('4');
  await expect(page.locator('[data-hud="brushes"]')).toHaveText('1');
  await expect(page.locator('#hud img[data-icon="garlic"]')).not.toHaveClass(/missing/);
});

test('breath needs garlic, kills in front and cools down', async ({ page }) => {
  await play(page, [{ id: 'm', type: 'vampireMother', x: 240, y: FLOOR }]);
  const button = page.locator('[data-action="breath"]');
  await place(page, 190);
  await button.tap({ force: true });
  expect((await state(page)).breathing).toBe(false);
  await give(page);
  await button.tap({ force: true });
  await expect.poll(async () => (await types(page)).includes('vampireMother')).toBe(false);
  await eventually(page, 'breathing').toBe(false);
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await expect(button).toHaveAttribute('aria-disabled', 'false');
});

test('a wall stops the breath', async ({ page }) => {
  await play(page, [{ id: 'm', type: 'vampireMother', x: 280, y: FLOOR }]);
  await page.evaluate(() => {
    const { area } = (window as any).garlicGirl.gameScene.world;
    area.terrain = area.terrain.map((row: string, r: number) => (r >= 8 && r < 12 ? `${row.slice(0, 15)}#${row.slice(16)}` : row));
  });
  await place(page, 225);
  await give(page);
  await page.locator('[data-action="breath"]').tap({ force: true });
  await eventually(page, 'breathing').toBe(true);
  await eventually(page, 'breathing').toBe(false);
  expect(await types(page)).toContain('vampireMother');
});

test('landing on the head kills, bounces and shows the stakes', async ({ page }) => {
  await play(page, [{ id: 'm', type: 'vampireMother', x: 240, y: FLOOR }]);
  const seen = page.evaluate(
    () =>
      new Promise((resolve) => {
        const { gameScene } = (window as any).garlicGirl;
        let stakes = false;
        const check = () => {
          const now = gameScene.heroineState;
          stakes ||= now.animation === 'heroine:stomp';
          if (now.enemies.length === 0) resolve({ stakes, velocityY: now.velocityY, lives: now.lives });
          else requestAnimationFrame(check);
        };
        check();
      }),
  );
  await place(page, 240, 80);
  const result = (await seen) as any;
  expect(result).toMatchObject({ stakes: true, lives: 3 });
  expect(result.velocityY).toBeLessThan(0);
});

test('a touch takes garlic first, then a life', async ({ page }) => {
  await play(page, [{ id: 'm', type: 'vampireMother', x: 240, y: FLOOR }]);
  await give(page);
  await place(page, 240);
  await eventually(page, 'hasGarlic').toBe(false);
  expect(await state(page)).toMatchObject({ lives: 3, invulnerable: true });
  await eventually(page, 'lives').toBe(2);
  await eventually(page, 'x').toBeLessThan(60);
});

test('turpentine hurts and an easel blocks the way', async ({ page }) => {
  await play(page, [
    { id: 't', type: 'turpentine', x: 400, y: FLOOR },
    { id: 'e', type: 'easel', x: 200, y: FLOOR },
  ]);
  await place(page, 400);
  await eventually(page, 'lives').toBe(2);
  await eventually(page, 'x').toBeLessThan(60);
  await expect.poll(async () => page.evaluate(() => (window as any).garlicGirl.gameScene.inTransition)).toBe(false);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(3000);
  await page.keyboard.up('ArrowRight');
  expect((await state(page)).x).toBeCloseTo(186, 0);
});

test('the dash breaks grey blocks, running does not', async ({ page }) => {
  await play(page, [
    { id: 'g1', type: 'greyBlock', x: 200, y: FLOOR },
    { id: 'g2', type: 'greyBlock', x: 200, y: FLOOR - 16 },
  ]);
  const broken = (id: string) => page.evaluate((block) => (window as any).garlicGirl.gameScene.session.isBroken(block), id);
  // A test has the dash, to try what needs it.
  await expect(page.locator('[data-action="dash"]')).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1500);
  await page.keyboard.up('ArrowRight');
  expect((await state(page)).x).toBeCloseTo(186, 0);
  expect(await broken('g1')).toBe(false);
  await page.locator('[data-action="dash"]').tap({ force: true });
  await expect.poll(() => broken('g1')).toBe(true);
  expect(await broken('g2')).toBe(true);
  await eventually(page, 'x').toBeGreaterThan(210);
});

test('the dash breaks grey blocks she is pushing against', async ({ page }) => {
  await play(page, [
    { id: 'g1', type: 'greyBlock', x: 200, y: FLOOR },
    { id: 'g2', type: 'greyBlock', x: 200, y: FLOOR - 16 },
  ]);
  await expect(page.locator('[data-action="dash"]')).toBeVisible();
  await page.keyboard.down('ArrowRight');
  await eventually(page, 'x').toBeGreaterThan(185);
  await page.waitForTimeout(300);
  await page.locator('[data-action="dash"]').tap({ force: true });
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.session.isBroken('g1'))).toBe(true);
  await eventually(page, 'x').toBeGreaterThan(210);
});

test('a book behind grey blocks waits for the dash', async ({ page }) => {
  // A vault of columns 17 to 20: walls two blocks high, a roof above them.
  const block = (column: number, row: number) => ({ id: `g${column}-${row}`, type: 'greyBlock', x: column * 16 + 8, y: (row + 1) * 16 });
  await play(page, [
    ...[17, 18, 19, 20].map((column) => block(column, 9)),
    ...[17, 20].flatMap((column) => [block(column, 10), block(column, 11)]),
    { id: 'k', type: 'book', x: 304, y: FLOOR, bookId: 'book-river' },
  ]);
  await place(page, 240);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(800);
  await page.keyboard.up('ArrowRight');
  expect((await state(page)).x).toBeLessThan(17 * 16);
  await page.locator('[data-action="dash"]').tap({ force: true });
  await page.keyboard.down('ArrowRight');
  await eventually(page, 'x').toBeGreaterThan(296);
  await page.keyboard.up('ArrowRight');
  await place(page, 304);
  await page.locator('[data-action="interact"]').tap();
  await expect(page.locator('#screen[data-screen="reading"]')).toContainText('Rzeka w Rangaloku płynie w obie strony.');
});

test('a portal leads to the room and back, only on request', async ({ page }) => {
  await play(
    page,
    [{ id: 'p1', type: 'portal', x: 120, y: FLOOR, targetPortalId: 'p2' }, { id: 'm', type: 'vampireMother', x: 600, y: FLOOR }],
    [{ id: 'p2', type: 'portal', x: 200, y: FLOOR, targetPortalId: 'p1' }],
  );
  await place(page, 120);
  const button = page.locator('[data-action="interact"]');
  await expect(button).toBeVisible();
  expect((await state(page)).area).toBe('main');
  await button.tap();
  await eventually(page, 'area').toBe('room');
  expect(await page.evaluate(() => (window as any).garlicGirl.gameScene.session.data.rooms)).toEqual(['e2e/room']);
  expect(await types(page)).toEqual([]);
  await expect(button).toBeVisible();
  await button.tap();
  await eventually(page, 'area').toBe('main');
  expect((await state(page)).x).toBeCloseTo(120, 0);
});

test('dying in a hidden room returns to the main map', async ({ page }) => {
  await play(
    page,
    [{ id: 'p1', type: 'portal', x: 120, y: FLOOR, targetPortalId: 'p2' }],
    [{ id: 'p2', type: 'portal', x: 200, y: FLOOR, targetPortalId: 'p1' }, { id: 't', type: 'turpentine', x: 400, y: FLOOR }],
  );
  await place(page, 120);
  await page.locator('[data-action="interact"]').tap();
  await eventually(page, 'area').toBe('room');
  await place(page, 400);
  await eventually(page, 'area').toBe('main');
  expect((await state(page)).lives).toBe(2);
});

test('game over keeps brushes, returns onions and resets lives', async ({ page }) => {
  await play(page, [
    { id: 'b', type: 'brush', x: 200, y: FLOOR - 4 },
    { id: 'o', type: 'onion', x: 204, y: FLOOR - 4 },
  ]);
  await place(page, 204);
  await eventually(page, 'lives').toBe(4);
  const overlay = page.locator('#screen[data-screen="game-over"]');
  for (const lives of [3, 2, 1, 0]) {
    await expect(overlay).toBeHidden();
    await place(page, 832, FLOOR + 40);
    await expect(page.locator('[data-hud="lives"]')).toHaveText(String(lives));
    if (lives > 0) await eventually(page, 'x').toBeLessThan(60);
  }
  await expect(overlay).toBeVisible();
  await expect(page.locator('#controls')).toBeHidden();
  await overlay.getByRole('button', { name: 'Zacznij od nowa' }).tap();
  await expect(overlay).toBeHidden();
  await expect(page.locator('#controls')).toBeVisible();
  await eventually(page, 'x').toBeLessThan(60);
  expect((await state(page)).lives).toBe(3);
  await place(page, 204);
  await eventually(page, 'lives').toBe(4);
  expect((await state(page)).brushes).toBe(1);
});

test('a vampire becomes a harmless bat that can be killed', async ({ page }) => {
  await play(page, [{ id: 'v', type: 'vampire', x: 240, y: FLOOR, landingPoints: [{ x: 320, y: FLOOR }] }]);
  await expect.poll(async () => (await state(page)).enemies[0]?.harmful, { intervals: [50] }).toBe(false);
  const { enemies } = await state(page);
  await place(page, enemies[0].x, enemies[0].y + 10);
  expect((await state(page)).lives).toBe(3);
  await place(page, 40);
  await expect.poll(async () => (await state(page)).enemies[0]).toMatchObject({ harmful: true, y: FLOOR });
  expect(Math.abs((await state(page)).enemies[0].x - 320)).toBeLessThanOrEqual(40);
  await expect.poll(async () => (await state(page)).enemies[0]?.harmful, { intervals: [50], timeout: 12_000 }).toBe(false);
  const kill = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const { gameScene } = (window as any).garlicGirl;
        const bat = gameScene.heroineState.enemies[0];
        gameScene.heroine.respawn(bat.x, bat.y - 26);
        setTimeout(() => resolve(gameScene.heroineState.enemies.length), 1200);
      }),
  );
  expect(kill).toBe(0);
});

test('a topielec leaps out of the water and the breath kills it', async ({ page }) => {
  // The hole of the level is columns 50 to 53.
  await play(page, [{ id: 'w', type: 'waterVampire', x: 52 * 16, y: FLOOR }]);
  await place(page, 780);
  const topielec = async () => (await state(page)).enemies.find(({ type }: any) => type === 'waterVampire');
  expect(await topielec()).toMatchObject({ harmful: false });
  await expect.poll(async () => (await topielec())?.harmful, { intervals: [20], timeout: 15_000 }).toBe(true);
  expect((await topielec()).y).toBeLessThan(FLOOR);
  await expect.poll(async () => (await topielec())?.harmful, { intervals: [50] }).toBe(false);
  // The next leap while she breathes at the edge of the water (she faces right); pressed in the page, so as not to be late.
  await give(page);
  await page.evaluate(() => {
    const { gameScene } = (window as any).garlicGirl;
    const wait = (): void => {
      const topielec = gameScene.heroineState.enemies.find(({ type }: any) => type === 'waterVampire');
      if (topielec?.harmful) gameScene.controls.press('breath', 'test');
      else requestAnimationFrame(wait);
    };
    wait();
  });
  await expect.poll(async () => (await types(page)).includes('waterVampire')).toBe(false);
});

test('the light of a lighting man takes the garlic, not a life', async ({ page }) => {
  await play(page, [{ id: 'l', type: 'lightVampire', x: 300, y: FLOOR }]);
  await give(page);
  await place(page, 250);
  await eventually(page, 'hasGarlic').toBe(false);
  expect((await state(page)).lives).toBe(3);
});

test('a clerk throws folders at the heroine', async ({ page }) => {
  await play(page, [{ id: 'c', type: 'clerkVampire', x: 300, y: FLOOR }]);
  await give(page);
  await place(page, 210);
  await eventually(page, 'hasGarlic').toBe(false);
  expect((await state(page)).lives).toBe(3);
});

test('a niewidek is all but invisible until the breath', async ({ page }) => {
  await play(page, [{ id: 'h', type: 'hedgeVampire', x: 300, y: FLOOR }]);
  const alpha = () => page.evaluate(() => (window as any).garlicGirl.gameScene.world.enemies[0].alpha);
  expect(await alpha()).toBeLessThan(0.2);
  await give(page);
  // Where the breath scares it but does not reach it; at once, before it walks away.
  await page.evaluate(() => {
    const { gameScene } = (window as any).garlicGirl;
    gameScene.heroine.respawn(gameScene.world.enemies[0].x - 85, 192);
    // A frame later, once the physics has her in the new place.
    requestAnimationFrame(() => requestAnimationFrame(() => gameScene.controls.press('breath', 'test')));
  });
  await expect.poll(alpha, { intervals: [20] }).toBeGreaterThan(0.9);
});

test('a mother keeps at most four vamplings, which stay on their floor', async ({ page }) => {
  test.setTimeout(60_000);
  await play(page, [{ id: 'm', type: 'vampireMother', x: 260, y: FLOOR }]);
  await place(page, 40);
  // Leave her alone: the heroine cannot be hurt while watching.
  await page.evaluate(() => void ((window as any).garlicGirl.gameScene.session.invulnerableLeft = 1e9));
  const vamplings = async () => (await state(page)).enemies.filter((enemy: any) => enemy.type === 'vampling');
  await expect.poll(async () => (await vamplings()).length, { timeout: 25_000 }).toBe(4);
  await page.waitForTimeout(6000);
  const list = await vamplings();
  expect(list).toHaveLength(4);
  for (const { y } of list) expect(y).toBeCloseTo(FLOOR, 0);
});

test('a vampling that sees the breath begin runs away from it', async ({ page }) => {
  await play(page, [{ id: 'k', type: 'vampling', x: 400, y: FLOOR }]);
  await give(page);
  await page.evaluate(() => void ((window as any).garlicGirl.gameScene.session.invulnerableLeft = 1e9));
  // Out of the cloud's reach, but in sight, with her facing it; she breathes in the same frame, before it can come closer.
  const before: number = await page.evaluate((y) => {
    const { gameScene } = (window as any).garlicGirl;
    const vampling = gameScene.world.enemies[0];
    gameScene.heroine.respawn(vampling.x - 70, y);
    gameScene.heroine.setFlipX(false);
    gameScene.controls.press('breath', 'e2e');
    gameScene.controls.release('breath', 'e2e');
    return vampling.x;
  }, FLOOR);
  await eventually(page, 'breathing').toBe(true);
  await eventually(page, 'breathing').toBe(false);
  const after = (await state(page)).enemies[0];
  expect(after.type).toBe('vampling');
  expect(after.x).toBeGreaterThan(before + 30);
});

test('a deadly touch shows the bite before the heroine returns', async ({ page }) => {
  await play(page, [{ id: 'k', type: 'vampling', x: 400, y: FLOOR }]);
  // It has been wandering since the level began.
  await page.evaluate((y) => {
    const { gameScene } = (window as any).garlicGirl;
    gameScene.heroine.respawn(gameScene.world.enemies[0].x, y);
  }, FLOOR);
  await eventually(page, 'animation').toBe('heroine:bitten');
  const bitten = await state(page);
  expect(bitten.lives).toBe(2);
  expect(bitten.x).toBeGreaterThan(300);
  await eventually(page, 'x').toBeLessThan(60);
  await eventually(page, 'animation').toBe('heroine:idle');
});

test('a bite that only takes garlic does not stop the game', async ({ page }) => {
  await play(page, [{ id: 'm', type: 'vampireMother', x: 240, y: FLOOR }]);
  await give(page);
  await place(page, 240);
  await eventually(page, 'hasGarlic').toBe(false);
  expect(await page.evaluate(() => (window as any).garlicGirl.gameScene.inTransition)).toBe(false);
});

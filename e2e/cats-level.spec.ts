import { expect as baseExpect, startNewGame, test, type Page } from './fixtures';

// The real level „Opieka nad kotami”, opened as the first one of the game.
const expect = baseExpect.configure({ timeout: 15_000 });
const TILE = 16;
const shot = (page: Page, name: string) => (process.env['SHOTS'] ? page.screenshot({ path: `${process.env['SHOTS']}/${name}.png` }) : undefined);
const state = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState).catch(() => null);
const next = (page: Page) => page.touchscreen.tap(page.viewportSize()!.width / 2, 100);
/** Puts her on row `row` at column `col`, without the scenes on the way. */
const put = (page: Page, col: number, row: number) =>
  page.evaluate(([x, y]) => { const { heroine, world } = (window as any).garlicGirl.gameScene; world.lastX = x - 40; heroine.body.reset(x, y - 20); }, [col * TILE + 8, row * TILE] as const);

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  await page.route('**/levels/chapters.json', (route) => route.fulfill({ json: { chapters: [{ id: 'r', name: 'R', levels: ['opieka-nad-kotami'] }] } }));
  await page.goto('/');
  await startNewGame(page);
  await expect.poll(async () => (await state(page))?.onGround).toBe(true);
  return errors;
}

/** Taps through a scene; takes the first answer. */
async function through(page: Page): Promise<void> {
  const dialogue = page.locator('#dialogue');
  await expect(async () => {
    const answer = dialogue.locator('button[class=""]').first();
    if (await answer.isVisible()) await answer.tap({ timeout: 500 }).catch(() => undefined);
    else if (await dialogue.isVisible()) await next(page);
    await expect(dialogue).toBeHidden({ timeout: 250 });
  }).toPass({ timeout: 40_000, intervals: [100] });
}

for (const [name, col, row, words] of [
  ['hall', 7, 31, 'dwa koty'],
  ['slippers', 17, 31, 'dwie pary kapci'],
  ['kitchen', 121, 31, 'Miski są pełne'],
  ['photo', 158, 31, 'szara sylwetka'],
  ['bedroom', 366, 29, 'dwie osoby'],
] as const) {
  test(`the scene of the flat plays where it stands: ${name}`, async ({ page }) => {
    const errors = await open(page);
    await put(page, col, row);
    await expect(page.locator('#dialogue')).toContainText(words);
    await shot(page, `flat-${name}`);
    await through(page);
    expect(errors).toEqual([]);
  });
}

test('Trytytka fights on the carpet, and Kosma leaps into her hair', async ({ page }) => {
  const errors = await open(page);
  const dialogue = page.locator('#dialogue');
  const boss = (key: string): Promise<any> => page.evaluate((k) => (window as any).garlicGirl.gameScene.world.arenas[0]?.boss?.[k], key);
  await put(page, 462, 31);
  await expect(dialogue).toContainText('pachnie kotem');
  await through(page);
  await expect.poll(() => boss('fighting')).toBe(true);
  await page.evaluate(() => void ((window as any).garlicGirl.gameScene.session.invulnerableLeft = 1e9));
  // The fight is hers alone: they sit by the wall and look.
  const cats = async (): Promise<any[]> => (await state(page)).cats;
  const left = (await boss('arena')).left;
  await expect.poll(async () => (await cats()).map(({ mood, x }) => [mood, Math.round(x - left)])).toEqual([['wait', 34], ['wait', 14]]);
  await page.waitForTimeout(2500);
  expect((await cats()).map(({ mood, x }) => [mood, Math.round(x - left)])).toEqual([['wait', 34], ['wait', 14]]);
  await shot(page, 'flat-arena');
  await page.evaluate(() => { (window as any).garlicGirl.gameScene.world.arenas[0].boss.hitsLeft = 1; });
  await expect(dialogue).toContainText('Zabierz te swoje', { timeout: 30_000 });
  // Before he leaps he runs across the arena, on the floor.
  const kosma = () => page.evaluate(() => { const { x, y, texture, anims } = (window as any).garlicGirl.gameScene.cats.cat('kosma').sprite; return { x, y, key: `${texture.key} ${anims.currentAnim?.key}` }; });
  const { y: floor } = await kosma();
  await expect
    .poll(async () => {
      const { key, y } = await kosma();
      if (key.includes('run')) return y;
      // The first tap may only finish the line.
      if (await page.locator('#dialogue').isVisible()) await next(page);
      return null;
    }, { intervals: [100] })
    .toBe(floor);
  await shot(page, 'flat-kosma-runs');
  await through(page);
  await expect.poll(async () => (await state(page)).cats.find((one: any) => one.id === 'kosma').held).toBe(false);
  await expect.poll(async () => (await cats()).some(({ mood }) => mood === 'wait')).toBe(false);
  expect(errors).toEqual([]);
});

test('the big catnip in the salon keeps both cats away from the crowd', async ({ page }) => {
  const errors = await open(page);
  await put(page, 215, 31);
  // Dadi's word about the first Pędzel would stop the game.
  await expect(page.locator('#dialogue')).toBeVisible();
  await through(page);
  // They come after her once she walks.
  await page.evaluate(() => { const { cats, heroine } = (window as any).garlicGirl.gameScene; (window as any).garlicGirl.gameScene.session.invulnerableLeft = 1e9; cats.trail.start(heroine.feet); for (const { brain } of cats.cats) brain.start(heroine.feet); });
  await expect.poll(async () => (await state(page)).cats.map(({ mood }: any) => mood)).toEqual(['rolling', 'rolling']);
  await shot(page, 'flat-crowd');
  await page.waitForTimeout(5000);
  expect((await state(page)).cats.map(({ mood }: any) => mood)).toEqual(['rolling', 'rolling']);
  expect(errors).toEqual([]);
});

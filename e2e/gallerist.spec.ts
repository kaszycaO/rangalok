import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';

const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const stored = (page: Page, key: string): Promise<any> => page.evaluate((name) => JSON.parse(localStorage.getItem(name)!), key);
const story = JSON.parse(readFileSync('public/story/chapter-1.json', 'utf8'));
/** Dadi has already explained everything. */
const SEEN = [...Object.values(story.tutorials), '1-01', '1-02', '1-03'];

/** Brings the heroine to Safed, wherever she has walked, and talks to her. */
async function visit(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { gameScene } = (window as any).garlicGirl;
    gameScene.session.invulnerableLeft = 1e9;
    const { gallerist } = gameScene.currentWorld;
    gameScene.heroine.respawn(gallerist.x, gallerist.y);
  });
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState.onGround)).toBe(true);
  await page.keyboard.press('KeyE');
  await expect(screen(page, 'gallerist')).toBeVisible();
}

/** Strokes across the canvas with the mouse. */
async function paint(page: Page, rows: number): Promise<void> {
  const box = (await page.locator('#screen .canvas').boundingBox())!;
  for (let row = 0; row < rows; row++) {
    const y = box.y + 8 + (row * (box.height - 16)) / Math.max(1, rows - 1);
    await page.mouse.move(box.x + 6, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 6, y, { steps: 6 });
    await page.mouse.up();
  }
}

test('Safed pays for a painting, leaves, and the painting hangs on the easels', async ({ page }) => {
  const save = { version: 1, mode: 'easy', levelId: 'bazar', checkpointId: 'main-checkpoint-1', lives: 3, brushes: 10, hasGarlic: false, collected: {}, completed: [], scenes: SEEN };
  await page.addInitScript((text) => { if (!localStorage.getItem('garlic-girl:save')) localStorage.setItem('garlic-girl:save', text); }, JSON.stringify(save));
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Kontynuuj' }).tap();
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);

  await visit(page);
  await page.locator('#screen').getByRole('button', { name: 'Namaluję!' }).tap();
  await expect(screen(page, 'paint')).toBeVisible();
  await expect(page.locator('#screen .reward')).toHaveText('Za mało farby na obraz.');
  // An empty canvas is not taken.
  await page.locator('#screen').getByRole('button', { name: 'Oddaj obraz' }).tap();
  await expect(screen(page, 'gallerist-message')).toBeVisible();
  await page.locator('#screen').getByRole('button', { name: 'Dalej' }).tap();
  await expect(screen(page, 'paint')).toBeVisible();

  // The biggest brush, a colour of its own and some paint.
  await page.getByRole('button', { name: 'Pędzel 5' }).tap();
  await page.getByRole('button', { name: 'Żółty' }).tap();
  await page.getByRole('button', { name: 'Mieszaj' }).tap();
  await page.getByRole('button', { name: 'Niebieski' }).tap();
  await expect(page.locator('#screen .mixes .swatch')).toHaveCount(1);
  await paint(page, 4);
  await expect(page.locator('#screen .reward')).toHaveText(/^Nagroda: \d+ Pędzli$/);
  const reward = Number((await page.locator('#screen .reward').textContent())!.match(/\d+/)![0]);
  expect(reward).toBeGreaterThanOrEqual(5);
  expect(reward).toBeLessThanOrEqual(20);

  // Walking away keeps the painting for later in the level.
  await page.locator('#screen').getByRole('button', { name: 'Odejdź' }).tap();
  await expect(screen(page, 'paint')).toBeHidden();
  await visit(page);
  await page.locator('#screen').getByRole('button', { name: 'Maluję dalej' }).tap();
  await expect(page.locator('#screen .reward')).toHaveText(`Nagroda: ${reward} Pędzli`);

  await page.locator('#screen').getByRole('button', { name: 'Oddaj obraz' }).tap();
  await expect(screen(page, 'gallerist-message')).toContainText(`Masz ${reward} Pędzli.`);
  const after = await stored(page, 'garlic-girl:save');
  expect(after.brushes).toBe(10 + reward);
  expect(after.commissions).toEqual(['bazar']);
  const drawings = await stored(page, 'garlic-girl:drawings');
  expect(drawings).toHaveLength(1);
  expect(drawings[0].pixels).toMatch(/[0-9a-z]/);
  await page.locator('#screen').getByRole('button', { name: 'Dalej' }).tap();
  await expect(screen(page, 'gallerist-message')).toBeHidden();
  // She has gone on: no more talking to her here.
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.currentWorld.gallerist.present)).toBe(false);

  // After a reload she is not in this level, and the easels show the painting.
  await page.reload();
  await page.locator('#screen').getByRole('button', { name: 'Kontynuuj' }).tap();
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);
  expect(await page.evaluate(() => (window as any).garlicGirl.gameScene.currentWorld.gallerist)).toBeNull();
  expect(await page.evaluate(() => (window as any).garlicGirl.game.textures.getTextureKeys().filter((key: string) => key.startsWith('drawing-')).length)).toBe(1);
});

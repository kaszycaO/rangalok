import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';

const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const stored = (page: Page, key: string): Promise<any> => page.evaluate((name) => JSON.parse(localStorage.getItem(name)!), key);
const story = JSON.parse(readFileSync('public/story/chapter-1.json', 'utf8'));
/** Dadi has already explained everything. */
const SEEN = [...Object.values(story.tutorials), '1-01', '1-02', '1-03'];

test('the artist sells one painting at a time and then shows new ones', async ({ page }) => {
  const save = { version: 1, mode: 'easy', levelId: 'bazar', checkpointId: 'main-checkpoint-1', lives: 3, brushes: 300, hasGarlic: false, collected: {}, completed: [], scenes: SEEN };
  await page.addInitScript((text) => { if (!localStorage.getItem('garlic-girl:save')) localStorage.setItem('garlic-girl:save', text); }, JSON.stringify(save));
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Kontynuuj' }).tap();
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);
  const visit = async (): Promise<void> => {
    await page.evaluate(() => {
      const { gameScene } = (window as any).garlicGirl;
      gameScene.session.invulnerableLeft = 1e9;
      gameScene.heroine.respawn(1016, 240);
    });
    await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState.onGround)).toBe(true);
    await page.keyboard.press('KeyE');
    await expect(screen(page, 'artist')).toBeVisible();
  };
  await visit();
  const paintings = screen(page, 'artist').locator('.actions button');
  await expect(paintings).toHaveCount(3);
  // Drawn once and saved: leaving and coming back shows the same three.
  const offer = (await stored(page, 'garlic-girl:save')).offers.bazar;
  expect(offer).toHaveLength(3);
  await page.locator('#screen').getByRole('button', { name: 'Odejdź' }).tap();
  await expect(screen(page, 'artist')).toBeHidden();
  await visit();
  expect((await stored(page, 'garlic-girl:save')).offers.bazar).toEqual(offer);

  await paintings.first().tap();
  await expect(screen(page, 'painting')).toBeVisible();
  await page.locator('#screen').getByRole('button', { name: 'Kup' }).tap();
  await expect(screen(page, 'artist-message')).toBeVisible();
  const after = await stored(page, 'garlic-girl:save');
  const bought = offer[0];
  expect((await stored(page, 'garlic-girl:room')).owned).toEqual([bought]);
  expect(after.brushes).toBeLessThan(300);
  expect(after.offers.bazar).toHaveLength(3);
  expect(after.offers.bazar).not.toContain(bought);
  await page.locator('#screen').getByRole('button', { name: 'Dalej' }).tap();
  await expect(screen(page, 'artist-message')).toBeHidden();
});

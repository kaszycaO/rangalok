import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';

const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const stored = (page: Page, key: string): Promise<any> => page.evaluate((name) => JSON.parse(localStorage.getItem(name)!), key);
const story = JSON.parse(readFileSync('public/story/chapter-1.json', 'utf8'));
/** Dadi has already explained everything. */
const SEEN = [...Object.values(story.tutorials), '1-01', '1-02', '1-03'];

const dialogue = (page: Page) => page.locator('#dialogue');
const tapDialogue = (page: Page) => page.touchscreen.tap(page.viewportSize()!.width / 2, 100);

/** Taps through the conversation until this answer can be chosen, and chooses it. */
async function answer(page: Page, text: string): Promise<void> {
  const button = dialogue(page).getByRole('button', { name: text });
  await expect(async () => {
    if (await button.isVisible()) return;
    // Skipping stops at the answers.
    await dialogue(page).locator('.skip').tap();
    throw new Error('No answer yet');
  }).toPass({ timeout: 10_000, intervals: [400] });
  await button.tap();
}

/** Taps through the rest of the conversation, until this text if given. */
async function listen(page: Page, until?: string): Promise<void> {
  await expect(async () => {
    if (until === undefined) {
      if (await dialogue(page).isHidden()) return;
    } else {
      // Only a line written to its end: one still being written could end between the look and the tap, which would then skip it.
      if (!(await dialogue(page).locator('.more').isVisible())) throw new Error('Still writing');
      if (((await dialogue(page).textContent()) ?? '').includes(until)) return;
    }
    await tapDialogue(page);
    throw new Error('Still talking');
  }).toPass({ timeout: until === undefined ? 10_000 : 20_000, intervals: [400] });
}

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
  await expect(dialogue(page)).toBeVisible();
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
  // Five conversations and a reload.
  test.setTimeout(60_000);
  const save = { version: 1, mode: 'easy', levelId: 'bazar', checkpointId: 'main-checkpoint-1', lives: 3, brushes: 10, hasGarlic: false, collected: {}, completed: [], scenes: SEEN };
  await page.addInitScript((text) => { if (!localStorage.getItem('garlic-girl:save')) localStorage.setItem('garlic-girl:save', text); }, JSON.stringify(save));
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Kontynuuj' }).tap();
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);

  await visit(page);
  await listen(page, 'Temat: ');
  await answer(page, 'Biorę pędzel!');
  await listen(page);
  await expect(screen(page, 'paint')).toBeVisible();
  await expect(page.locator('#screen .reward')).toHaveText('Za mało farby na obraz.');
  // An empty canvas is not taken.
  await page.locator('#screen').getByRole('button', { name: 'Oddaj obraz' }).tap();
  await listen(page, 'nic nie ma');
  await listen(page);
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
  await answer(page, 'Maluję dalej!');
  await listen(page);
  await expect(page.locator('#screen .reward')).toHaveText(`Nagroda: ${reward} Pędzli`);

  await page.locator('#screen').getByRole('button', { name: 'Oddaj obraz' }).tap();
  await listen(page, `Safed płaci ${reward} Pędzli.`);
  const after = await stored(page, 'garlic-girl:save');
  expect(after.brushes).toBe(10 + reward);
  expect(after.commissions).toEqual(['bazar']);
  const drawings = await stored(page, 'garlic-girl:drawings');
  expect(drawings).toHaveLength(1);
  expect(drawings[0].pixels).toMatch(/[0-9a-z]/);
  await listen(page);
  // She has gone on: no more talking to her here.
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.currentWorld.gallerist.present)).toBe(false);

  // After a reload she is not in this level, and the easels show the painting.
  await page.reload();
  await page.locator('#screen').getByRole('button', { name: 'Kontynuuj' }).tap();
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);
  expect(await page.evaluate(() => (window as any).garlicGirl.gameScene.currentWorld.gallerist)).toBeNull();
  expect(await page.evaluate(() => (window as any).garlicGirl.game.textures.getTextureKeys().filter((key: string) => key.startsWith('drawing-')).length)).toBe(1);
});

const pianistyLook = (page: Page): Promise<string> =>
  page.evaluate(() => (window as any).garlicGirl.gameScene.currentWorld.npcs.find((npc: any) => npc.object.characterId === 'pianisty').sprite.texture.key);

async function toEasel(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).garlicGirl.gameScene.app.onScenes(['R2-1-05']));
  await listen(page, 'Lomdi maluje pałac');
  await expect(async () => {
    if (await screen(page, 'paint').isVisible()) return;
    await tapDialogue(page);
    throw new Error('No easel yet');
  }).toPass({ timeout: 10_000, intervals: [400] });
}

test('a scene can open the easel: Pianisty gets his palace without pay, and the scene goes on', async ({ page }) => {
  const terrain = Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(40));
  const level = {
    formatVersion: 1,
    id: 'e2e',
    name: 'E2E',
    main: {
      id: 'main',
      name: 'Main',
      terrain,
      objects: [
        { id: 'start', type: 'start', x: 40, y: 192 },
        { id: 'pianisty', type: 'npc', x: 120, y: 192, characterId: 'pianisty', sceneId: '' },
        { id: 'finish', type: 'finish', x: 600, y: 192 },
      ],
    },
    hiddenRooms: [],
  };
  await page.route('**/levels/e2e.json', (route) => route.fulfill({ json: level }));
  await page.goto('/?level=e2e');
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);
  expect(await pianistyLook(page)).toBe('npc-pianisty');
  // The scene plays as a trigger would play it. Walking away: he stays grey, is sorry and asks again.
  await toEasel(page);
  await page.locator('#screen').getByRole('button', { name: 'Odejdź' }).tap();
  await expect(dialogue(page)).toContainText('Nawet kształt mi się rozmywa', { timeout: 5000 });
  await listen(page);
  await expect(dialogue(page)).toBeHidden();
  expect(await pianistyLook(page)).toBe('npc-pianisty');
  expect(await page.evaluate(() => (window as any).garlicGirl.gameScene.session.hasSeen('R2-1-05'))).toBe(false);
  // Asked again, she paints it.
  await toEasel(page);
  await expect(dialogue(page)).toBeHidden();
  await expect(page.locator('#screen')).toContainText('pałac w Stradomi');
  // Too little paint: the easel stays.
  await page.locator('#screen').getByRole('button', { name: 'Oddaj obraz' }).tap();
  await expect(screen(page, 'paint')).toBeVisible();
  await page.getByRole('button', { name: 'Pędzel 5' }).tap();
  await paint(page, 4);
  await expect(page.locator('#screen .reward')).toHaveText('Gotowy do oddania.');
  await page.locator('#screen').getByRole('button', { name: 'Oddaj obraz' }).tap();
  await expect(screen(page, 'paint')).toBeHidden();
  // The scene goes on where it stopped, and he regains his colours.
  await expect(dialogue(page)).toContainText('krzywa rynna', { timeout: 5000 });
  await listen(page);
  await expect(dialogue(page)).toBeHidden();
  expect(await pianistyLook(page)).toBe('npc-pianisty-color');
});

import { expect as baseExpect, startNewGame, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;
const area = (id: string, objects: object[]) => ({
  id,
  name: id,
  terrain: Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(60)),
  objects,
});
const start = { id: 'start', type: 'start', x: 40, y: FLOOR };
const levels = {
  pre: {
    prologue: true,
    main: area('main', [
      start,
      { id: 'p1', type: 'portal', x: 120, y: FLOOR, targetPortalId: 'p2' },
      { id: 't1', type: 'trigger', x: 300, y: FLOOR, sceneId: 'go' },
    ]),
    hiddenRooms: [
      area('room', [
        { id: 'p2', type: 'portal', x: 200, y: FLOOR, targetPortalId: 'p1' },
        { id: 'early', type: 'trigger', x: 200, y: FLOOR, sceneId: 'end', after: 'go' },
        { id: 'n', type: 'npc', x: 260, y: FLOOR, characterId: 'dadi', sceneId: '' },
      ]),
    ],
  },
  one: {
    main: area('main', [
      start,
      { id: 'finish', type: 'finish', x: 920, y: FLOOR },
      { id: 'n', type: 'npc', x: 420, y: FLOOR, characterId: 'dadi', sceneId: '', until: 'bye' },
      { id: 't', type: 'trigger', x: 360, y: FLOOR, sceneId: 'bye' },
    ]),
    hiddenRooms: [],
  },
};
const line = (text: string) => ({ speaker: 'dadi', text });
const story = {
  characters: { lomdi: { name: 'Lomdi' }, dadi: { name: 'Dadi' } },
  tutorials: {},
  scenes: {
    go: { title: 'Go', outfit: 'modern', steps: [line('Chodź.'), { stage: 'enter', portal: 'p2' }, { stage: 'slam' }, line('Trzask.')] },
    end: {
      title: 'End',
      ends: true,
      steps: [line('Koniec.'), { stage: 'approach', actor: 'dadi' }, { stage: 'bite' }, { stage: 'drain' }, { stage: 'white' }],
    },
    bye: { title: 'Bye', steps: [line('Pa!'), { stage: 'leave', actor: 'dadi' }] },
  },
};

const scene = (page: Page, read: string): Promise<any> => page.evaluate((code) => new Function('s', `return ${code}`)((window as any).garlicGirl.gameScene), read);
const levelId = (page: Page) => expect.poll(() => scene(page, 's.level?.id').catch(() => null));
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name }).tap();
const place = (page: Page, x: number) => page.evaluate((px) => (window as any).garlicGirl.gameScene.heroine.respawn(px, 192), x);
const dialogue = (page: Page) => page.locator('#dialogue');

async function talkThrough(page: Page): Promise<void> {
  await expect(dialogue(page)).toBeVisible();
  await expect(async () => {
    if (await dialogue(page).isHidden()) return;
    await page.touchscreen.tap(page.viewportSize()!.width / 2, 100);
    throw new Error('Still open');
  }).toPass({ timeout: 20_000, intervals: [400] });
}

async function tapTo(page: Page, text: string): Promise<void> {
  await expect(async () => {
    if ((await dialogue(page).textContent())!.includes(text)) return;
    await page.touchscreen.tap(page.viewportSize()!.width / 2, 100);
    throw new Error('Not yet');
  }).toPass({ timeout: 20_000, intervals: [500] });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: story }));
  await page.route('**/levels/chapters.json', (route) =>
    route.fulfill({ json: { chapters: [{ id: 'r', name: 'R', prologue: 'pre', levels: ['one'] }] } }),
  );
  for (const [id, level] of Object.entries(levels)) {
    await page.route(`**/levels/${id}.json`, (route) => route.fulfill({ json: { formatVersion: 1, id, name: id, ...level } }));
  }
  await page.goto('/');
  await startNewGame(page);
  await levelId(page).toBe('pre');
  await expect.poll(() => scene(page, 's.heroineState.onGround').catch(() => false)).toBe(true);
});

test('the prologue is a walk that leads to the first level and can be skipped the next time', async ({ page }) => {
  await expect(page.locator('#dpad')).toBeVisible();
  await expect(page.locator('[data-action="jump"]')).toBeHidden();
  await expect(page.locator('[data-action="breath"]')).toBeHidden();
  await expect(page.locator('#hud')).toBeHidden();
  await page.evaluate(() => (window as any).garlicGirl.gameScene.controls.press('jump', 'test'));
  await page.waitForTimeout(200);
  expect(await scene(page, 's.heroineState.onGround')).toBe(true);

  await place(page, 300);
  // The scene waiting in the room starts by itself, and ends the prologue.
  await tapTo(page, 'Koniec.');
  expect(await scene(page, 's.heroineState.area')).toBe('room');
  await talkThrough(page);
  await levelId(page).toBe('one');
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('[data-action="jump"]')).toBeVisible();
  await expect(page.locator('body')).not.toHaveClass(/drained/);

  await page.locator('#pause').tap();
  await choose(page, 'Menu');
  await startNewGame(page);
  await choose(page, 'Pomiń wstęp');
  await levelId(page).toBe('one');
});

test('skipping a scene leaves its result', async ({ page }) => {
  await place(page, 300);
  await expect(dialogue(page)).toBeVisible();
  await page.waitForTimeout(400);
  await page.locator('#dialogue .skip').tap();
  await expect(dialogue(page)).toContainText('Koniec.');
  expect(await scene(page, 's.heroineState.area')).toBe('room');
  await page.waitForTimeout(400);
  await page.locator('#dialogue .skip').tap();
  await levelId(page).toBe('one');
});

test('a character who left stays away, and a jumped over scene still plays', async ({ page }) => {
  const visible = () => scene(page, "s.world.npcs.some((npc) => npc.sprite.visible)");
  await place(page, 300);
  await tapTo(page, 'Koniec.');
  await talkThrough(page);
  await levelId(page).toBe('one');
  await page.waitForTimeout(2000);
  expect(await visible()).toBe(true);
  await page.evaluate(() => {
    const { heroine } = (window as any).garlicGirl.gameScene;
    heroine.respawn(335, 150);
    heroine.body.setVelocity(130, -250);
  });
  await page.evaluate(() => (window as any).garlicGirl.gameScene.controls.setDirection('test', 1));
  await talkThrough(page);
  expect(await visible()).toBe(false);
  await page.evaluate(() => {
    const { gameScene } = (window as any).garlicGirl;
    gameScene.enter(gameScene.level.main, gameScene.returnPoint);
  });
  expect(await visible()).toBe(false);
});

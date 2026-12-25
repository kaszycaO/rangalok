import { expect as baseExpect, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;
const CHECKPOINT = 'between';
const line = (text: string, speaker: string) => ({ speaker, text });
const answer = { choice: 'c', character: 'dadi', options: [{ id: 'kind', text: 'Miło.', sentiment: 1, reply: [] }, { id: 'rude', text: 'Źle.', sentiment: -1, reply: [] }] };
const story = {
  characters: {
    lomdi: { name: 'Lomdi' }, dadi: { name: 'Dadi', relation: 2 }, wolodia: { name: 'Wołodia', relation: 2 },
    izabela: { name: 'Rani Izabela' }, vladimir: { name: 'Vladimir' }, bechehra: { name: 'Bechehra' },
  },
  tutorials: {},
  scenes: {
    first: { title: 'Pierwsza', steps: [line('Dość!', 'izabela'), { stage: 'flee', actor: 'izabela' }, { stage: 'appear', actor: 'wolodia' }, { stage: 'appear', actor: 'vladimir' }] },
    second: { title: 'Druga', steps: [{ stage: 'burst', actor: 'vladimir' }, { stage: 'regain' }, line('To moje.', 'lomdi')] },
    grand: { title: 'Wielkie', steps: [{ stage: 'holi', grand: true }, { stage: 'dance', grand: true }, { stage: 'glimpse', actor: 'bechehra' }, line('Wielkie Holi!', 'dadi')] },
    modest: { title: 'Małe', steps: [{ stage: 'holi' }, line('Małe Holi.', 'dadi')] },
    meet: { title: 'Spotkanie', steps: [answer] },
  },
  boss: {
    phases: [
      { character: 'izabela', lines: ['Na wczoraj!'], breath: 'Zapach!', scenes: ['first'] },
      { character: 'vladimir', lines: ['Uśmiech!'], breath: 'Apsik!', scenes: ['second'] },
    ],
    finale: { grand: 'grand', modest: 'modest', friends: 1 },
  },
};

async function open(page: Page, save: object = {}): Promise<void> {
  const terrain = Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(40));
  const objects = [
    { id: 'start', type: 'start', x: 40, y: FLOOR },
    { id: CHECKPOINT, type: 'checkpoint', x: 240, y: FLOOR },
    { id: 'g', type: 'garlic', x: 260, y: FLOOR },
    { id: 'boss', type: 'boss', x: 540, y: FLOOR, checkpointId: CHECKPOINT },
  ];
  const level = { formatVersion: 1, id: 'one', name: 'One', hiddenRooms: [], main: { id: 'main', name: 'Main', terrain, objects } };
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: story }));
  await page.route('**/levels/chapters.json', (route) => route.fulfill({ json: { chapters: [{ id: 'r', name: 'R', levels: ['one'] }] } }));
  await page.route('**/levels/one.json', (route) => route.fulfill({ json: level }));
  const data = { version: 1, mode: 'easy', levelId: 'one', checkpointId: null, lives: 3, brushes: 0, hasGarlic: false, collected: {}, completed: [], scenes: [], choices: {}, ...save };
  await page.addInitScript((text) => {
    if (!localStorage.getItem('garlic-girl:save')) localStorage.setItem('garlic-girl:save', text);
  }, JSON.stringify(data));
  await page.goto('/');
  await page.locator('#screen').getByRole('button', { name: 'Kontynuuj' }).tap();
  await expect.poll(async () => (await state(page).catch(() => null))?.onGround).toBe(true);
}

const state = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState);
const saved = (page: Page): Promise<any> => page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save') ?? 'null'));
const place = (page: Page, x: number) => page.evaluate(([px, py]) => (window as any).garlicGirl.gameScene.heroine.respawn(px, py), [x, FLOOR] as const);
const dialogue = (page: Page) => page.locator('#dialogue');
/** Nothing hurts her. */
const protect = (page: Page) => page.evaluate(() => ((window as any).garlicGirl.gameScene.session.hit = () => 'ignored'));

async function enterArena(page: Page): Promise<void> {
  await place(page, 240);
  await expect.poll(async () => (await state(page)).boss.fighting).toBe(true);
}

/** Jumps on the boss until it has only the given number of hits left. */
async function fight(page: Page, left = 0): Promise<void> {
  await expect(async () => {
    const hitsLeft = await page.evaluate((floor) => {
      const { gameScene } = (window as any).garlicGirl;
      const { boss } = gameScene.world;
      if (boss.fighting && boss.move === 'rest') gameScene.heroine.respawn(boss.x, floor - 80);
      return gameScene.heroineState.boss.hitsLeft;
    }, FLOOR);
    expect(hitsLeft).toBeLessThanOrEqual(left);
  }).toPass({ timeout: 90_000, intervals: [250] });
}

/** Taps through scenes until the condition holds. */
async function watch(page: Page, done: () => Promise<boolean>): Promise<void> {
  await expect(async () => {
    if (await done()) return;
    if (await dialogue(page).isVisible()) await page.touchscreen.tap(page.viewportSize()!.width / 2, 100);
    throw new Error('Not yet');
  }).toPass({ timeout: 40_000, intervals: [300] });
}

test('both phases, the checkpoint between them and the end', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  await open(page, { scenes: ['meet'], choices: { c: 'kind' } });
  await expect(page.locator('#boss')).toBeHidden();
  await enterArena(page);
  await protect(page);
  await expect(page.locator('#boss')).toContainText('Rani Izabela');
  await fight(page, 4);
  await expect(page.locator('#boss i.full')).toHaveCount(4);
  // Walking over the checkpoint must not reach it.
  expect((await saved(page)).checkpointId).toBeNull();
  await fight(page);
  await watch(page, async () => (await state(page)).boss?.id === 'vladimir');
  expect((await saved(page)).checkpointId).toBe(CHECKPOINT);
  await expect(page.locator('#boss')).toContainText('Vladimir');
  await fight(page);
  await watch(page, async () => ((await dialogue(page).textContent()) ?? '').includes('Wielkie Holi!'));
  await watch(page, () => page.locator('#screen[data-screen="finish"]').isVisible());
  await expect(page.locator('#screen')).toContainText('Rozdział ukończony!');
  await expect(page.locator('#boss')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a game resumed between the phases begins with the second, and the boss scenes play again', async ({ page }) => {
  test.setTimeout(150_000);
  await open(page, { checkpointId: CHECKPOINT, scenes: ['first', 'second', 'modest'], choices: { c: 'rude' } });
  await enterArena(page);
  await protect(page);
  await expect(page.locator('#boss')).toContainText('Vladimir');
  await fight(page);
  // Scenes of a boss come back every time; the first phase's is not played, she began with the second.
  // Written down in the page: a short line can end between a look from here and the tap.
  await page.evaluate(() => {
    const said: string[] = ((window as any).said = []);
    new MutationObserver(() => said.push(document.querySelector('#dialogue')?.textContent ?? '')).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  await watch(page, () => page.locator('#screen[data-screen="finish"]').isVisible());
  const said = await page.evaluate(() => (window as any).said as string[]);
  expect(said.some((text) => text.includes('To moje.'))).toBe(true);
  expect(said.some((text) => text.includes('Małe Holi.'))).toBe(true);
  expect(said.some((text) => text.includes('Dość!'))).toBe(false);
});

test('garlic of the arena comes back, and there is no way out during the fight', async ({ page }) => {
  await open(page);
  await enterArena(page);
  await protect(page);
  await place(page, 260);
  await expect.poll(async () => (await state(page)).hasGarlic).toBe(true);
  await place(page, 400);
  await page.evaluate(() => ((window as any).garlicGirl.gameScene.session.data.hasGarlic = false));
  await page.evaluate(() => (window as any).garlicGirl.gameScene.controls.setDirection('test', -1));
  await page.waitForTimeout(3000);
  expect((await state(page)).x).toBeGreaterThan(220);
  await page.evaluate(() => (window as any).garlicGirl.gameScene.controls.setDirection('test', 0));
  await place(page, 260);
  await expect.poll(async () => (await state(page)).hasGarlic, { timeout: 15_000 }).toBe(true);
});

test('a camera flash dazes only when she looks at it', async ({ page }) => {
  await open(page, { checkpointId: CHECKPOINT });
  await enterArena(page);
  await protect(page);
  const flash = (left: boolean) =>
    page.evaluate((flip) => {
      const { gameScene } = (window as any).garlicGirl;
      gameScene.heroine.setFlipX(flip);
      gameScene.fight.onFlash(gameScene.world.boss);
    }, left);
  await flash(true);
  expect((await state(page)).stunned).toBe(false);
  await flash(false);
  expect((await state(page)).stunned).toBe(true);
  await expect.poll(async () => (await state(page)).stunned).toBe(false);
});

test('a death in the fight begins the phase again', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  await enterArena(page);
  await page.evaluate(() => (window as any).garlicGirl.gameScene.strike((window as any).garlicGirl.gameScene.world.boss, false));
  expect((await state(page)).boss.hitsLeft).toBe(4);
  // She stands still, so something hits her.
  await expect.poll(async () => (await state(page)).lives, { timeout: 60_000 }).toBe(2);
  await expect.poll(async () => (await state(page)).boss.hitsLeft).toBe(5);
  await expect.poll(async () => (await state(page)).x).toBeLessThan(100);
});

test('a hit is answered with a burst that hurts only nearby', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  await enterArena(page);
  await page.evaluate(() => {
    const { gameScene } = (window as any).garlicGirl;
    gameScene.session.data.hasGarlic = true;
    gameScene.strike(gameScene.world.boss, false);
  });
  // Far away: nothing happens.
  await page.waitForFunction(() => (window as any).garlicGirl.gameScene.world.boss.move === 'escape');
  expect((await state(page)).hasGarlic).toBe(true);
  await expect.poll(async () => (await state(page)).boss.move).not.toMatch(/burst|escape|hurt/);
  await page.evaluate((floor) => {
    const { gameScene } = (window as any).garlicGirl;
    const { boss } = gameScene.world;
    gameScene.strike(boss, false);
    gameScene.heroine.respawn(boss.x - 40, floor);
  }, FLOOR);
  expect((await state(page)).hasGarlic).toBe(true);
  await expect.poll(async () => (await state(page)).hasGarlic).toBe(false);
  expect((await state(page)).lives).toBe(3);
});

test('three helpers come at once', async ({ page }) => {
  await open(page);
  await enterArena(page);
  await protect(page);
  await page.evaluate(() => (window as any).garlicGirl.gameScene.fight.onSummon((window as any).garlicGirl.gameScene.world.boss));
  expect((await state(page)).enemies.filter(({ type }: any) => type === 'vampling')).toHaveLength(3);
});

test('a thrown joke is told in a small Dymek above the boss, not written on the paper', async ({ page }) => {
  await open(page, { scenes: ['meet'], choices: { c: 'kind' } });
  await protect(page);
  await enterArena(page);
  // As Ruti throws: the joke is one of the lines of her phase.
  // Every small Dymek shown, however short: a slow test browser may miss it between two looks.
  await page.evaluate(() => {
    const shown: string[] = ((window as any).shown = []);
    new MutationObserver(() => {
      for (const line of document.querySelectorAll<HTMLElement>('#lines .line')) if (!line.hidden && !shown.includes(line.textContent!)) shown.push(line.textContent!);
    }).observe(document.getElementById('lines')!, { childList: true, attributes: true, subtree: true });
    const { gameScene } = (window as any).garlicGirl;
    const { boss } = gameScene.world;
    Object.defineProperty(boss, 'bossId', { value: 'ruti' });
    gameScene.fight.onThrow(boss);
  });
  await expect.poll(() => page.evaluate(() => (window as any).shown)).toEqual(['Na wczoraj!']);
});

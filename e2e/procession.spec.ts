import { expect as baseExpect, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 15_000 });
const FLOOR = 192;
/** Half the width of the heroine's body. */
const HALF_BODY = 6;
const PROCESSION = { choice: 'procession-start', ahead: 'ahead', scene: 'R2-2-02', time: 3, wreaths: 1 };

/** A flat procession: two stops 12 tiles apart, four residents and a hook; the choice scene waits far behind. */
async function play(page: Page, extra: object[] = []): Promise<void> {
  const terrain = Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(80));
  const level = {
    formatVersion: 1,
    id: 'e2e',
    name: 'E2E',
    procession: PROCESSION,
    main: {
      id: 'main',
      name: 'Main',
      terrain,
      objects: [
        { id: 'start', type: 'start', x: 120, y: FLOOR },
        { id: 'ask', type: 'trigger', x: 1200, y: FLOOR, sceneId: PROCESSION.scene },
        ...[40, 56, 72, 88].map((x, index) => ({ id: `m${index}`, type: 'marcher', x, y: FLOOR })),
        { id: 's1', type: 'stop', x: 104, y: FLOOR },
        { id: 'hook', type: 'hook', x: 160, y: FLOOR },
        { id: 's2', type: 'stop', x: 296, y: FLOOR },
        { id: 'finish', type: 'finish', x: 400, y: FLOOR },
        ...extra,
      ],
    },
    hiddenRooms: [],
  };
  await page.route('**/levels/e2e.json', (route) => route.fulfill({ json: level }));
  await page.goto('/?level=e2e');
  await expect.poll(async () => (await state(page).catch(() => null))?.onGround).toBe(true);
}

const state = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState);
const procession = async (page: Page): Promise<any> => (await state(page)).procession;
/** As if the scene had been played and answered. */
const choose = (page: Page, option: string) =>
  page.evaluate(([choice, id, scene]) => {
    const { session } = (window as any).garlicGirl.gameScene;
    session.data.choices[choice!] = id;
    session.markPlayed(scene);
  }, [PROCESSION.choice, option, PROCESSION.scene] as const);
const place = (page: Page, x: number) => page.evaluate((px) => (window as any).garlicGirl.gameScene.heroine.respawn(px, 192), x);

test('walking together, the procession marches to its last stop, which opens the finish', async ({ page }) => {
  await play(page);
  expect((await procession(page)).phase).toBe('waiting');
  // The finish waits for the procession.
  await place(page, 400);
  await expect(page.locator('#toast')).toHaveText('Najpierw musi tu dojść pochód.');
  await place(page, 200);
  await choose(page, 'together');
  await expect.poll(async () => (await procession(page)).phase).toBe('march');
  await expect.poll(async () => (await procession(page)).phase, { timeout: 12_000 }).toBe('done');
  expect((await state(page)).checkpointId).toBe('s2');
  expect((await procession(page)).arrived).toBe(4);
  // Nobody was drained on the whole way; a test earns nothing, so the feat is caught on its way.
  await page.evaluate(() => {
    const { app } = (window as any).garlicGirl.gameScene;
    const feats: string[] = ((window as any).feats = []);
    app.onFeat = (feat: string) => feats.push(feat);
  });
  await place(page, 400);
  await expect.poll(() => page.evaluate(() => (window as any).feats)).toEqual(['nobodyLeft']);
});

test('going ahead gives Zapas czasu and a wreath to hang on a hook, which stops the wave by it for good', async ({ page }) => {
  await play(page, [{ id: 'w', type: 'wave', x: 168, y: FLOOR, enemy: 'vampling', count: 2, delay: 0.5, every: 0.5 }]);
  await choose(page, 'ahead');
  await expect.poll(async () => (await procession(page)).phase).toBe('prep');
  await expect(page.locator('[data-hud="time"]')).toBeVisible();
  expect((await procession(page)).wreaths).toBe(1);
  await place(page, 160);
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await procession(page)).wreaths).toBe(0);
  // The bell, and off they go.
  await expect.poll(async () => (await procession(page)).phase).toBe('march');
  await expect(page.locator('[data-hud="time"]')).toBeHidden();
  await page.waitForTimeout(1500);
  expect((await state(page)).enemies).toEqual([]);
});

test('vampires bite members, and with half of them drained it falls apart', async ({ page }) => {
  await play(page, [
    { id: 'v1', type: 'vampling', x: 56, y: FLOOR },
    { id: 'v2', type: 'vampling', x: 88, y: FLOOR },
  ]);
  await place(page, 250);
  await expect.poll(async () => (await procession(page)).arrived, { timeout: 8000 }).toBeLessThan(4);
  // Falling apart begins it anew: everyone stands again.
  await expect.poll(async () => (await procession(page))?.arrived, { timeout: 12_000 }).toBe(4);
});

test('an arena stays shut until the procession has reached its last stop', async ({ page }) => {
  await play(page, [{ id: 'arena', type: 'arena', x: 1000, y: FLOOR, characterId: 'trytytka', width: 20, hits: 3, attacks: ['scream'], masked: true, introScene: '', fleeScene: 'R2-2-05' }]);
  const fighting = () => page.evaluate(() => (window as any).garlicGirl.gameScene.world.arenas[0]?.boss.fighting ?? false);
  const heroineX = async () => (await state(page)).x as number;
  await place(page, 600);
  await page.keyboard.down('ArrowRight');
  await expect(page.locator('#bubble')).toHaveText('Najpierw pochód. Poczekam, aż dojdą.');
  await page.waitForTimeout(400);
  const edge = await page.evaluate(() => (window as any).garlicGirl.gameScene.world.arenas[0].boss.arena.left);
  // Her whole body stays outside, however long a frame takes.
  expect(await heroineX()).toBeLessThanOrEqual(edge - HALF_BODY + 0.01);
  await page.keyboard.up('ArrowRight');
  expect(await fighting()).toBe(false);
  // Arrived: the way is open and the fight begins.
  await place(page, 200);
  await choose(page, 'together');
  await expect.poll(async () => (await procession(page)).phase, { timeout: 12_000 }).toBe('done');
  await place(page, 900);
  await expect.poll(fighting, { timeout: 8000 }).toBe(true);
});

test('one screen ahead of the marching procession she stops and says she has to wait, but not when left behind', async ({ page }) => {
  await play(page);
  const bubble = page.locator('#bubble');
  // During the wait for the choice nothing holds her.
  await place(page, 1100);
  await page.waitForTimeout(300);
  await expect(bubble).toBeHidden();
  await choose(page, 'together');
  await expect(bubble).toHaveText('Muszę poczekać na pochód.');
  const { x, procession: { head } } = await state(page);
  const width = await page.evaluate(() => (window as any).garlicGirl.gameScene.view.width);
  expect(x).toBeLessThanOrEqual(head + width + 1);
  // Behind the last member there is an edge too, without a word.
  await place(page, 200);
  await expect(bubble).toBeHidden();
  await page.evaluate(() => ((window as any).garlicGirl.gameScene.procession.limits = () => ({ left: 150, right: null })));
  await place(page, 130);
  await expect.poll(async () => (await state(page)).x).toBeGreaterThanOrEqual(150);
  await expect(bubble).toBeHidden();
});

test('a member marked as coloured walks in its colours, the others as they are', async ({ page }) => {
  await play(page, [
    { id: 'p', type: 'marcher', x: 24, y: FLOOR, characterId: 'pianisty', untargetable: true, colored: true },
    { id: 'b', type: 'marcher', x: 8, y: FLOOR, characterId: 'pianisty', untargetable: true },
  ]);
  const looks = await page.evaluate(() =>
    Object.fromEntries((window as any).garlicGirl.gameScene.procession.members.map(({ object, sprite }: any) => [object.id, sprite.texture.key])),
  );
  expect(looks.p).toBe('npc-pianisty-color');
  expect(looks.b).toBe('npc-pianisty');
});

test('Pianisty chats with a vampire by him, in a small Dymek above his head', async ({ page }) => {
  // At the head of the procession, by the first stop.
  await play(page, [{ id: 'p', type: 'marcher', x: 100, y: FLOOR, characterId: 'pianisty', untargetable: true }]);
  await place(page, 600);
  // Every small Dymek shown, however short: a slow test browser may miss it between two looks.
  await page.evaluate(() => {
    const shown: string[] = ((window as any).shown = []);
    new MutationObserver(() => {
      for (const line of document.querySelectorAll<HTMLElement>('#lines .line')) if (!line.hidden && !shown.includes(line.textContent!)) shown.push(line.textContent!);
    }).observe(document.getElementById('lines')!, { childList: true, attributes: true, subtree: true });
  });
  await page.evaluate((floor) => (window as any).garlicGirl.gameScene.world.spawnEnemy('vampling', 112, floor), FLOOR);
  await expect.poll(() => page.evaluate(() => (window as any).shown)).toEqual([expect.stringMatching(/Stradami|kolumnad/)]);
});

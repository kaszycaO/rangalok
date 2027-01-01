import { expect as baseExpect, fromMenu, startNewGame, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;

const level = (id: string) => ({
  formatVersion: 1,
  id,
  name: id,
  main: {
    id: 'main',
    name: 'Main',
    terrain: Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(60)),
    objects: [
      { id: 'start', type: 'start', x: 40, y: FLOOR },
      { id: 'finish', type: 'finish', x: 920, y: FLOOR },
      { id: 'c1', type: 'checkpoint', x: 296, y: FLOOR },
    ],
  },
  hiddenRooms: [],
});

const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const heroine = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState).catch(() => null);
const place = (page: Page, x: number) => page.evaluate(([px, py]) => (window as any).garlicGirl.gameScene.heroine.respawn(px, py), [x, FLOOR] as const);
const onLevel = (page: Page) => expect.poll(async () => (await heroine(page))?.onGround).toBe(true);

test('the story is played without the server; only Multiplayer needs it', async ({ page, context }) => {
  await page.route('**/levels/chapters.json', (route) => route.fulfill({ json: { chapters: [{ id: 'r1', name: 'R1', levels: ['one', 'two'] }] } }));
  for (const id of ['one', 'two']) await page.route(`**/levels/${id}.json`, (route) => route.fulfill({ json: level(id) }));
  page.on('pageerror', (error) => expect(error.message).toBe(''));
  await page.goto('/');
  await expect(screen(page, 'menu')).toBeVisible();

  // The server is gone: the accounts with the save, and the matches.
  await context.route('**/api/**', (route) => route.abort());
  await context.routeWebSocket('**/api/match', (socket) => socket.close());

  await startNewGame(page);
  await onLevel(page);
  await place(page, 296);
  await expect(page.locator('#toast')).toHaveText('Checkpoint!');
  await place(page, 920);
  await expect(screen(page, 'finish')).toBeVisible();
  await screen(page, 'finish').getByRole('button', { name: 'Następny poziom' }).tap();
  await onLevel(page);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save')!).levelId)).toBe('two');

  await page.locator('#pause').tap();
  await page.locator('#screen').getByRole('button', { name: 'Menu' }).tap();
  await expect(screen(page, 'menu')).toBeVisible();
  await fromMenu(page, 'Multiplayer');
  await expect(page.locator('#screen')).toContainText('Brak połączenia z serwerem meczów. Próbuję dalej…');
});

import { expect as baseExpect, startNewGame, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 15_000 });
const FLOOR = 192;
const shot = (page: Page, name: string) => (process.env['SHOTS'] ? page.screenshot({ path: `${process.env['SHOTS']}/${name}.png` }) : undefined);
const story = {
  characters: {
    lomdi: { name: 'Lomdi' },
    trytytka: { name: 'Trytytka', relation: 1, alias: { name: 'Zamaskowana Wampirzyca', until: 'never' }, looks: [{ look: 'mask', after: 'intro' }, { look: 'tangled' }] },
  },
  tutorials: {},
  scenes: {
    never: { title: 'Nigdy', steps: [{ narration: '…' }] },
    intro: { title: 'Wejście', steps: [{ speaker: 'trytytka', text: 'Mam cię zatrzymać.' }] },
    flee: {
      title: 'Ucieczka',
      steps: [
        { speaker: 'trytytka', text: 'Zabierz go!' },
        { stage: 'tangle', actor: 'trytytka', look: 'tangled' },
        { speaker: 'trytytka', text: 'Zdejmij to ze mnie!' },
        { speaker: 'lomdi', text: 'Kosma uwielbia włosy, zwłaszcza kręcone!' },
        { stage: 'flee', actor: 'trytytka' },
      ],
    },
  },
};

async function open(page: Page, extra: object[]): Promise<void> {
  const terrain = Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(60));
  const objects = [{ id: 'start', type: 'start', x: 100, y: FLOOR }, { id: 'finish', type: 'finish', x: 940, y: FLOOR }, ...extra];
  const level = { formatVersion: 1, id: 'one', name: 'One', theme: 'interior', cats: true, hiddenRooms: [], main: { id: 'main', name: 'Main', terrain, objects } };
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: story }));
  await page.route('**/levels/chapters.json', (route) => route.fulfill({ json: { chapters: [{ id: 'r', name: 'R', levels: ['one'] }] } }));
  await page.route('**/levels/one.json', (route) => route.fulfill({ json: level }));
  await page.goto('/');
  await startNewGame(page);
  await expect.poll(async () => (await state(page))?.onGround).toBe(true);
}
const state = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState).catch(() => null);
const cat = async (page: Page, id: string) => (await state(page)).cats.find((one: any) => one.id === id);
const walkTo = (page: Page, x: number) =>
  page.evaluate((to) => (window as any).garlicGirl.gameScene.heroine.setPosition(to, (window as any).garlicGirl.gameScene.heroine.y), x);

test('Kosma and Roma walk behind her and take a vampling on their own', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  await open(page, [{ id: 'v', type: 'vampling', x: 330, y: FLOOR }, { id: 'g', type: 'guardVampire', x: 420, y: FLOOR }]);
  await page.keyboard.down('ArrowRight');
  await expect.poll(async () => (await state(page)).x).toBeGreaterThan(200);
  await shot(page, 'cats-run');
  await page.keyboard.up('ArrowRight');
  await expect.poll(async () => (await cat(page, 'kosma')).x).toBeGreaterThan(150);
  await expect.poll(async () => (await state(page)).enemies.map(({ type }: any) => type)).toEqual(['guardVampire']);
  await shot(page, 'cats-fight');
  expect(errors).toEqual([]);
});

test('catnip takes them away from the fight, and Kosma has his furies', async ({ page }) => {
  // Every draw comes out low: the catnip is there.
  await page.addInitScript(() => (Math.random = () => 0.1));
  await open(page, [{ id: 'nip', type: 'catnip', x: 200, y: FLOOR }]);
  await expect.poll(async () => (await cat(page, 'roma')).mood).toBe('rolling');
  await shot(page, 'cats-catnip');
  await expect(page.getByText('No pięknie. Kocimiętka.')).toBeVisible();
  expect((await cat(page, 'kosma')).dull).toBe(true);
  // Sooner than on his own; that he has it by himself is tested in cat.test.ts.
  await page.evaluate(() => { const { brain } = (window as any).garlicGirl.gameScene.cats.cat('kosma'); brain.dullLeft = 0; brain.furyIn = 0; });
  await expect.poll(async () => (await cat(page, 'kosma')).mood).toBe('fury');
  await expect(page.getByText('Kosma!', { exact: true })).toBeVisible();
  await shot(page, 'cats-fury');
  await expect.poll(async () => (await cat(page, 'kosma')).mood, { timeout: 20_000 }).toBe('follow');
});

test('Kosma tangles himself in her hair and is back once she has fled', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  await open(page, [{ id: 'arena', type: 'arena', x: 400, y: FLOOR, characterId: 'trytytka', width: 20, hits: 3, attacks: ['scream'], masked: true, introScene: 'intro', fleeScene: 'flee' }]);
  const dialogue = page.locator('#dialogue');
  const next = () => page.touchscreen.tap(page.viewportSize()!.width / 2, 100);
  await walkTo(page, 300);
  await expect(dialogue).toContainText('Mam cię zatrzymać.');
  await expect(async () => { await next(); await expect(dialogue).toBeHidden({ timeout: 500 }); }).toPass();
  // Beaten at once: the fight itself is tested in arena.spec.ts.
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.world.arenas[0].boss.fighting)).toBe(true);
  await page.evaluate(() => { (window as any).garlicGirl.gameScene.world.arenas[0].boss.hitsLeft = 1; });
  await expect(dialogue).toContainText('Zabierz go!');
  await expect(async () => { await next(); await expect(dialogue).toContainText('Zdejmij to ze mnie!', { timeout: 3000 }); }).toPass();
  expect((await cat(page, 'kosma')).held).toBe(true);
  expect(await page.evaluate(() => (window as any).garlicGirl.gameScene.world.arenas[0].boss.texture.key)).toBe('boss-trytytka-tangled');
  // Portraits are drawn into data URLs; without the graphic she would fall back to her plain one.
  await expect(page.locator('#dialogue img[data-shown="trytytka tangled"]')).toBeVisible();
  expect(await page.evaluate(() => (window as any).garlicGirl.gameScene.textures.exists('portrait-trytytka-tangled'))).toBe(true);
  await shot(page, 'cats-tangled');
  await expect(async () => { await next(); await expect(dialogue).toBeHidden({ timeout: 2500 }); }).toPass();
  await expect.poll(async () => await cat(page, 'kosma')).toMatchObject({ held: false, mood: 'follow' });
  expect(errors).toEqual([]);
});

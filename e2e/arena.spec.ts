import { expect as baseExpect, startNewGame, test, type Page } from './fixtures';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;
const said = (text: string) => ({ speaker: 'trytytka', text });
const story = {
  characters: {
    lomdi: { name: 'Lomdi' },
    trytytka: { name: 'Trytytka', relation: 1, alias: { name: 'Zamaskowana Wampirzyca', until: 'flee' } },
  },
  tutorials: {},
  scenes: {
    intro: { title: 'Wejście', steps: [said('Mam cię zatrzymać.')] },
    flee: {
      title: 'Ucieczka',
      steps: [
        said('Dość!'),
        { choice: 't', character: 'trytytka', options: [{ id: 'kind', text: 'Nie chcę walczyć.', sentiment: 1, reply: [] }, { id: 'cold', text: 'Uciekaj.', sentiment: -1, reply: [] }] },
        { stage: 'flee', actor: 'trytytka' },
      ],
    },
  },
};

async function open(page: Page, played: object = story): Promise<void> {
  const terrain = Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(40));
  const objects = [
    { id: 'start', type: 'start', x: 40, y: FLOOR },
    { id: 'cp', type: 'checkpoint', x: 120, y: FLOOR },
    { id: 'finish', type: 'finish', x: 620, y: FLOOR },
    { id: 'arena', type: 'arena', x: 400, y: FLOOR, characterId: 'trytytka', width: 20, hits: 3, attacks: ['scream', 'brushes'], masked: true, introScene: 'intro', fleeScene: 'flee' },
  ];
  const level = { formatVersion: 1, id: 'one', name: 'One', hiddenRooms: [], main: { id: 'main', name: 'Main', terrain, objects } };
  await page.route('**/story/chapter-2.json', (route) => route.fulfill({ json: { characters: {}, tutorials: {}, scenes: {} } }));
  await page.route('**/story/chapter-1.json', (route) => route.fulfill({ json: played }));
  await page.route('**/levels/chapters.json', (route) => route.fulfill({ json: { chapters: [{ id: 'r', name: 'R', levels: ['one'] }] } }));
  await page.route('**/levels/one.json', (route) => route.fulfill({ json: level }));
  await page.goto('/');
  await startNewGame(page);
  await expect.poll(async () => (await page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState).catch(() => null))?.onGround).toBe(true);
}

/** The mini-boss, her walls and what else is drawn. */
const arena = (page: Page): Promise<any> =>
  page.evaluate(() => {
    const { gameScene } = (window as any).garlicGirl;
    const { world } = gameScene;
    const boss = world.arenas[0]?.boss;
    const walls = [...world.walls.values()].flat();
    const textures = gameScene.children.list.filter((child: any) => child.visible && child.texture).map((child: any) => child.texture.key);
    return {
      left: world.arenas.length,
      visible: boss?.visible ?? false,
      texture: boss?.texture.key,
      x: boss?.x,
      fighting: boss?.fighting ?? false,
      walls: walls.length,
      standing: walls.filter((wall: any) => wall.active && wall.y > 0).length,
      marks: textures.filter((key: string) => key === 'mark').length,
      greyBlocks: textures.filter((key: string) => key === 'grey-block').length,
    };
  });
const dialogue = (page: Page) => page.locator('#dialogue');
const tapOn = (page: Page) => page.touchscreen.tap(page.viewportSize()!.width / 2, 100);

test('she waits in her mask, walls fall as Lomdi comes near, and she runs away with the choice', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', ({ message }) => errors.push(message));
  await open(page);

  // She stands there before the fight, in her mask, with nothing to talk to.
  const before = await arena(page);
  expect(before).toMatchObject({ left: 1, visible: true, texture: 'boss-trytytka-mask', x: 400, fighting: false, walls: 0, marks: 0 });

  // Coming near: two walls of grey blocks fall from the sky, then her scene.
  await page.evaluate(([x, y]) => (window as any).garlicGirl.gameScene.heroine.respawn(x, y), [280, FLOOR] as const);
  await expect.poll(async () => (await arena(page)).walls).toBe(2 * (FLOOR / 16));
  await expect(dialogue(page)).toContainText('Mam cię zatrzymać.');
  await expect(dialogue(page)).toContainText('Zamaskowana Wampirzyca');
  expect((await arena(page)).standing).toBe(2 * (FLOOR / 16));

  // No way through the wall during the fight.
  await expect(async () => {
    if (await dialogue(page).isVisible()) await tapOn(page);
    expect((await arena(page)).fighting).toBe(true);
  }).toPass({ timeout: 20_000, intervals: [300] });
  await page.evaluate(() => ((window as any).garlicGirl.gameScene.session.hit = () => 'ignored'));
  await page.evaluate(([x, y]) => (window as any).garlicGirl.gameScene.heroine.respawn(x, y), [600, FLOOR] as const);
  await expect.poll(async () => (await page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState)).x).toBeLessThanOrEqual(560);

  // Hits until she runs away; the choice is in her escape.
  await expect(async () => {
    const choosing = await dialogue(page).getByRole('button', { name: 'Nie chcę walczyć.' }).isVisible();
    if (choosing) return;
    if (await dialogue(page).isVisible()) await tapOn(page);
    await page.evaluate(() => {
      const boss = (window as any).garlicGirl.gameScene.world.arenas[0]?.boss;
      if (boss?.fighting) boss.strike('stomp', boss.x);
    });
    throw new Error('Not yet');
  }).toPass({ timeout: 60_000, intervals: [400] });
  await dialogue(page).getByRole('button', { name: 'Nie chcę walczyć.' }).tap();
  await expect(async () => {
    if (await dialogue(page).isVisible()) await tapOn(page);
    expect(await dialogue(page).isVisible()).toBe(false);
  }).toPass({ timeout: 20_000, intervals: [300] });

  // The arena is gone and its walls crumble.
  await expect.poll(async () => (await arena(page)).left).toBe(0);
  await expect.poll(async () => (await arena(page)).greyBlocks).toBe(0);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save') ?? 'null'));
  expect(save.choices).toMatchObject({ t: 'kind' });
  expect(errors).toEqual([]);
});

test('a fight played again names her as she was then: the mask comes off only later in the story', async ({ page }) => {
  // As in the chapter: the alias holds until a scene after this fight, which has already been seen in an earlier game.
  const later = {
    ...story,
    characters: { ...story.characters, trytytka: { ...story.characters.trytytka, alias: { name: 'Zamaskowana Wampirzyca', until: 'unmask' } } },
    chapters: [{ title: 'R', sections: [{ title: 'Jedna', scenes: ['intro', 'flee', 'unmask'] }] }],
    scenes: { ...story.scenes, unmask: { title: 'To ty', steps: [said('To ja.')] } },
  };
  await open(page, later);
  await page.evaluate(() => (window as any).garlicGirl.gameScene.session.data.scenes.push('unmask'));
  await page.evaluate(([x, y]) => (window as any).garlicGirl.gameScene.heroine.respawn(x, y), [280, FLOOR] as const);
  await expect(page.locator('#boss')).toBeVisible();
  await expect(page.locator('#boss b')).toHaveText('Zamaskowana Wampirzyca');
});

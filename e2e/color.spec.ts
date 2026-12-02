import { expect as baseExpect, test, type Page } from '@playwright/test';

const expect = baseExpect.configure({ timeout: 10_000 });
const FLOOR = 192;

async function play(page: Page): Promise<void> {
  const level = {
    formatVersion: 1,
    id: 'color',
    name: 'Color',
    heroineColor: 0,
    hiddenRooms: [],
    main: {
      id: 'main',
      name: 'Main',
      terrain: Array.from({ length: 16 }, (_, row) => (row >= 12 ? '#' : '.').repeat(60)),
      objects: [
        { id: 'start', type: 'start', x: 40, y: FLOOR },
        { id: 'finish', type: 'finish', x: 920, y: FLOOR },
        { id: 'm', type: 'vampireMother', x: 240, y: FLOOR },
      ],
    },
  };
  await page.route('**/levels/color.json', (route) => route.fulfill({ json: level }));
  await page.goto('/?level=color');
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl?.gameScene.heroineState?.onGround).catch(() => false)).toBe(true);
  await page.evaluate(() => void ((window as any).garlicGirl.gameScene.session.invulnerableLeft = 1e9));
}

/** The difference between the strongest and the weakest channel on the screen at a place in the level. */
const saturation = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) =>
      new Promise<number>((resolve) => {
        const { game, gameScene } = (window as any).garlicGirl;
        const { view } = gameScene;
        game.renderer.snapshotArea(Math.round(px! - view.scrollX), Math.round(py! - view.scrollY), 8, 8, (image: HTMLImageElement) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 8;
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          const { data } = context.getImageData(0, 0, 8, 8);
          let most = 0;
          for (let i = 0; i < data.length; i += 4) {
            const rgb = [data[i]!, data[i + 1]!, data[i + 2]!];
            most = Math.max(most, Math.max(...rgb) - Math.min(...rgb));
          }
          resolve(most);
        });
      }),
    [x, y],
  );

test('a vampire greys the world, its pigment brings the colour back', async ({ page }) => {
  await play(page);
  // Terrain below the mother and terrain out of her reach.
  await expect.poll(() => saturation(page, 240, FLOOR + 20)).toBeLessThan(6);
  expect(await saturation(page, 60, FLOOR + 20)).toBeGreaterThan(40);
  await page.evaluate(() => {
    const { world } = (window as any).garlicGirl.gameScene;
    for (const enemy of [...world.enemies]) world.defeat(enemy);
  });
  await expect.poll(() => saturation(page, 240, FLOOR + 20)).toBeGreaterThan(40);
  expect(await page.evaluate(() => (window as any).garlicGirl.gameScene.world.stains.length)).toBeGreaterThan(0);
});

test('the heroine starts without any colour', async ({ page }) => {
  await play(page);
  const colored = await page.evaluate(() => {
    const canvas = (window as any).garlicGirl.game.textures.get('heroine').getSourceImage() as HTMLCanvasElement;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 0 && (data[i] !== data[i + 1] || data[i] !== data[i + 2])) count++;
    return count;
  });
  expect(colored).toBe(0);
});

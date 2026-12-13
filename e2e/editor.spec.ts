import { expect, test, type Page } from './fixtures';
import { readFileSync } from 'node:fs';
import { validateDistrict } from '../src/district/validate';
import { validateLevel } from '../src/level/validate';
import { pngDataUrl } from '../tests/helpers/png';

const FLOOR = 15 * 16;
const level = (page: Page): Promise<any> => page.evaluate(() => (window as any).garlicEditor.editor.level);
const at = (page: Page, x: number, y: number): Promise<{ x: number; y: number }> =>
  page.evaluate(([px, py]) => (window as any).garlicEditor.view.toClient({ x: px, y: py }), [x, y] as const);
const click = async (page: Page, x: number, y: number, options = {}) => {
  const point = await at(page, x, y);
  await page.mouse.click(point.x, point.y, options);
};
const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  const a = await at(page, ...from);
  const b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
};
const tool = (page: Page, name: string) => page.locator('#tools, #palette').getByRole('button', { name, exact: true }).click();
const ofType = async (page: Page, type: string) => (await level(page)).main.objects.filter((object: any) => object.type === type);

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => expect(error.message).toBe(''));
  await page.goto('/editor/');
  await expect(page.locator('#problems')).toContainText('poprawna');
});

test('objects are placed, moved, nudged, removed and restored', async ({ page }) => {
  await tool(page, 'Pędzel');
  await click(page, 200, 150);
  expect(await ofType(page, 'brush')).toMatchObject([{ x: 200, y: 152 }]);
  await tool(page, 'Zaznacz');
  await drag(page, [200, 144], [264, 144]);
  expect(await ofType(page, 'brush')).toMatchObject([{ x: 264, y: 152 }]);
  await page.keyboard.press('ArrowRight');
  expect(await ofType(page, 'brush')).toMatchObject([{ x: 265 }]);
  await page.keyboard.press('Delete');
  expect(await ofType(page, 'brush')).toEqual([]);
  for (const x of [265, 264, 200]) {
    await page.keyboard.press('Control+z');
    expect(await ofType(page, 'brush')).toMatchObject([{ x }]);
  }
  await page.keyboard.press('Control+Shift+z');
  expect(await ofType(page, 'brush')).toMatchObject([{ x: 264 }]);
});

test('terrain is painted and erased in strokes and rectangles', async ({ page }) => {
  const solid = async (column: number, row: number) => (await level(page)).main.terrain[row][column] === '#';
  await tool(page, 'Maluj');
  await drag(page, [168, 104], [232, 104]);
  expect([await solid(10, 6), await solid(12, 6), await solid(14, 6), await solid(15, 6)]).toEqual([true, true, true, false]);
  await tool(page, 'Gumka');
  await drag(page, [168, 104], [184, 104]);
  expect([await solid(10, 6), await solid(12, 6)]).toEqual([false, true]);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  expect(await solid(12, 6)).toBe(false);
  await tool(page, 'Prostokąt');
  await drag(page, [400, 120], [344, 88]);
  expect([await solid(21, 5), await solid(25, 7), await solid(20, 5)]).toEqual([true, true, false]);
});

test('problems appear live and lead to the object', async ({ page }) => {
  await tool(page, 'Wampirek');
  await click(page, 200, 100);
  const problem = page.locator('#problems button.błąd');
  await expect(problem).toContainText('musi w całości stać');
  await tool(page, 'Zaznacz');
  await click(page, 400, 60);
  await problem.click();
  await expect(page.locator('#inspector')).toContainText('Wampirek');
  await page.getByLabel('Y', { exact: true }).fill(String(FLOOR));
  await page.getByLabel('Y', { exact: true }).press('Enter');
  await expect(page.locator('#problems')).toContainText('poprawna');
});

test('a hidden room is added and linked', async ({ page }) => {
  await tool(page, 'Portal');
  await click(page, 300, FLOOR);
  await page.getByRole('button', { name: '+ Pomieszczenie' }).click();
  await expect(page.locator('#palette').getByRole('button', { name: 'Checkpoint', exact: true })).toBeDisabled();
  await tool(page, 'Zaznacz');
  await click(page, 48, 11 * 16 - 20);
  await page.getByLabel('Prowadzi do').selectOption({ index: 1 });
  await expect(page.locator('#problems')).toContainText('poprawna');
  expect(validateLevel(await level(page)).errors).toEqual([]);
});

test('editing a field and pressing a button at once does both', async ({ page }) => {
  await page.getByRole('button', { name: '+ Pomieszczenie' }).click();
  await expect(page.locator('#inspector')).toContainText('Ukryte pomieszczenie');
  await page.getByLabel('Nazwa').first().fill('Piwnica');
  await page.locator('#tabs').getByRole('button', { name: 'Mapa główna' }).click();
  await expect(page.locator('#tabs').getByRole('button', { name: 'Mapa główna' })).toHaveAttribute('aria-pressed', 'true');
  expect((await level(page)).hiddenRooms[0].name).toBe('Piwnica');
});

test('a wrong id is refused', async ({ page }) => {
  const id = page.getByLabel('Id', { exact: true });
  await id.fill('../Zły');
  await id.press('Enter');
  await expect(id).toHaveValue('nowy-poziom');
  expect((await level(page)).id).toBe('nowy-poziom');
});

test('a marquee selects many, which move and copy together', async ({ page }) => {
  await tool(page, 'Pędzel');
  await click(page, 200, 96);
  await click(page, 240, 96);
  await tool(page, 'Zaznacz');
  await drag(page, [180, 70], [260, 110]);
  await expect(page.locator('#inspector')).toContainText('Zaznaczono: 2');
  await drag(page, [200, 88], [200, 120]);
  expect((await ofType(page, 'brush')).map((brush: any) => brush.y)).toEqual([128, 128]);
  await page.keyboard.press('Control+d');
  expect(await ofType(page, 'brush')).toHaveLength(4);
});

test('the draft survives a reload, and a damaged one is ignored', async ({ page }) => {
  await tool(page, 'Cebula');
  await click(page, 200, 96);
  await page.reload();
  expect(await ofType(page, 'onion')).toHaveLength(1);
  // Saving on leave would restore the good draft.
  await page.addInitScript(() => localStorage.setItem('garlic-girl:editor-draft', '{"formatVersion":1}'));
  await page.reload();
  await expect(page.locator('#problems')).toContainText('poprawna');
  expect(await ofType(page, 'onion')).toHaveLength(0);
});

test('export gives a file the game accepts, and it opens again', async ({ page }) => {
  await tool(page, 'Wampir');
  await click(page, 400, FLOOR);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export').click()]);
  expect(download.suggestedFilename()).toBe('nowy-poziom.json');
  const text = readFileSync(await download.path(), 'utf8');
  expect(validateLevel(JSON.parse(text)).errors).toEqual([]);
  await page.locator('#new').click();
  expect(await ofType(page, 'vampire')).toHaveLength(0);
  await page.locator('#file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect.poll(async () => (await ofType(page, 'vampire')).length).toBe(1);
  expect(await level(page)).toEqual(JSON.parse(text));
});

test('a wrong file changes nothing', async ({ page }) => {
  const before = await level(page);
  for (const text of ['{', '{"formatVersion":1,"id":"x"}']) {
    await page.locator('#file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.locator('#status')).toContainText('bad.json');
  }
  expect(await level(page)).toEqual(before);
});

test('levels of the game open in the editor without problems', async ({ page }) => {
  await page.locator('#library').selectOption('akademia');
  await expect(page.locator('#status')).toContainText('Otwarto akademia');
  await expect(page.locator('#problems')).toContainText('poprawna');
  expect((await level(page)).id).toBe('akademia');
});

test('testing plays the level without touching the save, and closes back', async ({ page, context }) => {
  await tool(page, 'Start');
  await click(page, 200, FLOOR);
  const [game] = await Promise.all([context.waitForEvent('page'), page.locator('#test').click()]);
  await expect
    .poll(() => game.evaluate(() => (window as any).garlicGirl.gameScene.heroineState?.x).catch(() => null))
    .toBe(200);
  expect(await game.evaluate(() => localStorage.getItem('garlic-girl:save'))).toBeNull();
  await game.locator('#pause').click();
  await Promise.all([game.waitForEvent('close'), game.getByRole('button', { name: 'Menu' }).click()]);
});

test('a building is painted behind the game with textures shared by every level', async ({ page, context }) => {
  const cell = async (column: number, row: number) => (await level(page)).main.backdrop?.[row][column];
  await tool(page, 'Tło');
  await tool(page, 'Tynk żółty');
  await tool(page, 'Prostokąt');
  await drag(page, [104, 104], [264, 232]);
  await page.locator('#palette').getByRole('button', { name: 'Okno', exact: true }).last().click();
  await drag(page, [136, 136], [152, 152]);
  const { textures, main } = await level(page);
  expect(textures).toEqual(['wall-plaster-yellow', 'window']);
  expect(main.terrain[8]).not.toContain('#');
  expect([await cell(6, 6), await cell(8, 8), await cell(5, 6)]).toEqual(['a', 'b', '.']);

  await page.keyboard.press('i');
  await click(page, 120, 120);
  await expect(page.locator('#chosen-texture')).toHaveText('Tynk żółty');
  await tool(page, 'Gumka');
  await click(page, 136, 136);
  expect(await cell(8, 8)).toBe('.');
  await expect(page.locator('#problems')).toContainText('poprawna');

  await tool(page, 'Teren');
  await page.locator('#palette').getByRole('button', { name: 'Marmur', exact: true }).click();
  await tool(page, 'Prostokąt');
  await drag(page, [344, 168], [376, 168]);
  const after = await level(page);
  expect([after.main.terrain[10][21], after.main.skin[10][21]]).toEqual(['#', 'c']);
  const [game] = await Promise.all([context.waitForEvent('page'), page.locator('#test').click()]);
  game.on('pageerror', (error) => expect(error.message).toBe(''));
  await expect.poll(() => game.evaluate(() => (window as any).garlicGirl.gameScene.heroineState?.onGround).catch(() => null)).toBe(true);
});

test('a level with errors says what is wrong and can be tested anyway', async ({ page, context }) => {
  await tool(page, 'Wampirek');
  await click(page, 200, 100);
  await page.locator('#test').click();
  const dialog = page.locator('#test-problems');
  await expect(dialog).toContainText('musi w całości stać');
  const [game] = await Promise.all([context.waitForEvent('page'), page.locator('#test-anyway').click()]);
  await expect.poll(() => game.evaluate(() => (window as any).garlicGirl.gameScene.heroineState?.onGround).catch(() => null)).toBe(true);
  await expect(dialog).toBeHidden();
});

test('dragging far outside the area stays fast and safe', async ({ page }) => {
  await tool(page, 'Prostokąt');
  await page.locator('#canvas').hover();
  for (let i = 0; i < 6; i++) await page.evaluate(() => (window as any).garlicEditor.view.zoomAt(0.5, 500, 400));
  await drag(page, [8, 8], [9000, 9000]);
  const { main } = await level(page);
  expect(main.terrain.every((row: string) => row === '#'.repeat(100))).toBe(true);
});

test('the tools stay at the top and the catalog finds characters and decors', async ({ page }) => {
  await expect(page.locator('#tools').getByRole('button', { name: 'Zaznacz', exact: true })).toBeVisible();
  await page.getByLabel('Szukaj w katalogu').fill('bez twarzy');
  await tool(page, 'Bechehra');
  await click(page, 300, FLOOR);
  expect(await ofType(page, 'npc')).toMatchObject([{ characterId: 'bechehra', x: 304, y: FLOOR }]);
  await expect(page.locator('#inspector')).toContainText('Rozmowa');
  await expect(page.locator('#inspector')).toContainText('Kiedy widoczna');
  await page.getByLabel('Szukaj w katalogu').fill('fontanna');
  await tool(page, 'Fontanna');
  await click(page, 400, 100);
  await page.getByLabel('Szukaj w katalogu').fill('zapiekanka');
  await tool(page, 'zapiekanka (ozdoba)');
  await click(page, 450, 100);
  expect((await ofType(page, 'decor')).map((decor: any) => decor.decorId)).toEqual(['fountain', 'zapiekanka']);
  await expect(page.locator('#problems')).toContainText('poprawna');
});

test('a framed picture takes an uploaded image, made small, and loses it again', async ({ page }) => {
  await page.getByLabel('Szukaj w katalogu').fill('grafiką');
  await tool(page, 'Obraz z grafiką');
  await click(page, 300, 100);
  const inspector = page.locator('#inspector');
  await inspector.getByLabel('Dłuższy bok').selectOption('24');
  await inspector.getByLabel('Wgraj grafikę').setInputFiles('public/assets/sprites/decor-babka-color.png');
  await expect.poll(async () => (await ofType(page, 'decor'))[0]?.image ?? '').toMatch(/^data:image\/png;base64,/);
  const size = await page.evaluate(async (url: string) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, (await ofType(page, 'decor'))[0].image);
  expect(size).toEqual([24, 21]);
  await expect(inspector.getByRole('img', { name: 'Wgrana grafika' })).toBeVisible();
  await expect(page.locator('#problems')).toContainText('poprawna');
  await inspector.getByRole('button', { name: 'Usuń grafikę' }).click();
  expect((await ofType(page, 'decor'))[0]).not.toHaveProperty('image');
});

test('the area grows on the left and its objects move with it', async ({ page }) => {
  const before = (await ofType(page, 'start'))[0].x;
  await page.locator('#inspector').getByRole('button', { name: '+ Lewo' }).click();
  const { main } = await level(page);
  expect(main.terrain[0]).toHaveLength(110);
  expect((await ofType(page, 'start'))[0].x).toBe(before + 160);
  await expect(page.locator('#problems')).not.toContainText('błąd');
});

test('a piece saved as an object is in the catalog after a reload and can be placed', async ({ page }) => {
  await tool(page, 'Prostokąt');
  await drag(page, [168, 104], [200, 104]);
  await tool(page, 'Pędzel');
  await click(page, 184, 88);
  await page.keyboard.press('o');
  await drag(page, [168, 72], [200, 104]);
  await page.getByLabel('Nazwa', { exact: true }).last().fill('Półka z pędzlem');
  await page.locator('#stamp-save').click();
  await page.reload();
  await tool(page, 'Półka z pędzlem');
  await click(page, 400, 100);
  const { main } = await level(page);
  expect(main.terrain[7].slice(24, 27)).toBe('###');
  expect(await ofType(page, 'brush')).toHaveLength(2);
});

test('a level is saved in the editor and opened again', async ({ page }) => {
  await tool(page, 'Cebula');
  await click(page, 200, 96);
  await expect(page.locator('#save-state')).toHaveText('Niezapisana');
  await page.keyboard.press('Control+s');
  await expect(page.locator('#save-state')).toContainText('Zapisano');
  await page.locator('#new').click();
  expect(await ofType(page, 'onion')).toHaveLength(0);
  await page.locator('#saved').click();
  await page.locator('#saved-list').getByRole('button', { name: 'Otwórz' }).click();
  expect(await ofType(page, 'onion')).toHaveLength(1);
  await expect(page.locator('#save-state')).toContainText('Zapisano');
});

/** The server's own Tekstury and Klocki, in memory: an admin may draw them. */
async function ownServer(page: Page, admin: boolean, start: { textures?: any[]; blocks?: any[] } = {}) {
  const stored = { textures: [...(start.textures ?? [])], blocks: [...(start.blocks ?? [])] };
  await page.route('**/api/me', (route) => route.fulfill({ json: { id: 1, nick: 'a', admin, revision: 0, lastWrite: null } }));
  await page.route('**/api/own', (route) => route.fulfill({ json: stored }));
  await page.route('**/api/own/*/*', async (route) => {
    const [kind, id] = new URL(route.request().url()).pathname.split('/').slice(-2) as ['texture' | 'block', string];
    const list = kind === 'texture' ? stored.textures : stored.blocks;
    const at = list.findIndex((one) => one.id === id);
    if (at >= 0) list.splice(at, 1);
    if (route.request().method() === 'PUT') list.push({ id, ...route.request().postDataJSON() });
    await route.fulfill({ json: { ok: true } });
  });
  await page.reload();
  await expect(page.locator('#problems')).toContainText('poprawna');
  return stored;
}

const pixel = async (page: Page, x: number, y: number) => {
  const box = (await page.locator('.pixel-board').boundingBox())!;
  const scale = await page.locator('.pixel-board').evaluate((board: HTMLCanvasElement) => board.getBoundingClientRect().width / board.width);
  await page.mouse.click(box.x + x * scale, box.y + y * scale);
};

test('an admin draws a Klocek, places it on whole tiles and the game stands on it', async ({ page, context }) => {
  const stored = await ownServer(page, true);
  await page.locator('#catalog-groups').getByRole('button', { name: 'Klocki' }).click();
  await page.locator('#palette').getByRole('button', { name: 'Nowy klocek' }).click();
  const dialog = page.locator('dialog.pixel-dialog');
  await dialog.getByLabel('Nazwa').fill('Skrzynia ślimaka');
  await expect(dialog.getByLabel('Id')).toHaveValue('skrzynia-slimaka');
  await dialog.getByLabel('Szerokość (kratki)').selectOption('2');
  await dialog.getByRole('button', { name: 'Wiadro' }).click();
  // The board starts 10 px in, 12 px per pixel for a Klocek of 2×1.
  await pixel(page, 20, 20);
  await dialog.getByRole('button', { name: 'Zapisz na serwerze' }).click();
  await expect(dialog).toBeHidden();
  expect(stored.blocks).toMatchObject([{ id: 'skrzynia-slimaka', label: 'Skrzynia ślimaka', width: 2, height: 1 }]);
  const size = await page.evaluate((url) => new Promise<number[]>((done) => {
    const image = new Image();
    image.onload = () => done([image.width, image.height]);
    image.src = url;
  }), stored.blocks[0].image);
  expect(size).toEqual([32, 16]);

  await page.locator('#palette').getByRole('button', { name: 'Skrzynia ślimaka', exact: true }).click();
  await click(page, 205, FLOOR - 3);
  expect(await ofType(page, 'block')).toMatchObject([{ blockId: 'skrzynia-slimaka', x: 208, y: FLOOR }]);
  await page.locator('#catalog-groups').getByRole('button', { name: 'Wszystko' }).click();
  await tool(page, 'Start');
  await click(page, 120, FLOOR);

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export').click()]);
  const exported = JSON.parse(readFileSync(await download.path(), 'utf8'));
  expect(Object.keys(exported.own.blocks)).toEqual(['skrzynia-slimaka']);
  expect(validateLevel(exported).errors).toEqual([]);
  expect((await level(page)).own).toBeUndefined();

  const [game] = await Promise.all([context.waitForEvent('page'), page.locator('#test').click()]);
  game.on('pageerror', (error) => expect(error.message).toBe(''));
  await expect.poll(() => game.evaluate(() => (window as any).garlicGirl.gameScene.heroineState?.onGround).catch(() => null)).toBe(true);
  expect(await game.evaluate(() => (window as any).garlicGirl.gameScene.textures.exists('own-block-skrzynia-slimaka'))).toBe(true);
});

test('own Tekstury of the server paint like the game\'s, and only an admin may draw them', async ({ page }) => {
  const image = pngDataUrl(256, 16);
  await ownServer(page, false, { textures: [{ id: 'kafle', label: 'Kafle', image }] });
  await page.locator('#catalog-groups').getByRole('button', { name: 'Tekstury' }).click();
  await expect(page.locator('#palette')).toContainText('Własne tekstury rysuje admin');
  await expect(page.locator('#palette').getByRole('button', { name: 'Nowa tekstura' })).toHaveCount(0);
  await page.locator('#palette').getByRole('button', { name: 'Kafle', exact: true }).click();
  await tool(page, 'Prostokąt');
  await drag(page, [104, 104], [136, 120]);
  expect((await level(page)).textures).toEqual(['kafle']);
  await expect(page.locator('#problems')).toContainText('poprawna');
});

test('a Tekstura is drawn frame by frame, one frame copied to all, and changed later', async ({ page }) => {
  const stored = await ownServer(page, true);
  await page.locator('#catalog-groups').getByRole('button', { name: 'Tekstury' }).click();
  await page.locator('#palette').getByRole('button', { name: 'Nowa tekstura' }).click();
  const dialog = page.locator('dialog.pixel-dialog');
  await dialog.getByLabel('Nazwa').fill('Cegła');
  await pixel(page, 20, 20);
  await dialog.getByRole('button', { name: 'Kopiuj klatkę' }).click();
  await dialog.getByRole('button', { name: 'Wklej do wszystkich' }).click();
  await dialog.getByRole('button', { name: 'Zapisz na serwerze' }).click();
  await expect(dialog).toBeHidden();
  expect(stored.textures).toMatchObject([{ id: 'cegla', label: 'Cegła' }]);
  // Every frame got the pixel drawn in the first.
  const alpha = (url: string) =>
    page.evaluate((source) => new Promise<number[]>((done) => {
      const picture = new Image();
      picture.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 16;
        const context = canvas.getContext('2d')!;
        context.drawImage(picture, 0, 0);
        done(Array.from({ length: 16 }, (_, frame) => context.getImageData(frame * 16 + 1, 1, 1, 1).data[3]!));
      };
      picture.src = source;
    }), url);
  expect(await alpha(stored.textures[0].image)).toEqual(Array(16).fill(255));

  await page.locator('#palette .with-actions', { hasText: 'Cegła' }).hover();
  await page.locator('#palette').getByTitle('Rysuj: Cegła').click();
  await expect(dialog.getByLabel('Id')).toBeDisabled();
  await dialog.getByLabel('Nazwa').fill('Cegła czerwona');
  await dialog.getByRole('button', { name: 'Zapisz na serwerze' }).click();
  await expect(page.locator('#palette').getByRole('button', { name: 'Cegła czerwona', exact: true })).toBeVisible();
  expect(stored.textures).toMatchObject([{ id: 'cegla', label: 'Cegła czerwona' }]);
});

test('a Dzielnica of Fale is built with its Strefy, exported and opened again', async ({ page }) => {
  const floor = 14 * 16;
  await page.locator('#new-district').click();
  await expect(page.locator('#problems')).toContainText('Dzielnica jest poprawna');
  await expect(page.locator('#test')).toBeDisabled();
  await expect(page.locator('#palette').getByRole('button', { name: 'Punkt wejścia', exact: true })).toBeVisible();
  await expect(page.locator('#palette').getByRole('button', { name: 'Portal', exact: true })).toHaveCount(0);
  // The whole Dzielnica in sight.
  await page.evaluate(() => {
    const { view } = (window as any).garlicEditor;
    view.zoomAt(0.25, 0, 0);
    view.centerOn({ x: 480, y: 128 });
  });

  // A wall of Szare bloki from the floor to the ceiling, and a Strefa behind it.
  await tool(page, 'Szary blok');
  for (let row = 1; row < 14; row++) await click(page, 40 * 16 + 3, row * 16 + 5);
  expect(await ofType(page, 'greyBlock')).toHaveLength(13);
  expect((await ofType(page, 'greyBlock'))[0]).toMatchObject({ x: 40 * 16 + 8, y: 32 });
  await tool(page, 'Strefa');
  await click(page, 50 * 16 + 8, floor);
  await expect(page.locator('#problems')).toContainText('Dzielnica jest poprawna');
  await tool(page, 'Zaznacz');
  await click(page, 400, 40);
  await expect(page.locator('#inspector')).toContainText('Bazar (startowa)');
  await expect(page.locator('#inspector')).toContainText('Bazar ↔ Strefa 2');

  // A ledge only players get to.
  await tool(page, 'Prostokąt');
  await drag(page, [20 * 16 + 8, 8 * 16 + 8], [22 * 16 + 8, 8 * 16 + 8]);
  await expect(page.locator('#problems')).toContainText('gracz z pełnym zasięgiem');
  await page.keyboard.press('Control+z');
  await expect(page.locator('#problems')).toContainText('Dzielnica jest poprawna');

  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#export').click()]);
  expect(download.suggestedFilename()).toBe('nowa-dzielnica.json');
  const text = readFileSync(await download.path(), 'utf8');
  const file = JSON.parse(text);
  expect(file).toMatchObject({ kind: 'district', id: 'nowa-dzielnica' });
  expect(validateDistrict(file).errors).toEqual([]);

  await page.keyboard.press('Control+s');
  await page.locator('#new').click();
  expect((await level(page)).district).toBeUndefined();
  await page.locator('#file').setInputFiles({ name: 'd.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await expect.poll(async () => (await ofType(page, 'greyBlock')).length).toBe(13);
  expect((await level(page)).district).toBe(true);
  await page.locator('#saved').click();
  await expect(page.locator('#saved-list')).toContainText('Dzielnica · nowa-dzielnica');
});

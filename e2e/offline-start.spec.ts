import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { extname } from 'node:path';
import { expect as baseExpect, test, type Page } from '@playwright/test';

// The build at /garlic/ with a server of accounts in memory, so that all of it can really go away and come back.
const expect = baseExpect.configure({ timeout: 15_000 });
test.use({ serviceWorkers: 'allow' });

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
const SAVE = { version: 1, mode: 'easy', levelId: 'bazar', checkpointId: null, lives: 3, brushes: 7, hasGarlic: false, collected: {}, completed: [] };

class Site {
  signedIn = true;
  revision = 1;
  lastWrite: string | null = null;
  state: any = { save: SAVE };
  port = 0;
  /** Files that differ from dist/, as after a deploy. */
  readonly changed = new Map<string, string>();
  private server: Server | null = null;

  async up(): Promise<void> {
    this.server = createServer(async (request, response) => {
      const path = new URL(request.url!, 'http://x').pathname.replace('/garlic/', '');
      const json = (status: number, body: unknown) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
      if (path.startsWith('api/')) {
        let text = '';
        for await (const chunk of request) text += chunk;
        if (path === 'api/logout') this.signedIn = false;
        if (!this.signedIn) return json(path === 'api/logout' ? 200 : 401, { error: 'signed-out' });
        if (path === 'api/me') return json(200, { id: 5, nick: 'Ola', tag: 'Ola#1234', admin: false, revision: this.revision, lastWrite: this.lastWrite, state: this.state });
        if (path !== 'api/state') return json(404, { error: 'not-found' });
        const body = JSON.parse(text);
        if (body.revision !== this.revision) return json(409, { error: 'conflict' });
        Object.assign(this, { state: body.state, lastWrite: body.write, revision: this.revision + 1 });
        return json(200, { revision: this.revision });
      }
      try {
        const name = path || 'index.html';
        const file = this.changed.get(name) ?? (await readFile(`dist/${name}`));
        response.writeHead(200, { 'Content-Type': TYPES[extname(name)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(file);
      } catch {
        response.writeHead(404).end();
      }
    });
    await new Promise<void>((done) => this.server!.listen(this.port, '127.0.0.1', done));
    this.port = (this.server.address() as AddressInfo).port;
  }

  async down(): Promise<void> {
    const { server } = this;
    this.server = null;
    if (!server) return;
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
}

let site: Site;
test.beforeEach(async () => {
  site = new Site();
  await site.up();
});
test.afterEach(() => site.down());

const screen = (page: Page, id: string) => page.locator(`#screen[data-screen="${id}"]`);
const choose = (page: Page, name: string) => page.locator('#screen').getByRole('button', { name }).click();

/** Plays once with a connection, until the files are kept. */
async function visit(page: Page): Promise<void> {
  // WebKit also reports here every request cut off by the reload or by the missing server.
  page.on('pageerror', (error) => !/access control checks|Load failed|\/garlic\//.test(error.message) && baseExpect(error.message).toBe(''));
  await page.goto(`http://127.0.0.1:${site.port}/garlic/`);
  await expect(screen(page, 'menu')).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated');
}

test('the game starts without a connection as the account last signed in, and sends its save later', async ({ page }) => {
  await visit(page);
  await site.down();
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();

  // The whole way into a level: the story, the pictures and the level come from this device.
  await choose(page, 'Kontynuuj');
  await expect.poll(() => page.evaluate(() => (window as any).garlicGirl.gameScene.heroineState?.onGround).catch(() => null)).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save')!).brushes)).toBe(7);
  await page.evaluate(() => {
    const key = 'garlic-girl:cloud';
    const meta = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem('garlic-girl:save', JSON.stringify({ ...JSON.parse(localStorage.getItem('garlic-girl:save')!), brushes: 9 }));
    localStorage.setItem(key, JSON.stringify({ ...meta, changes: meta.changes + 1 }));
  });

  await site.up();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => site.state.save.brushes).toBe(9);
});

test('a game played elsewhere meanwhile is not overwritten: the player chooses', async ({ page }) => {
  await visit(page);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:cloud')!).changes)).toBe(0);
  await site.down();
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();
  await choose(page, 'Konto');
  await expect(page.locator('#screen')).toContainText(/Brak połączenia|Zmiany czekają/);
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();

  await page.evaluate(() => {
    const meta = JSON.parse(localStorage.getItem('garlic-girl:cloud')!);
    localStorage.setItem('garlic-girl:cloud', JSON.stringify({ ...meta, changes: 1 }));
  });
  Object.assign(site, { revision: site.revision + 3, lastWrite: 'elsewhere', state: { save: { ...SAVE, brushes: 50 } } });
  await site.up();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(screen(page, 'conflict')).toBeVisible();
  expect(site.state.save.brushes).toBe(50);
  await choose(page, 'Zapis z konta');
  await expect(screen(page, 'menu')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('garlic-girl:save')!).brushes)).toBe(50);
});

test('after signing out nobody starts without a connection', async ({ page }) => {
  await visit(page);
  await choose(page, 'Konto');
  await choose(page, 'Wyloguj');
  await expect(screen(page, 'login')).toBeVisible();
  await site.down();
  await page.reload();
  await expect(screen(page, 'offline')).toBeVisible();
});

test('a new version replaces the kept one only when it is complete', async ({ page }) => {
  const path = 'levels/chapters.json';
  const now = await readFile(`dist/${path}`, 'utf8');
  const next = now.replace('Gniew to najjaśniejszy kolor.', 'Nowa wersja.');
  const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
  const worker = await readFile('dist/sw.js', 'utf8');
  expect(worker).toContain(hash(now));
  const kept = () => page.evaluate(async (file) => {
    const cache = await caches.open('rangalok:/garlic/');
    const keys = (await cache.keys()).map(({ url }) => url).filter((url) => url.includes(file));
    return Promise.all(keys.map(async (key) => (await (await cache.match(key))?.text())?.includes('Nowa wersja.')));
  }, path);
  const update = () => page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())!.update().catch(() => undefined)));
  const idle = () => page.evaluate(async () => {
    const { installing, waiting } = (await navigator.serviceWorker.getRegistration())!;
    return !installing && !waiting;
  });
  await visit(page);
  expect(await kept()).toEqual([false]);

  // In the middle of a deploy: the list is new, the file is not.
  site.changed.set('sw.js', worker.replace(hash(now), hash(next)));
  await update();
  await expect.poll(idle).toBe(true);
  expect(await kept()).toEqual([false]);

  site.changed.set(path, next);
  await update();
  await expect.poll(kept).toEqual([true]);
  await site.down();
  await page.reload();
  await expect(screen(page, 'menu')).toBeVisible();
  expect(await page.evaluate(async (file) => (await (await fetch(file)).text()).includes('Nowa wersja.'), path)).toBe(true);
});

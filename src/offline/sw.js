// The game's files kept for a start without a connection (docs/adr/0007). Online the network always answers first, so
// new versions come as before; the kept copies answer only when it fails or takes too long.
// vite.config.ts fills in the list at every build: the path of each file to the hash of what is in it.

const FILES = __FILES__;
/** Large and not needed to play: kept after the rest, when the page asks for it. */
const isMusic = (path) => __MUSIC__.includes(path);

const SCOPE = new URL(self.registration.scope);
/** One for each place the game lives at: /garlic/ and /garlic-test/ share the origin. */
const CACHE = `rangalok:${SCOPE.pathname}`;
/** How long the network may keep the player waiting for a file that is here already, in ms. */
const PATIENCE = 5000;
const PARALLEL = 6;

/** Named by the content: a file that has not changed since the last version is not downloaded again. */
const keyOf = (path) => `${new URL(path, SCOPE).href}?kept=${FILES[path]}`;

const hashOf = async (bytes) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 16);

async function keep(paths) {
  const cache = await caches.open(CACHE);
  const have = new Set((await cache.keys()).map(({ url }) => url));
  const missing = paths.filter((path) => !have.has(keyOf(path)));
  const next = async () => {
    for (let path = missing.pop(); path !== undefined; path = missing.pop()) {
      const response = await fetch(new URL(path, SCOPE), { cache: 'no-cache' });
      const bytes = response.ok ? await response.arrayBuffer() : null;
      // Caught in the middle of a deploy: what is here stays, and the browser tries again at the next start.
      if (bytes === null || (await hashOf(bytes)) !== FILES[path]) throw new Error(`Not the expected ${path}`);
      await cache.put(keyOf(path), new Response(bytes, { headers: { 'Content-Type': response.headers.get('Content-Type') ?? '' } }));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, next));
}

async function dropOld() {
  const cache = await caches.open(CACHE);
  const wanted = new Set(Object.keys(FILES).map(keyOf));
  await Promise.all((await cache.keys()).filter(({ url }) => !wanted.has(url)).map((request) => cache.delete(request)));
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(keep(Object.keys(FILES).filter((path) => !isMusic(path))));
});

self.addEventListener('activate', (event) => event.waitUntil(dropOld().then(() => self.clients.claim())));

self.addEventListener('message', (event) => {
  if (event.data === 'keep-music') event.waitUntil(keep(Object.keys(FILES).filter(isMusic)).catch(() => undefined));
});

/**
 * Pages started from the kept files take the rest from them too, so they never mix two versions. The browser stops an
 * idle worker after about half a minute, so the list is also kept in the cache, read once when the worker starts again.
 */
const KEPT_PAGES = `${new URL('kept-pages', SCOPE).href}?worker`;
let keptPages = null;
const pagesFromKept = () =>
  (keptPages ??= caches
    .open(CACHE)
    .then((cache) => cache.match(KEPT_PAGES))
    .then((response) => (response ? response.json() : []))
    .then((ids) => new Set(ids))
    .catch(() => new Set()));

/** Writes down the pages started from the kept files; the closed ones are forgotten meanwhile. */
async function storeKeptPages(id) {
  const pages = await pagesFromKept();
  const open = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map((client) => client.id));
  for (const one of pages) if (one !== id && !open.has(one)) pages.delete(one);
  await (await caches.open(CACHE)).put(KEPT_PAGES, new Response(JSON.stringify([...pages]), { headers: { 'Content-Type': 'application/json' } }));
}

async function answer(event, path) {
  const kept = async () => (await caches.open(CACHE)).match(keyOf(path));
  const isPage = event.request.mode === 'navigate';
  if (!isPage && (await pagesFromKept()).has(event.clientId)) {
    const copy = await kept();
    if (copy) return copy;
  }
  const network = fetch(event.request);
  let timer;
  const late = new Promise((resolve) => (timer = setTimeout(resolve, PATIENCE, null)));
  const response = await Promise.race([network, late]).catch(() => null);
  clearTimeout(timer);
  if (response && response.status < 500) return response;
  const copy = await kept();
  if (!copy) return network;
  // Its late answer, or failure, is of no use any more.
  network.catch(() => undefined);
  if (isPage) {
    // Known before the page asks for anything else.
    (await pagesFromKept()).add(event.resultingClientId);
    event.waitUntil(storeKeptPages(event.resultingClientId).catch(() => undefined));
  }
  return copy;
}

self.addEventListener('fetch', (event) => {
  const { method, headers, url } = event.request;
  const { origin, pathname } = new URL(url);
  if (method !== 'GET' || headers.has('range') || origin !== SCOPE.origin || !pathname.startsWith(SCOPE.pathname)) return;
  const path = decodeURIComponent(pathname.slice(SCOPE.pathname.length)) || 'index.html';
  // The accounts, the matches, version.json, the editor and the admin panel are not in the list.
  if (Object.hasOwn(FILES, path)) event.respondWith(answer(event, path));
});

import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';
import type { AssetManifest } from './src/core/assets.ts';
import { pack, picturesOf } from './src/core/pack.ts';

const git = (command: string): string => execSync(`git ${command}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();

/** Names this build: the commit, + when built with changes not committed yet, and the time for builds of the same commit. */
function buildId(): string {
  let commit = 'local';
  try {
    commit = git('rev-parse --short HEAD') + (git('status --porcelain') === '' ? '' : '+');
  } catch {
    // Not a checkout.
  }
  return `${commit}-${Date.now().toString(36)}`;
}

const BUILD = buildId();

/** Open pages compare it with the build they run, to load a newer one: see src/core/updates.ts. */
const versionFile = (): Plugin => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD }) });
  },
});

/** Every picture of the board in one file: see src/core/pack.ts. */
const picturePack = (): Plugin => ({
  name: 'picture-pack',
  apply: 'build',
  generateBundle() {
    const manifest = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as AssetManifest;
    this.emitFile({ type: 'asset', fileName: 'assets/pictures.pack', source: pack(new Map(picturesOf(manifest).map((file) => [file, readFileSync(`public/assets/${file}`)]))) });
  },
});

/** What only the editor, the admin panel and Multiplayer use, or the game never asks for, is not kept for a start without a connection. */
const NOT_KEPT = /^(editor|admin|icons|districts|lands|waves)\/|^assets\/(editor|admin)-|\.woff$|^(version\.json|patchnotes\.json|sw\.js|manifest\.webmanifest)$/;

/** Writes sw.js with the list of the game's files, once they are all in place. */
const offlineFiles = (): Plugin => ({
  name: 'offline-files',
  apply: 'build',
  writeBundle({ dir }) {
    const root = `${dir}/`;
    const paths = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('//', '/').slice(root.length))
      .filter((path) => !NOT_KEPT.test(path))
      .sort();
    const files = Object.fromEntries(paths.map((path) => [path, createHash('sha256').update(readFileSync(root + path)).digest('hex').slice(0, 16)]));
    const { music } = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8')) as { music: Record<string, { file: string }> };
    const tracks = Object.values(music).map(({ file }) => `assets/${file}`);
    const source = readFileSync('src/offline/sw.js', 'utf8').replace('__FILES__', () => JSON.stringify(files)).replace('__MUSIC__', () => JSON.stringify(tracks));
    writeFileSync(`${root}sw.js`, source);
  },
});

export default defineConfig({
  // Relative base: the build works under /garlic/ or any other prefix.
  base: './',
  // tools/deploy.sh test sets STORAGE_PREFIX, so the test build does not share saves with the game on the same site.
  define: { __BUILD__: JSON.stringify(BUILD), __STORAGE_PREFIX__: JSON.stringify(process.env.STORAGE_PREFIX ?? '') },
  plugins: [versionFile(), picturePack(), offlineFiles()],
  // `npm run api` in another terminal, and `npm run match` for Fale.
  server: { proxy: { '/api/match': { target: 'ws://127.0.0.1:8092', ws: true }, '/api': 'http://127.0.0.1:8090' } },
  // Started by the end-to-end tests.
  preview: { proxy: { '/api/match': { target: 'ws://127.0.0.1:4181', ws: true }, '/api': 'http://127.0.0.1:4180' } },
  build: {
    chunkSizeWarningLimit: 1800,
    rolldownOptions: { input: { game: 'index.html', editor: 'editor/index.html', admin: 'admin/index.html' },
      // The engine seldom changes: a new version of the game does not bring it again.
      output: { codeSplitting: { groups: [{ name: 'phaser', test: /node_modules[\\/]phaser/ }] } },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
});

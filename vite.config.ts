import { execSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vitest/config';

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

export default defineConfig({
  // Relative base: the build works under /garlic/ or any other prefix.
  base: './',
  // tools/deploy.sh test sets STORAGE_PREFIX, so the test build does not share saves with the game on the same site.
  define: { __BUILD__: JSON.stringify(BUILD), __STORAGE_PREFIX__: JSON.stringify(process.env.STORAGE_PREFIX ?? '') },
  plugins: [versionFile()],
  // `npm run api` in another terminal, and `npm run match` for Fale.
  server: { proxy: { '/api/match': { target: 'ws://127.0.0.1:8092', ws: true }, '/api': 'http://127.0.0.1:8090' } },
  // Started by the end-to-end tests.
  preview: { proxy: { '/api/match': { target: 'ws://127.0.0.1:4181', ws: true }, '/api': 'http://127.0.0.1:4180' } },
  build: {
    chunkSizeWarningLimit: 1800,
    rolldownOptions: { input: { game: 'index.html', editor: 'editor/index.html', admin: 'admin/index.html' } },
  },
  test: { include: ['tests/**/*.test.ts'] },
});

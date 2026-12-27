import { defineConfig, devices } from '@playwright/test';

/** The server of accounts used by account.spec.ts. */
export const API_ENV = { DB_PATH: 'test-api.db', PORT: '4180' };
/** The match process of Fale, used by fale.spec.ts. */
export const MATCH_ENV = { DB_PATH: 'test-api.db', PORT: '4181', PUBLIC_DIR: 'public/' };

// iPhone/iPad projects run on WebKit, which needs the container: see tools/e2e-webkit.sh.
export default defineConfig({
  testDir: '/home/ubuntu/Repos/the-garlic-girl/e2e', outputDir: '/tmp/claude-1000/s/637033884749/scratchpad/e2e-out',
  // Two games at once make the machine slow: a level may take over 5 s to start.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 2,
  // page.route does not see what a service worker asks for; offline-start.spec.ts lets it in.
  use: { baseURL: 'http://127.0.0.1:4179', trace: 'retain-on-failure', serviceWorkers: 'block' },
  webServer: [
    { command: 'npx vite preview --outDir /tmp/claude-1000/s/637033884749/scratchpad/dist --host 127.0.0.1 --port 4179 --strictPort', url: 'http://127.0.0.1:4179' },
    {
      command: 'rm -f "$DB_PATH"* && node server/main.ts',
      url: 'http://127.0.0.1:4180/api/health',
      env: API_ENV,
    },
    {
      // After the API has made the database anew: the matches read its sessions.
      command: 'until curl -sf http://127.0.0.1:4180/api/health > /dev/null; do sleep 0.2; done; node server/match.ts',
      url: 'http://127.0.0.1:4181/api/match/health',
      env: MATCH_ENV,
    },
  ],
  projects: [
    { name: 'desktop', testMatch: 'editor.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 800 } } },
    { name: 'android', testIgnore: 'editor.spec.ts', use: { ...devices['Pixel 7 landscape'] } },
    { name: 'iphone', testIgnore: 'editor.spec.ts', use: { ...devices['iPhone 14 landscape'] } },
    { name: 'ipad', testIgnore: 'editor.spec.ts', use: { ...devices['iPad (gen 7) landscape'] } },
  ],
});

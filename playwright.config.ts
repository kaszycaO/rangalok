import { defineConfig, devices } from '@playwright/test';

// iPhone/iPad projects run on WebKit, which needs the container: see tools/e2e-webkit.sh.
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  workers: 2,
  use: { baseURL: 'http://127.0.0.1:4179', trace: 'retain-on-failure' },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4179 --strictPort',
    url: 'http://127.0.0.1:4179',
  },
  projects: [
    { name: 'desktop', testMatch: 'editor.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 800 } } },
    { name: 'android', testIgnore: 'editor.spec.ts', use: { ...devices['Pixel 7 landscape'] } },
    { name: 'iphone', testIgnore: 'editor.spec.ts', use: { ...devices['iPhone 14 landscape'] } },
    { name: 'ipad', testIgnore: 'editor.spec.ts', use: { ...devices['iPad (gen 7) landscape'] } },
  ],
});

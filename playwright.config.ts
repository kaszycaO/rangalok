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
    { name: 'android', use: { ...devices['Pixel 7 landscape'] } },
    { name: 'iphone', use: { ...devices['iPhone 14 landscape'] } },
    { name: 'ipad', use: { ...devices['iPad (gen 7) landscape'] } },
  ],
});

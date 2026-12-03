import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base: the build works under /garlic/ or any other prefix.
  base: './',
  // `npm run api` in another terminal.
  server: { proxy: { '/api': 'http://127.0.0.1:8090' } },
  // Started by the end-to-end tests.
  preview: { proxy: { '/api': 'http://127.0.0.1:4180' } },
  build: {
    chunkSizeWarningLimit: 1800,
    rolldownOptions: { input: { game: 'index.html', editor: 'editor/index.html', admin: 'admin/index.html' } },
  },
  test: { include: ['tests/**/*.test.ts'] },
});

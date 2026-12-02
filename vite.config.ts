import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base: the build works under /garlic/ or any other prefix.
  base: './',
  build: { chunkSizeWarningLimit: 1800 },
  test: { include: ['tests/**/*.test.ts'] },
});

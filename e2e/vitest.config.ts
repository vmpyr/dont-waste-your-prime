import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Playwright specs live in tests/; this workspace has no vitest tests.
    include: [],
  },
});

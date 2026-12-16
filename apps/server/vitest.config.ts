import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // Postgres test isolation uses one schema per test file; the Kysely
    // Migrator's table introspection spans all schemas and concurrently
    // DROPped schemas break it, so run pg files sequentially.
    fileParallelism: process.env.DB !== 'postgres',
  },
});
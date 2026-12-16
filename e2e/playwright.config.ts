import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = mkdtempSync(join(tmpdir(), 'prime-e2e-'));

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
    },
  ],
  use: {
    baseURL: 'http://localhost:8090',
  },
  webServer: {
    command: 'node ../apps/server/dist/main.js',
    url: 'http://localhost:8090/healthz',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      NODE_ENV: 'test',
      PRIME_PORT: '8090',
      PRIME_TEST_NOW: '2026-12-16T14:12:00Z',
      PRIME_DATA_DIR: dataDir,
    },
  },
});

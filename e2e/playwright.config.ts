// Playwright E2E config.
// Expectations: `pnpm build` has run (turbo's `e2e` task depends on build, so
// `pnpm e2e` from the root always builds first). No `playwright install` —
// browsers come from $PLAYWRIGHT_BROWSERS_PATH (pinned to $PRIME_PLAYWRIGHT_VERSION).
//
// Two servers are started for the duration of a run, each with its own fresh
// temp PRIME_DATA_DIR (recreated on every run, deleted by Playwright):
//   :8090 "seeded"  — sample dataset via `dev seed --sample` (most specs)
//   :8091 "fresh"    — first-run instance, no data (setup/onboarding spec)
// Both run with NODE_ENV=test + a frozen clock (PRIME_TEST_NOW); specs also
// freeze the client clock (page.clock.setFixedTime) so browser and server
// agree that "now" = Wed 2026-12-16 15:12 Europe/Berlin.
//
// workers=1: specs share the seeded server and mutate its data, so they run
// serially to stay independent.
import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAYA_STATE } from './paths.ts';

const SEEDED_PORT = 8090;
const FRESH_PORT = 8091;
const FROZEN_NOW = '2026-12-16T14:12:00Z';

const seededDir = mkdtempSync(join(tmpdir(), 'prime-e2e-seeded-'));
const freshDir = mkdtempSync(join(tmpdir(), 'prime-e2e-fresh-'));

const serverEnv = (dataDir: string): Record<string, string> => ({
  NODE_ENV: 'test',
  PRIME_TEST_NOW: FROZEN_NOW,
  PRIME_DATA_DIR: dataDir,
  PRIME_LOG_LEVEL: 'warn',
});

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  // Serial: specs share the seeded server (mutating) — see header comment.
  workers: 1,
  fullyParallel: false,
  reporter: process.env.CI ? 'github' : 'list',
  projects: [
    // Signs in once per worker and stores the session (consumed by the
    // authenticated projects below via storageState).
    {
      name: 'setup',
      testDir: '.',
      testMatch: /auth\.setup\.ts$/,
    },
    {
      name: 'desktop',
      testIgnore: /(auth\.setup|mobile\.spec)\.ts$/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        baseURL: `http://localhost:${SEEDED_PORT}`,
        storageState: MAYA_STATE,
      },
    },
    {
      name: 'mobile',
      // Mobile covers swipe-complete + quick-add sheet only.
      testMatch: /mobile\.spec\.ts$/,
      dependencies: ['setup'],
      use: {
        ...devices['Pixel 7'],
        baseURL: `http://localhost:${SEEDED_PORT}`,
        storageState: MAYA_STATE,
      },
    },
  ],
  webServer: [
    // Seeded server: seed sample data, then serve on :8090.
    {
      command: `node ../apps/server/dist/cli.js dev seed --sample --now ${FROZEN_NOW} && node ../apps/server/dist/main.js`,
      url: `http://localhost:${SEEDED_PORT}/healthz`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...serverEnv(seededDir), PRIME_PORT: String(SEEDED_PORT) },
    },
    // Fresh first-run instance on :8091 (setup/onboarding flow). The setup
    // code is provisioned via env so the spec can type it (see setup.spec.ts).
    {
      command: 'node ../apps/server/dist/main.js',
      url: `http://localhost:${FRESH_PORT}/healthz`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { ...serverEnv(freshDir), PRIME_PORT: String(FRESH_PORT), PRIME_SETUP_TOKEN: 'e2e-fresh-setup-code' },
    },
  ],
});
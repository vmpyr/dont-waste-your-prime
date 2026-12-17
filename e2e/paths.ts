// Shared run-scoped paths + constants (config and auth.setup both import this).
import { fileURLToPath } from 'node:url';

export const SEEDED_URL = 'http://localhost:8090';
export const FRESH_URL = 'http://localhost:8091';
export const FROZEN_NOW = '2026-12-16T14:12:00Z';
/** Maya's login (sample seed dataset). */
export const MAYA_EMAIL = 'maya@example.com';
export const MAYA_PASSWORD = 'prime-sample-pass';

// Fixed path (not a temp dir): each Playwright worker process re-evaluates
// this module, and they must all agree on where the session state lives.
// e2e/.auth/ is gitignored at the repo root.
export const MAYA_STATE = fileURLToPath(new URL('./.auth/maya.json', import.meta.url));
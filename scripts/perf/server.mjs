#!/usr/bin/env node
// Server perf: seed 10k tasks for a user, then measure GET /api/v1/calendar
// response times (p95) over 100 sequential requests on SQLite.
// Usage: node scripts/perf/server.mjs [--tasks N] [--spread-weeks 0|4]
// Requires: `pnpm build` (uses apps/server/dist) + Node >= 26 (runs TS src for
// the direct-DB seeding via native type stripping).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createDb } from '../../apps/server/src/db/dialect.ts';
import { migrateToLatest } from '../../apps/server/src/db/migrate.ts';
import { repos, systemRepos } from '../../apps/server/src/repos/index.ts';

const PORT = 8190;
const TASKS = Number(process.argv.find((a) => a.startsWith('--tasks'))?.split('=')[1]) || 10000;
const SPREAD_WEEKS = Number(process.argv.find((a) => a.startsWith('--spread-weeks'))?.split('=')[1]) || 0;
const REQUESTS = 100;

const root = process.cwd();
const dataDir = mkdtempSync(join(tmpdir(), 'prime-perf-server-'));

function runCli(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['apps/server/dist/cli.js', ...args], {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: 'inherit',
    });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`cli exit ${code}`))));
  });
}

// 1. Seed the sample dataset (maya + spaces).
await runCli(['dev', 'seed', '--sample', '--now', '2026-12-16T14:12:00Z'], {
  NODE_ENV: 'test',
  PRIME_DATA_DIR: dataDir,
  PRIME_TEST_NOW: '2026-12-16T14:12:00Z',
});

// 2. Insert N tasks directly through the server repos (one transaction).
const handle = createDb(`sqlite:${dataDir}/prime.db`);
await migrateToLatest(handle.db);
const maya = await systemRepos(handle.db).users.findByEmail('maya@example.com');
const spaceId = (await repos({ db: handle.db, userId: maya.id }).spaces.list())[0].id;
const weekdayStart = Temporal.PlainDate.from('2026-12-14');
const minutesPerDay = 14 * 60; // 07:00..21:00
const spanDays = SPREAD_WEEKS > 0 ? 28 : 7;
await handle.db.transaction().execute(async (trx) => {
  const tr = repos({ db: trx, userId: maya.id });
  for (let i = 0; i < TASKS; i++) {
    const dayOffset = i % spanDays;
    const minuteOfDay = 7 * 60 + (i % minutesPerDay);
    const date = weekdayStart.add({ days: dayOffset });
    const start = Temporal.ZonedDateTime.from({
      timeZone: 'Europe/Berlin',
      year: date.year,
      month: date.month,
      day: date.day,
      hour: Math.floor(minuteOfDay / 60),
      minute: minuteOfDay % 60,
    }).epochMilliseconds;
    await tr.tasks.insert({
      title: `Perf task ${i}`,
      spaceId,
      estimateMin: 30,
      startAt: start,
      endAt: start + 30 * 60_000,
      status: 'scheduled',
    });
  }
});
await handle.close();

// 3. Start the built server against the same data dir.
const server = spawn('node', ['apps/server/dist/main.js'], {
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    PRIME_DATA_DIR: dataDir,
    PRIME_PORT: String(PORT),
    PRIME_LOG_LEVEL: 'warn',
  },
  stdio: 'ignore',
});
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
for (let i = 0; i < 40; i++) {
  try {
    const res = await fetch(`http://localhost:${PORT}/healthz`);
    if (res.ok) break;
  } catch {
    /* not up yet */
  }
  await sleep(250);
}
const serverReady = await fetch(`http://localhost:${PORT}/healthz`)
  .then((r) => r.ok)
  .catch(() => false);
if (!serverReady) throw new Error('server did not come up');

try {
  // 4. Login and keep the session cookie.
  const login = await fetch(`http://localhost:${PORT}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Prime-Client': 'web' },
    body: JSON.stringify({ email: 'maya@example.com', password: 'prime-sample-pass' }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const url = `http://localhost:${PORT}/api/v1/calendar?from=2026-12-14&to=2026-12-21`;

  // 5. Warm-up + measured runs.
  for (let i = 0; i < 5; i++) await (await fetch(url, { headers: { cookie } })).json();
  const times = [];
  for (let i = 0; i < REQUESTS; i++) {
    const t0 = performance.now();
    const res = await fetch(url, { headers: { cookie } });
    await res.json();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(0.95 * (times.length - 1))];
  const mean = times.reduce((s, t) => s + t, 0) / times.length;
  const hit = await (await fetch(url, { headers: { cookie } })).json();
  const count = hit.tasks.length;
  console.log(`
=== server perf (sqlite) ===
tasks seeded:    ${TASKS}${SPREAD_WEEKS > 0 ? ` (spread over ${SPREAD_WEEKS} weeks)` : ' (all inside the queried week)'}
tasks in window: ${count}
requests:        ${REQUESTS}
p95:             ${p95.toFixed(1)} ms
mean:            ${mean.toFixed(1)} ms
max:             ${times[times.length - 1].toFixed(1)} ms
p95 time series: ${times.map((x) => x.toFixed(0)).join(', ')}
target:          <150 ms -> ${p95 < 150 ? 'PASS' : 'MISS (over target)'}
`);
} finally {
  server.kill('SIGTERM');
  await new Promise((res) => server.once('exit', res));
}
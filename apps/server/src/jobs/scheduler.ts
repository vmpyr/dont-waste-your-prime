import { randomUUID } from 'node:crypto';
import { systemRepos } from '../repos/index.ts';
import type { Deps } from '../services/context.ts';
import { listJobs, type JobCadence } from './registry.ts';

const TICK_MS = 15_000;
const LEASE_TTL_MS = 60_000;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

/**
 * In-process scheduler: 15s tick, DB-backed leases (single-instance guard).
 * Jobs are idempotent; cadence decides how often each runs.
 */
export function startScheduler(deps: Deps): () => void {
  const holder = `${process.pid}:${randomUUID()}`;
  const lastRun = new Map<string, number>();
  const lastDay = new Map<string, string>();
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  const tick = async (): Promise<void> => {
    if (stopped) return;
    const now = deps.clock.now();
    const sys = systemRepos(deps.db);
    for (const job of listJobs()) {
      try {
        if (!due(job.cadence, job.at, job.name, now, lastRun, lastDay)) continue;
        const acquired = await sys.jobsLease.acquire(job.name, holder, LEASE_TTL_MS);
        if (!acquired) continue;
        lastRun.set(job.name, now);
        try {
          await job.run(deps);
        } finally {
          await sys.jobsLease.release(job.name, holder).catch(() => undefined);
        }
      } catch (err) {
        deps.logger.error({ err, job: job.name }, 'job run failed');
      }
    }
  };

  timer = setInterval(() => {
    void tick();
  }, TICK_MS);
  // Run once immediately after boot so long-cadence jobs get their first shot.
  void tick();

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  };
}

function due(
  cadence: JobCadence,
  at: string | undefined,
  name: string,
  now: number,
  lastRun: Map<string, number>,
  lastDay: Map<string, string>,
): boolean {
  const last = lastRun.get(name);
  if (cadence === 'tick') return true;
  if (typeof cadence === 'number') return last == null || now - last >= cadence;
  if (cadence === 'minute') return last == null || now - last >= MINUTE_MS;
  if (cadence === 'hourly') return last == null || now - last >= HOUR_MS;
  // daily: once per server-local calendar day, at `at` (default 03:00).
  const day = new Date(now).toISOString().slice(0, 10);
  if (lastDay.get(name) === day) return false;
  const [h = 3, m = 0] = (at ?? '03:00').split(':').map(Number);
  const target = new Date(now);
  target.setHours(h ?? 3, m ?? 0, 0, 0);
  const targetMs = target.getTime();
  if (now < targetMs) return false;
  lastDay.set(name, day);
  return true;
}

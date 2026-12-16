import type { Deps } from '../services/context.ts';

/** 'tick' = every scheduler tick (15s); number = interval ms; 'daily' = once per day. */
export type JobCadence = 'tick' | 'minute' | 'hourly' | 'daily' | number;

export interface JobDef {
  name: string;
  cadence: JobCadence;
  /** Daily jobs may pin a server-local time 'HH:MM' (default 03:00). */
  at?: string;
  run: (deps: Deps) => unknown;
}

const jobs = new Map<string, JobDef>();

/**
 * Register a job. Two call shapes are supported so independent services can
 * land against this API:
 *   registerJob({ name, cadence, run })
 *   registerJob('name', { cadence, run })
 */
export function registerJob(
  nameOrDef: string | { name: string; cadence: string | number; run: (deps: Deps) => unknown; at?: string },
  maybeDef?: { cadence?: string | number; run: (deps: Deps) => unknown },
): void {
  const def =
    typeof nameOrDef === 'string'
      ? maybeDef
        ? { name: nameOrDef, cadence: maybeDef.cadence ?? 'hourly', run: maybeDef.run }
        : null
      : nameOrDef;
  if (!def) throw new Error('registerJob requires a definition');
  jobs.set(def.name, { name: def.name, cadence: normalizeCadence(def.cadence), at: def.at, run: def.run });
}

function normalizeCadence(c: string | number): JobCadence {
  if (typeof c === 'number') return c;
  if (c === 'tick' || c === 'minute' || c === 'hourly' || c === 'daily') return c;
  return 'hourly';
}

/** Live snapshot — registration may happen after the scheduler starts. */
export function listJobs(): JobDef[] {
  return [...jobs.values()];
}

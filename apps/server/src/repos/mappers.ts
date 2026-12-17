import type { Kysely, Transaction } from 'kysely';
import type { z } from 'zod';
import type { Logger } from 'pino';
import { newId } from '@prime/contracts';
import type { Database } from '../db/schema.ts';

/** A Kysely executor — either the root db or an in-flight transaction. */
export type Executor = Kysely<Database> | Transaction<Database>;

export interface ScopedCtx {
  db: Executor;
  userId: string;
}

/** Storage boolean: integer 0/1. */
export const bi = (b: boolean): number => (b ? 1 : 0);

export function parseJson<T>(raw: string, schema: z.ZodType<T>): T {
  return schema.parse(JSON.parse(raw));
}

let rowWarnLogger: Logger | null = null;

/** Set at boot so invalid stored rows can warn through the real logger. */
export function setRowParseLogger(logger: Logger): void {
  rowWarnLogger = logger;
}

// Keys already warned about this process, so a permanent bad row surfaces
// once instead of on every read.
const warnedRows = new Set<string>();

/**
 * Read-path parse for stored recurrence/schedule JSON: a row that fails
 * schema validation is treated as empty (non-recurring) instead of crashing
 * reads — the base occurrence / no extra occurrences still render.
 */
export function parseJsonLenient<T>(
  raw: string | null,
  schema: z.ZodType<T>,
  key: string,
): T | null {
  if (raw == null) return null;
  try {
    return schema.parse(JSON.parse(raw)) as T;
  } catch {
    if (!warnedRows.has(key)) {
      warnedRows.add(key);
      if (warnedRows.size > 10_000) warnedRows.clear();
      rowWarnLogger?.warn({ key }, 'stored recurrence/schedule failed validation; treated as non-recurring');
    }
    return null;
  }
}

export function serializeJson(value: unknown): string {
  return JSON.stringify(value);
}

export const nowMs = (): number => Date.now();

export const newRowId = (): string => newId();
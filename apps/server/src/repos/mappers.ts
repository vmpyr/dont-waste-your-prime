import type { Kysely, Transaction } from 'kysely';
import type { z } from 'zod';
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

export function serializeJson(value: unknown): string {
  return JSON.stringify(value);
}

export const nowMs = (): number => Date.now();

export const newRowId = (): string => newId();
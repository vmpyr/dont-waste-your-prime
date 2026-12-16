import {
  WeeklyReportDataSchema,
  type WeeklyReportData,
} from '@prime/contracts';
import type { Selectable } from 'kysely';
import type { AppliedMutationsTable, WeeklyReportsTable } from '../db/schema.ts';
import { bi, newRowId, nowMs, parseJson, serializeJson, type ScopedCtx } from './mappers.ts';

export interface WeeklyReportDomain {
  id: string;
  weekStart: string;
  fromAt: number;
  toAt: number;
  partial: boolean;
  generatedAt: number;
  stale: boolean;
  data: WeeklyReportData;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface WeeklyReportUpsert {
  weekStart: string;
  fromAt: number;
  toAt: number;
  partial: boolean;
  generatedAt: number;
  stale?: boolean;
  data: WeeklyReportData;
}

export interface AppliedMutationInsert {
  mutationId: string;
  appliedAt: number;
  status: number;
  response: string;
}

export interface AppliedMutationDomain {
  userId: string;
  mutationId: string;
  appliedAt: number;
  status: number;
  response: string;
}

export interface ReportsRepo {
  findByWeek(weekStart: string): Promise<WeeklyReportDomain | null>;
  list(): Promise<WeeklyReportDomain[]>;
  /** Upsert (overwrite) a report row — used on generate. */
  upsert(data: WeeklyReportUpsert): Promise<WeeklyReportDomain>;
  markStale(from: number, to: number): Promise<void>;
  appliedMutations(): AppliedMutationsRepo;
}

export interface AppliedMutationsRepo {
  get(mutationId: string): Promise<AppliedMutationDomain | null>;
  insert(entry: AppliedMutationInsert): Promise<void>;
  deleteOlderThan(before: number): Promise<void>;
}

function reportRow(r: Selectable<WeeklyReportsTable>): WeeklyReportDomain {
  return {
    id: r.id,
    weekStart: r.week_start_date,
    fromAt: r.from_at,
    toAt: r.to_at,
    partial: r.partial === 1,
    generatedAt: r.generated_at,
    stale: r.stale === 1,
    data: parseJson(r.data, WeeklyReportDataSchema),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

export function reportsRepo(ctx: ScopedCtx): ReportsRepo {
  const { db, userId } = ctx;

  const appliedMutations: AppliedMutationsRepo = {
    get: async (mutationId) => {
      const r = await db
        .selectFrom('applied_mutations')
        .selectAll()
        .where('user_id', '=', userId)
        .where('mutation_id', '=', mutationId)
        .executeTakeFirst();
      return r ? mutationRow(r) : null;
    },
    insert: async (entry) => {
      await db
        .insertInto('applied_mutations')
        .values({
          user_id: userId,
          mutation_id: entry.mutationId,
          applied_at: entry.appliedAt,
          status: entry.status,
          response: entry.response,
        })
        .onConflict((oc) => oc.doNothing())
        .execute();
    },
    deleteOlderThan: async (before) => {
      await db
        .deleteFrom('applied_mutations')
        .where('user_id', '=', userId)
        .where('applied_at', '<', before)
        .execute();
    },
  };

  return {
    findByWeek: async (weekStart) => {
      const r = await db
        .selectFrom('weekly_reports')
        .selectAll()
        .where('user_id', '=', userId)
        .where('week_start_date', '=', weekStart)
        .executeTakeFirst();
      return r ? reportRow(r) : null;
    },
    list: async () => {
      const rows = await db
        .selectFrom('weekly_reports')
        .selectAll()
        .where('user_id', '=', userId)
        .orderBy('week_start_date', 'desc')
        .execute();
      return rows.map(reportRow);
    },
    upsert: async (data) => {
      const existing = await db
        .selectFrom('weekly_reports')
        .select('id')
        .where('user_id', '=', userId)
        .where('week_start_date', '=', data.weekStart)
        .executeTakeFirst();
      const serialized = serializeJson(data.data);
      if (existing) {
        const row = await db
          .updateTable('weekly_reports')
          .set({
            from_at: data.fromAt,
            to_at: data.toAt,
            partial: bi(data.partial),
            generated_at: data.generatedAt,
            stale: data.stale === undefined ? 0 : bi(data.stale),
            data: serialized,
            updated_at: nowMs(),
            version: (eb) => eb('version', '+', 1),
          })
          .where('user_id', '=', userId)
          .where('week_start_date', '=', data.weekStart)
          .returningAll()
          .executeTakeFirst();
        if (!row) throw new Error('update report failed');
        return reportRow(row);
      }
      const row = await db
        .insertInto('weekly_reports')
        .values({
          id: newRowId(),
          user_id: userId,
          week_start_date: data.weekStart,
          from_at: data.fromAt,
          to_at: data.toAt,
          partial: bi(data.partial),
          generated_at: data.generatedAt,
          stale: data.stale === undefined ? 0 : bi(data.stale),
          data: serialized,
          created_at: nowMs(),
          updated_at: nowMs(),
          deleted_at: null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert report failed');
      return reportRow(row);
    },
    markStale: async (from, to) => {
      await db
        .updateTable('weekly_reports')
        .set({ stale: 1 })
        .where('user_id', '=', userId)
        .where('from_at', '<', to)
        .where('to_at', '>', from)
        .where((wb) => wb('generated_at', '<', nowMs()))
        .execute();
    },
    appliedMutations: () => appliedMutations,
  };
}

function mutationRow(r: AppliedMutationsTable): AppliedMutationDomain {
  return {
    userId: r.user_id,
    mutationId: r.mutation_id,
    appliedAt: r.applied_at,
    status: r.status,
    response: r.response,
  };
}
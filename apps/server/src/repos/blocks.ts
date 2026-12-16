import {
  BlockKindSchema,
  BlockSourceSchema,
  WeekdaySchema,
  type BlockKind,
  type BlockSource,
  type Weekday,
} from '@prime/contracts';
import type { Selectable } from 'kysely';
import type { BlocksTable, SuggestionRejectionsTable } from '../db/schema.ts';
import { bi, newRowId, nowMs, parseJson, serializeJson, type ScopedCtx } from './mappers.ts';

export interface BlockDomain {
  id: string;
  kind: BlockKind;
  name: string;
  weekdays: Weekday[];
  start: string;
  end: string;
  confidence: number | null;
  source: BlockSource;
  suppressed: boolean;
  evidence: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface BlockInsert {
  /** Client-generated id (creates are offline-safe); defaults to a new id. */
  id?: string;
  kind: BlockKind;
  name: string;
  weekdays: Weekday[];
  start: string;
  end: string;
  confidence?: number | null;
  source: BlockSource;
  suppressed?: boolean;
  evidence?: Record<string, unknown>;
}

export interface BlockPatch {
  kind?: BlockKind;
  name?: string;
  weekdays?: Weekday[];
  start?: string;
  end?: string;
  confidence?: number | null;
  suppressed?: boolean;
}

export interface SuggestionRejectionInsert {
  taskId: string | null;
  startAt: number;
  endAt: number;
  blockId: string;
  createdAt?: number;
}

export interface SuggestionRejectionDomain {
  id: string;
  taskId: string | null;
  startAt: number;
  endAt: number;
  blockId: string;
  createdAt: number;
}

export interface BlocksRepo {
  find(id: string): Promise<BlockDomain | null>;
  list(): Promise<BlockDomain[]>;
  insert(data: BlockInsert): Promise<BlockDomain>;
  update(id: string, patch: BlockPatch): Promise<BlockDomain | null>;
  /** Delete an explicit block; mark a learned block suppressed. */
  remove(id: string): Promise<void>;
  /** Physical delete of one block (learned-break decay removal). */
  hardDelete(id: string): Promise<void>;
  /** Physical delete of every learned block (reset). */
  resetLearned(): Promise<void>;
}

export interface SuggestionRejectionsRepo {
  list(): Promise<SuggestionRejectionDomain[]>;
  insert(data: SuggestionRejectionInsert): Promise<SuggestionRejectionDomain>;
}

function blockRow(r: Selectable<BlocksTable>): BlockDomain {
  return {
    id: r.id,
    kind: BlockKindSchema.parse(r.kind),
    name: r.name,
    weekdays: parseJson(r.weekdays, WeekdaySchema.array()),
    start: r.start,
    end: r.end,
    confidence: r.confidence,
    source: BlockSourceSchema.parse(r.source),
    suppressed: r.suppressed === 1,
    evidence: JSON.parse(r.evidence) as Record<string, unknown>,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

function rejectionRow(r: SuggestionRejectionsTable): SuggestionRejectionDomain {
  return {
    id: r.id,
    taskId: r.task_id,
    startAt: r.start_at,
    endAt: r.end_at,
    blockId: r.block_id,
    createdAt: r.created_at,
  };
}

export function blocksRepo(ctx: ScopedCtx): BlocksRepo {
  const { db, userId } = ctx;
  return {
    find: async (id) => {
      const r = await db
        .selectFrom('blocks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r ? blockRow(r) : null;
    },
    list: async () => {
      const rows = await db
        .selectFrom('blocks')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .orderBy('created_at', 'asc')
        .execute();
      return rows.map(blockRow);
    },
    insert: async (data) => {
      const row = await db
        .insertInto('blocks')
        .values({
          id: data.id ?? newRowId(),
          user_id: userId,
          kind: BlockKindSchema.parse(data.kind),
          name: data.name,
          weekdays: serializeJson(data.weekdays),
          start: data.start,
          end: data.end,
          confidence: data.confidence ?? null,
          source: BlockSourceSchema.parse(data.source),
          suppressed: data.suppressed === undefined ? 0 : bi(data.suppressed),
          evidence: serializeJson(data.evidence ?? {}),
          created_at: nowMs(),
          updated_at: nowMs(),
          deleted_at: null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert block failed');
      return blockRow(row);
    },
    update: async (id, patch) => {
      const set: Record<string, unknown> = { updated_at: nowMs() };
      if (patch.kind !== undefined) set.kind = BlockKindSchema.parse(patch.kind);
      if (patch.name !== undefined) set.name = patch.name;
      if (patch.weekdays !== undefined) set.weekdays = serializeJson(patch.weekdays);
      if (patch.start !== undefined) set.start = patch.start;
      if (patch.end !== undefined) set.end = patch.end;
      if (patch.confidence !== undefined) set.confidence = patch.confidence;
      if (patch.suppressed !== undefined) set.suppressed = bi(patch.suppressed);
      const row = await db
        .updateTable('blocks')
        .set({ ...set, version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirst();
      return row ? blockRow(row) : null;
    },
    remove: async (id) => {
      const existing = await db
        .selectFrom('blocks')
        .select(['kind'])
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .executeTakeFirst();
      if (existing?.kind === 'learned') {
        await db
          .updateTable('blocks')
          .set({ suppressed: 1, updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
          .where('user_id', '=', userId)
          .where('id', '=', id)
          .execute();
      } else {
        await db
          .updateTable('blocks')
          .set({ deleted_at: nowMs(), updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
          .where('user_id', '=', userId)
          .where('id', '=', id)
          .execute();
      }
    },
    hardDelete: async (id) => {
      await db.deleteFrom('blocks').where('user_id', '=', userId).where('id', '=', id).execute();
    },
    resetLearned: async () => {
      await db.deleteFrom('blocks').where('user_id', '=', userId).where('kind', '=', 'learned').execute();
    },
  };
}

export function suggestionRejectionsRepo(ctx: ScopedCtx): SuggestionRejectionsRepo {
  const { db, userId } = ctx;
  return {
    list: async () => {
      const rows = await db
        .selectFrom('suggestion_rejections')
        .selectAll()
        .where('user_id', '=', userId)
        .orderBy('created_at', 'asc')
        .execute();
      return rows.map(rejectionRow);
    },
    insert: async (data) => {
      const row = await db
        .insertInto('suggestion_rejections')
        .values({
          id: newRowId(),
          user_id: userId,
          task_id: data.taskId,
          start_at: data.startAt,
          end_at: data.endAt,
          block_id: data.blockId,
          created_at: data.createdAt ?? nowMs(),
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert suggestion rejection failed');
      return rejectionRow(row);
    },
  };
}
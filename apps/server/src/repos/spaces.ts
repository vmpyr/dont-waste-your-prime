import {
  PaletteColorSchema,
  ReminderRuleSchema,
  SpaceKindSchema,
  type PaletteColor,
  type ReminderRule,
  type SpaceKind,
} from '@prime/contracts';
import type { Selectable } from 'kysely';
import type { ProjectsTable, SpacesTable } from '../db/schema.ts';
import {
  bi,
  newRowId,
  nowMs,
  parseJson,
  serializeJson,
  type ScopedCtx,
} from './mappers.ts';

export interface SpaceDomain {
  id: string;
  kind: SpaceKind;
  name: string;
  color: PaletteColor;
  icon: string;
  visible: boolean;
  archivedAt: number | null;
  sortOrder: number;
  weeklyTargetMin: number | null;
  defaultReminders: ReminderRule[];
  icsToken: string | null;
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface SpaceInsert {
  /** Client-generated id (creates are offline-safe). */
  id?: string;
  kind: SpaceKind;
  name: string;
  color: PaletteColor;
  icon: string;
  visible?: boolean;
  archivedAt?: number | null;
  sortOrder?: number;
  weeklyTargetMin?: number | null;
  defaultReminders?: ReminderRule[];
  icsToken?: string | null;
}

export interface SpacePatch {
  name?: string;
  color?: PaletteColor;
  icon?: string;
  visible?: boolean;
  archivedAt?: number | null;
  sortOrder?: number;
  weeklyTargetMin?: number | null;
  defaultReminders?: ReminderRule[];
  icsToken?: string | null;
}

export interface ProjectDomain {
  id: string;
  spaceId: string;
  name: string;
  color: PaletteColor;
  visible: boolean;
  archivedAt: number | null;
  sortOrder: number;
  weeklyTargetMin: number | null;
  defaultReminders: ReminderRule[];
  createdAt: number;
  updatedAt: number;
  version: number;
  deletedAt: number | null;
}

export interface ProjectInsert {
  /** Client-generated id (creates are offline-safe). */
  id?: string;
  spaceId: string;
  name: string;
  color: PaletteColor;
  visible?: boolean;
  archivedAt?: number | null;
  sortOrder?: number;
  weeklyTargetMin?: number | null;
  defaultReminders?: ReminderRule[];
}

export interface ProjectPatch {
  name?: string;
  color?: PaletteColor;
  visible?: boolean;
  archivedAt?: number | null;
  sortOrder?: number;
  weeklyTargetMin?: number | null;
  defaultReminders?: ReminderRule[];
}

export interface SpacesRepo {
  list(): Promise<SpaceDomain[]>;
  listWithProjects(): Promise<{ space: SpaceDomain; projects: ProjectDomain[] }[]>;
  find(id: string): Promise<SpaceDomain | null>;
  insert(data: SpaceInsert): Promise<SpaceDomain>;
  update(id: string, patch: SpacePatch): Promise<SpaceDomain | null>;
  softDelete(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  /** Permanent delete — children cascade via spaces.id FKs (space delete). */
  hardDelete(id: string): Promise<void>;
  projects(): ProjectRepo;
}

export interface ProjectRepo {
  list(spaceId?: string): Promise<ProjectDomain[]>;
  find(id: string): Promise<ProjectDomain | null>;
  findIncludingDeleted(id: string): Promise<ProjectDomain | null>;
  insert(data: ProjectInsert): Promise<ProjectDomain>;
  update(id: string, patch: ProjectPatch): Promise<ProjectDomain | null>;
  softDelete(id: string): Promise<void>;
  restore(id: string): Promise<void>;
}

function spaceRow(r: Selectable<SpacesTable>): SpaceDomain {
  return {
    id: r.id,
    kind: SpaceKindSchema.parse(r.kind),
    name: r.name,
    color: PaletteColorSchema.parse(r.color),
    icon: r.icon,
    visible: r.visible === 1,
    archivedAt: r.archived_at,
    sortOrder: r.sort_order,
    weeklyTargetMin: r.weekly_target_min,
    defaultReminders: parseJson(r.default_reminders, ReminderRuleSchema.array()),
    icsToken: r.ics_token,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

function projectRow(r: Selectable<ProjectsTable>): ProjectDomain {
  return {
    id: r.id,
    spaceId: r.space_id,
    name: r.name,
    color: PaletteColorSchema.parse(r.color),
    visible: r.visible === 1,
    archivedAt: r.archived_at,
    sortOrder: r.sort_order,
    weeklyTargetMin: r.weekly_target_min,
    defaultReminders: parseJson(r.default_reminders, ReminderRuleSchema.array()),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    version: r.version,
    deletedAt: r.deleted_at,
  };
}

export function spacesRepo(ctx: ScopedCtx): SpacesRepo {
  const { db, userId } = ctx;
  const base = () => db.selectFrom('spaces').where('user_id', '=', userId);

  async function updateSpace(id: string, patch: SpacePatch): Promise<SpaceDomain | null> {
    const set: Record<string, unknown> = { updated_at: nowMs() };
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.color !== undefined) set.color = patch.color;
    if (patch.icon !== undefined) set.icon = patch.icon;
    if (patch.visible !== undefined) set.visible = bi(patch.visible);
    if (patch.archivedAt !== undefined) set.archived_at = patch.archivedAt;
    if (patch.sortOrder !== undefined) set.sort_order = patch.sortOrder;
    if (patch.weeklyTargetMin !== undefined) set.weekly_target_min = patch.weeklyTargetMin;
    if (patch.defaultReminders !== undefined) set.default_reminders = serializeJson(patch.defaultReminders);
    if (patch.icsToken !== undefined) set.ics_token = patch.icsToken;
    const updated = await db
      .updateTable('spaces')
      .set({ ...set, version: (eb) => eb('version', '+', 1) })
      .where('user_id', '=', userId)
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirst();
    return updated ? spaceRow(updated) : null;
  }

  const project: ProjectRepo = {
    list: async (spaceId?: string): Promise<ProjectDomain[]> => {
      let q = db.selectFrom('projects').where('user_id', '=', userId).where('deleted_at', 'is', null);
      if (spaceId) q = q.where('space_id', '=', spaceId);
      const rows = await q.orderBy('sort_order').orderBy('created_at').selectAll().execute();
      return rows.map(projectRow);
    },
    find: async (id: string): Promise<ProjectDomain | null> => {
      const r = await db
        .selectFrom('projects')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      return r ? projectRow(r) : null;
    },
    findIncludingDeleted: async (id: string): Promise<ProjectDomain | null> => {
      const r = await db
        .selectFrom('projects')
        .selectAll()
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .executeTakeFirst();
      return r ? projectRow(r) : null;
    },
    insert: async (data: ProjectInsert): Promise<ProjectDomain> => {
      const row = await db
        .insertInto('projects')
        .values({
          id: data.id ?? newRowId(),
          user_id: userId,
          space_id: data.spaceId,
          name: data.name,
          color: data.color,
          visible: data.visible === undefined ? 1 : bi(data.visible),
          archived_at: data.archivedAt ?? null,
          sort_order: data.sortOrder ?? 0,
          weekly_target_min: data.weeklyTargetMin ?? null,
          default_reminders: serializeJson(data.defaultReminders ?? []),
          created_at: nowMs(),
          updated_at: nowMs(),
          deleted_at: null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert project failed');
      return projectRow(row);
    },
    update: async (id: string, patch: ProjectPatch): Promise<ProjectDomain | null> => {
      const set: Record<string, unknown> = { updated_at: nowMs() };
      if (patch.name !== undefined) set.name = patch.name;
      if (patch.color !== undefined) set.color = patch.color;
      if (patch.visible !== undefined) set.visible = bi(patch.visible);
      if (patch.archivedAt !== undefined) set.archived_at = patch.archivedAt;
      if (patch.sortOrder !== undefined) set.sort_order = patch.sortOrder;
      if (patch.weeklyTargetMin !== undefined) set.weekly_target_min = patch.weeklyTargetMin;
      if (patch.defaultReminders !== undefined) set.default_reminders = serializeJson(patch.defaultReminders);
      const row = await db
        .updateTable('projects')
        .set({ ...set, version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .returningAll()
        .executeTakeFirst();
      return row ? projectRow(row) : null;
    },
    softDelete: async (id: string): Promise<void> => {
      await db
        .updateTable('projects')
        .set({ deleted_at: nowMs(), updated_at: nowMs() })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    restore: async (id: string): Promise<void> => {
      await db
        .updateTable('projects')
        .set({ deleted_at: null, updated_at: nowMs(), version: (eb) => eb('version', '+', 1) })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
  };

  return {
    list: async () => {
      const rows = await base().where('deleted_at', 'is', null).orderBy('sort_order').selectAll().execute();
      return rows.map(spaceRow);
    },
    listWithProjects: async () => {
      const spaces = await base().where('deleted_at', 'is', null).orderBy('sort_order').selectAll().execute();
      const projects = await db
        .selectFrom('projects')
        .selectAll()
        .where('user_id', '=', userId)
        .where('deleted_at', 'is', null)
        .execute();
      return spaces.map((space) => ({
        space: spaceRow(space),
        projects: projects.filter((p) => p.space_id === space.id).map(projectRow),
      }));
    },
    find: async (id: string): Promise<SpaceDomain | null> => {
      const r = await base().where('id', '=', id).where('deleted_at', 'is', null).selectAll().executeTakeFirst();
      return r ? spaceRow(r) : null;
    },
    insert: async (data: SpaceInsert): Promise<SpaceDomain> => {
      const row = await db
        .insertInto('spaces')
        .values({
          id: data.id ?? newRowId(),
          user_id: userId,
          kind: data.kind,
          name: data.name,
          color: data.color,
          icon: data.icon,
          visible: data.visible === undefined ? 1 : bi(data.visible),
          archived_at: data.archivedAt ?? null,
          sort_order: data.sortOrder ?? 0,
          weekly_target_min: data.weeklyTargetMin ?? null,
          default_reminders: serializeJson(data.defaultReminders ?? []),
          ics_token: data.icsToken ?? null,
          created_at: nowMs(),
          updated_at: nowMs(),
          deleted_at: null,
        })
        .returningAll()
        .executeTakeFirst();
      if (!row) throw new Error('insert space failed');
      return spaceRow(row);
    },
    update: updateSpace,
    softDelete: async (id: string): Promise<void> => {
      await db
        .updateTable('spaces')
        .set({ deleted_at: nowMs(), updated_at: nowMs() })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    restore: async (id: string): Promise<void> => {
      await db
        .updateTable('spaces')
        .set({ deleted_at: null, updated_at: nowMs() })
        .where('user_id', '=', userId)
        .where('id', '=', id)
        .execute();
    },
    hardDelete: async (id: string): Promise<void> => {
      await db.deleteFrom('spaces').where('user_id', '=', userId).where('id', '=', id).execute();
    },
    projects: () => project,
  };
}
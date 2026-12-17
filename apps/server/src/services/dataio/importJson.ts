import type { ExportData, WeeklyReportData } from '@prime/contracts';
import { ApiError, ExportDataSchema, newId } from '@prime/contracts';
import { dataioRepo, type TaskRowInsert } from '../../repos/dataio.ts';
import type { ServiceCtx } from '../context.ts';

export interface ImportCounts {
  spaces: number;
  projects: number;
  tasks: number;
  events: number;
  routines: number;
  blocks: number;
}

function counts(data: ExportData): ImportCounts {
  return {
    spaces: data.spaces.length,
    projects: data.projects.length,
    tasks: data.tasks.length,
    events: data.events.length,
    routines: data.routines.length,
    blocks: data.blocks.length,
  };
}

/** `POST /import/json/preview` — validate + count without touching the DB. */
export function previewJson(data: ExportData): ImportCounts {
  return counts(ExportDataSchema.parse(data));
}

async function hasUserData(ctx: ServiceCtx): Promise<boolean> {
  const [spaces, tasks, events, routines, blocks] = await Promise.all([
    ctx.repos.spaces.list(),
    ctx.repos.tasks.list(),
    ctx.repos.events.list(),
    ctx.repos.routines.list(),
    ctx.repos.blocks.list(),
  ]);
  return spaces.length + tasks.length + events.length + routines.length + blocks.length > 0;
}

/** `POST /import/json` — merge (409 if data exists) or replace into the account. */
export async function importJson(
  ctx: ServiceCtx,
  data: ExportData,
  mode: 'merge' | 'replace',
): Promise<ImportCounts> {
  const parsed = ExportDataSchema.parse(data);
  if (mode === 'replace') {
    const imported = await ctx.db.transaction().execute(async (trx) => {
      const scoped = { db: trx, userId: ctx.userId };
      await dataioRepo(scoped).wipeUserData();
      return insertAll(scoped, parsed);
    });
    return imported;
  }
  if (await hasUserData(ctx)) {
    throw new ApiError(
      'conflict',
      'Account already has data — import with ?mode=replace to wipe it first',
    );
  }
  const imported = await ctx.db.transaction().execute(async (trx) => {
    return insertAll({ db: trx, userId: ctx.userId }, parsed);
  });
  return imported;
}

interface InsertCounts {
  spaces: number;
  projects: number;
  tasks: number;
  events: number;
  routines: number;
  blocks: number;
}

async function insertAll(
  scoped: { db: Parameters<typeof dataioRepo>[0]['db']; userId: string },
  data: ExportData,
): Promise<InsertCounts> {
  const repo = dataioRepo(scoped);
  const inserted = { spaces: 0, projects: 0, tasks: 0, events: 0, routines: 0, blocks: 0 };

  const spaceIds = new Map<string, string>();
  for (const s of data.spaces) spaceIds.set(s.id, newId());
  const projectIds = new Map<string, string>();
  for (const p of data.projects) projectIds.set(p.id, newId());
  const taskIds = new Map<string, string>();
  for (const t of data.tasks) taskIds.set(t.id, newId());
  const eventIds = new Map<string, string>();
  for (const e of data.events) eventIds.set(e.id, newId());
  const routineIds = new Map<string, string>();
  for (const r of data.routines) routineIds.set(r.id, newId());
  const blockIds = new Map<string, string>();
  for (const b of data.blocks) blockIds.set(b.id, newId());
  const activityIds = new Map<string, string>();
  for (const a of data.taskActivity) activityIds.set(a.id, newId());
  const timeEntryIds = new Map<string, string>();
  for (const t of data.timeEntries) timeEntryIds.set(t.id, newId());
  const reportIds = new Map<string, string>();
  for (const r of data.weeklyReports) reportIds.set(r.id, newId());

  // References only remap when the target id was created in THIS import; a
  // foreign/missing id maps to null so cross-tenant FKs can never be written.
  const map = (m: Map<string, string>, id: string | null): string | null =>
    id == null ? null : (m.get(id) ?? null);

  for (const s of data.spaces) {
    await repo.insertSpace({
      id: spaceIds.get(s.id) ?? newId(),
      kind: s.kind,
      name: s.name,
      color: s.color,
      icon: s.icon,
      visible: s.visible,
      sortOrder: s.sortOrder,
      weeklyTargetMin: s.weeklyTargetMin,
      defaultReminders: s.defaultReminders,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      version: s.version,
    });
    inserted.spaces++;
  }
  for (const p of data.projects) {
    const spaceId = map(spaceIds, p.spaceId);
    if (spaceId == null) continue;
    await repo.insertProject({
      id: projectIds.get(p.id) ?? newId(),
      spaceId,
      name: p.name,
      color: p.color,
      visible: p.visible,
      sortOrder: p.sortOrder,
      weeklyTargetMin: p.weeklyTargetMin,
      defaultReminders: p.defaultReminders,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      version: p.version,
    });
    inserted.projects++;
  }
  for (const r of data.routines) {
    const spaceId = map(spaceIds, r.spaceId);
    if (spaceId == null) continue;
    await repo.insertRoutine({
      id: routineIds.get(r.id) ?? newId(),
      spaceId,
      projectId: map(projectIds, r.projectId),
      title: r.title,
      mode: r.mode,
      schedule: r.schedule as unknown[],
      estimateMin: r.estimateMin,
      priority: r.priority,
      remindersMode: r.remindersMode,
      reminders: r.reminders,
      noteTemplate: r.noteTemplate as unknown[],
      defaultNotesMd: r.defaultNotesMd,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      version: r.version,
    });
    inserted.routines++;
  }
  for (const t of data.tasks) {
    const spaceId = map(spaceIds, t.spaceId);
    if (spaceId == null) continue;
    const row: TaskRowInsert = {
      id: taskIds.get(t.id) ?? newId(),
      spaceId,
      projectId: map(projectIds, t.projectId),
      title: t.title,
      notesMd: t.notesMd,
      templateValues: t.templateValues,
      estimateMin: t.estimateMin,
      startAt: t.startAt,
      endAt: t.endAt,
      deadlineAt: t.deadlineAt,
      deadlineAllDay: t.deadlineAllDay,
      priority: t.priority,
      status: t.status,
      remindersMode: t.remindersMode,
      reminders: t.reminders,
      routineId: map(routineIds, t.routineId),
      occurrenceDate: t.occurrenceDate,
      periodKey: t.periodKey,
      detached: t.detached,
      actualStartAt: t.completion?.startedAt ?? null,
      finishedAt: t.completion?.finishedAt ?? null,
      actualDurationMin: t.completion?.durationMin ?? null,
      reflectionReason: t.completion?.reflectionReason ?? null,
      reflectionText: t.completion?.reflectionText ?? null,
      autoSkipped: t.completion?.autoSkipped ?? false,
      logged: t.completion?.logged ?? false,
      completedAt: null,
      createdAt: t.updatedAt,
      updatedAt: t.updatedAt,
      version: t.version,
    };
    await repo.insertTask(row);
    inserted.tasks++;
  }
  for (const a of data.taskActivity) {
    const taskId = map(taskIds, a.taskId);
    if (taskId == null) continue;
    await repo.insertActivity({
      id: activityIds.get(a.id) ?? newId(),
      taskId,
      at: a.at,
      kind: a.kind,
      data: a.data,
    });
  }
  for (const te of data.timeEntries) {
    const taskId = map(taskIds, te.taskId);
    if (taskId == null) continue;
    await repo.insertTimeEntry({
      id: timeEntryIds.get(te.id) ?? newId(),
      taskId,
      startAt: te.startAt,
      endAt: te.endAt,
      source: te.source,
      createdAt: te.createdAt,
      updatedAt: te.updatedAt,
      version: te.version,
    });
  }
  for (const e of data.events) {
    const spaceId = map(spaceIds, e.spaceId);
    if (spaceId == null) continue;
    const id = eventIds.get(e.id) ?? newId();
    await repo.insertEvent({
      id,
      spaceId,
      projectId: map(projectIds, e.projectId),
      title: e.title,
      notesMd: e.notesMd,
      allDay: e.allDay,
      floating: e.floating,
      busy: e.busy,
      tz: e.tz,
      startAt: e.startAt,
      endAt: e.endAt,
      startLocal: e.startLocal,
      endLocal: e.endLocal,
      startDate: e.startDate,
      endDate: e.endDate,
      recurrence: e.recurrence,
      sinceYear: e.sinceYear,
      sinceLabel: e.sinceLabel,
      remindersMode: e.remindersMode,
      reminders: e.reminders,
      icsUid: e.icsUid,
      seriesParentId: map(eventIds, e.seriesParentId),
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      version: e.version,
    });
    for (const o of e.overrides) {
      await repo.insertEventOverride({
        id: newId(),
        eventId: id,
        occurrenceKey: o.occurrenceKey,
        cancelled: o.cancelled,
        patch: o.patch as Record<string, unknown>,
      });
    }
    inserted.events++;
  }
  for (const b of data.blocks) {
    await repo.insertBlock({
      id: blockIds.get(b.id) ?? newId(),
      kind: b.kind,
      name: b.name,
      weekdays: b.weekdays,
      start: b.start,
      end: b.end,
      confidence: b.confidence,
      source: b.source,
      suppressed: b.suppressed,
      evidence: {},
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
      version: b.version,
    });
    inserted.blocks++;
  }
  for (const r of data.weeklyReports) {
    const remapped = remapReportData(r.data, spaceIds, projectIds, taskIds, routineIds);
    if (remapped == null) continue;
    await repo.insertWeeklyReport({
      id: reportIds.get(r.id) ?? newId(),
      weekStart: r.weekStart,
      fromAt: r.fromAt,
      toAt: r.toAt,
      partial: r.partial,
      generatedAt: r.generatedAt,
      stale: r.stale,
      data: remapped,
      createdAt: r.generatedAt,
      updatedAt: r.generatedAt,
      version: 1,
    });
  }
  return inserted;
}

/** Remap snapshot ids inside a report blob to the freshly imported ids; null
 * when any reference points outside the import (row is dropped). */
function remapReportData(
  data: WeeklyReportData,
  spaceIds: Map<string, string>,
  projectIds: Map<string, string>,
  taskIds: Map<string, string>,
  routineIds: Map<string, string>,
): WeeklyReportData | null {
  const m = (map: Map<string, string>, id: string): string | null => map.get(id) ?? null;
  const bySpace: WeeklyReportData['bySpace'] = [];
  for (const s of data.bySpace) {
    const spaceId = m(spaceIds, s.spaceId);
    if (spaceId == null) return null;
    const projects = [];
    for (const p of s.projects) {
      const projectId = m(projectIds, p.projectId);
      if (projectId == null) return null;
      projects.push({ ...p, projectId });
    }
    bySpace.push({ ...s, spaceId, projects });
  }
  const topUnder = [];
  for (const i of data.estimation.topUnder) {
    const taskId = m(taskIds, i.taskId);
    if (taskId == null) return null;
    topUnder.push({ ...i, taskId });
  }
  const topOver = [];
  for (const i of data.estimation.topOver) {
    const taskId = m(taskIds, i.taskId);
    if (taskId == null) return null;
    topOver.push({ ...i, taskId });
  }
  const routines = [];
  for (const r of data.routines) {
    const routineId = m(routineIds, r.routineId);
    if (routineId == null) return null;
    routines.push({ ...r, routineId });
  }
  const missedList = [];
  for (const x of data.missedList) {
    const taskId = m(taskIds, x.taskId);
    if (taskId == null) return null;
    const routineId = x.routineId == null ? null : m(routineIds, x.routineId);
    if (x.routineId != null && routineId == null) return null;
    missedList.push({ ...x, taskId, routineId });
  }
  return {
    ...data,
    bySpace,
    estimation: { ...data.estimation, topUnder, topOver },
    routines,
    missedList,
  };
}

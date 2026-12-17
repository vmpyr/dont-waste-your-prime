import type { z } from 'zod';
import {
  ExportSettingsSchema,
  ExportSpaceSchema,
  type ActivityKind,
  type BlockDTO,
  type EventDTO,
  type EventOverride,
  type ExportData,
  type ProjectDTO,
  type RoutineDTO,
  type TaskActivityDTO,
  type TimeEntryDTO,
  type WeeklyReportDTO,
} from '@prime/contracts';
import type { BlockDomain } from '../../repos/blocks.ts';
import { dataioRepo } from '../../repos/dataio.ts';
import type { EventDomain } from '../../repos/events.ts';
import type { ProjectDomain, SpaceDomain } from '../../repos/spaces.ts';
import type { RoutineDomain } from '../../repos/routines.ts';
import type { ServiceCtx } from '../context.ts';
import { taskToDto } from '../reports/taskDto.ts';

/** JSON export envelope — the user's full backup (no channels/tokens/sessions). */
export async function exportJson(ctx: ServiceCtx): Promise<ExportData> {
  const settings = await ctx.repos.settings.get();
  const repo = dataioRepo({ db: ctx.db, userId: ctx.userId });
  const [spaceRows, tasks, activity, timeEntries, events, routines, blocks, weeklyReports] =
    await Promise.all([
      ctx.repos.spaces.listWithProjects(),
      ctx.repos.tasks.list(),
      repo.listAllActivity(),
      repo.listAllTimeEntries(),
      ctx.repos.events.list(),
      ctx.repos.routines.list(),
      ctx.repos.blocks.list(),
      ctx.repos.weeklyReports.list(),
    ]);

  const dtoCtx = {
    now: ctx.clock.now(),
    tz: settings.timezone,
    boundaries: settings.dayBoundaries,
    missedGraceMin: settings.missedGraceMin,
    autoSkipAfterMin: settings.autoSkipAfterMin,
  };

  const spaces: ExportData['spaces'] = spaceRows.map(({ space, projects }) => ({
    ...spaceDto(space),
    projects: projects.map(projectDto),
  }));
  const projects: ProjectDTO[] = spaceRows.flatMap(({ projects: ps }) => ps.map(projectDto));

  const eventOverrides: EventOverride[] = [];
  const eventDtos: EventDTO[] = [];
  for (const ev of events) {
    const overrides = await ctx.repos.events.overrides().listForEvent(ev.id);
    eventOverrides.push(...overrides.map((o) => ({ occurrenceKey: o.occurrenceKey, cancelled: o.cancelled, patch: o.patch })));
    eventDtos.push(eventDto(ev, overrides.map((o) => ({ occurrenceKey: o.occurrenceKey, cancelled: o.cancelled, patch: o.patch }))));
  }

  return {
    format: 'prime-export',
    version: 1,
    exportedAt: ctx.clock.now(),
    // Re-validate through the export schemas so feed tokens never leak.
    settings: ExportSettingsSchema.parse(settings),
    spaces,
    projects,
    tasks: tasks.map((t) => taskToDto(t, dtoCtx)),
    taskActivity: activity.map(activityDto),
    timeEntries: timeEntries.map(timeEntryDto),
    events: eventDtos,
    eventOverrides,
    routines: routines.map(routineDto),
    blocks: blocks.map(blockDto),
    weeklyReports: weeklyReports.map(reportDto),
  };
}

function spaceDto(s: SpaceDomain): Omit<z.infer<typeof ExportSpaceSchema>, 'projects'> {
  return {
    id: s.id,
    kind: s.kind,
    name: s.name,
    color: s.color,
    icon: s.icon,
    visible: s.visible,
    archivedAt: s.archivedAt,
    sortOrder: s.sortOrder,
    weeklyTargetMin: s.weeklyTargetMin,
    defaultReminders: s.defaultReminders,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    version: s.version,
  };
}

function projectDto(p: ProjectDomain): ProjectDTO {
  return {
    id: p.id,
    spaceId: p.spaceId,
    name: p.name,
    color: p.color,
    visible: p.visible,
    archivedAt: p.archivedAt,
    sortOrder: p.sortOrder,
    weeklyTargetMin: p.weeklyTargetMin,
    defaultReminders: p.defaultReminders,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    version: p.version,
  };
}

function eventDto(e: EventDomain, overrides: EventOverride[]): EventDTO {
  return {
    id: e.id,
    spaceId: e.spaceId,
    projectId: e.projectId,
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
    seriesParentId: e.seriesParentId,
    overrides,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
    version: e.version,
  };
}

function routineDto(r: RoutineDomain): RoutineDTO {
  return {
    id: r.id,
    spaceId: r.spaceId,
    projectId: r.projectId,
    title: r.title,
    mode: r.mode,
    schedule: r.schedule,
    estimateMin: r.estimateMin,
    priority: r.priority as 1 | 2 | 3 | 4,
    remindersMode: r.remindersMode,
    reminders: r.reminders,
    noteTemplate: r.noteTemplate,
    defaultNotesMd: r.defaultNotesMd,
    archivedAt: r.archivedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    version: r.version,
  };
}

function blockDto(b: BlockDomain): BlockDTO {
  return {
    id: b.id,
    kind: b.kind,
    name: b.name,
    weekdays: b.weekdays,
    start: b.start,
    end: b.end,
    confidence: b.confidence,
    source: b.source,
    suppressed: b.suppressed,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
    version: b.version,
  };
}

function activityDto(a: { id: string; taskId: string; at: number; kind: ActivityKind; data: Record<string, unknown> | null }): TaskActivityDTO {
  return { id: a.id, taskId: a.taskId, at: a.at, kind: a.kind, data: a.data };
}

function timeEntryDto(t: { id: string; taskId: string; startAt: number; endAt: number | null; source: 'timer' | 'manual'; createdAt: number; updatedAt: number; version: number }): TimeEntryDTO {
  return { id: t.id, taskId: t.taskId, startAt: t.startAt, endAt: t.endAt, source: t.source, createdAt: t.createdAt, updatedAt: t.updatedAt, version: t.version };
}

function reportDto(r: { id: string; weekStart: string; fromAt: number; toAt: number; partial: boolean; generatedAt: number; stale: boolean; data: WeeklyReportDTO['data'] }): WeeklyReportDTO {
  return {
    id: r.id,
    weekStart: r.weekStart,
    fromAt: r.fromAt,
    toAt: r.toAt,
    partial: r.partial,
    generatedAt: r.generatedAt,
    stale: r.stale,
    data: r.data,
  };
}

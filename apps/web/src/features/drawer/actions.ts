// Mutation actions for drawers & modals. Imported by
// register.tsx at boot. Offline-capable; routine schedule edits are
// the only drawer action gated offline (the Schedule section is disabled).
import type { QueryClient } from '@tanstack/react-query';
import {
  archiveRoutine,
  archiveSpace,
  createEvent,
  createProject,
  createRoutine,
  createSpace,
  createTimeEntry,
  deleteEvent,
  deleteProject,
  deleteRoutine,
  deleteSpace,
  deleteTask,
  deleteTimeEntry,
  duplicateTask,
  patchEvent,
  patchProject,
  patchRoutine,
  patchSpace,
  patchTask,
  patchTimeEntry,
  restoreEvent,
  restoreProject,
  restoreRoutine,
  restoreSpace,
  restoreTask,
  unarchiveRoutine,
  type CalendarResponse,
  type EventDTO,
  type ProjectDTO,
  type RoutineDTO,
  type SpaceDTO,
  type TaskDTO,
  type TimeEntryDTO,
} from '@prime/contracts';
import { newId, type EventInstanceDTO } from '@prime/contracts';
import { defineAction, type ActionHandle } from '../../api/actions.ts';
import { enqueue, registerCallbacks, type OutboxItem } from '../../api/outbox.ts';

function forEachQuery<T>(queryClient: QueryClient, root: string, updater: (data: T) => T): void {
  const matches = queryClient.getQueriesData({ queryKey: [root] });
  for (const [key, data] of matches) {
    if (data !== undefined) queryClient.setQueryData(key, updater(data as T));
  }
}
import {
  addSpaceToCaches,
  addTimeEntryInCaches,
  patchEventInCaches,
  patchTaskInCaches,
  patchTimeEntryInCaches,
  reinsertEventInCaches,
  reinsertRoutineInCaches,
  reinsertTaskInAllCaches,
  removeEventFromCaches,
  removeRoutineFromCaches,
  removeSpaceFromCaches,
  removeTaskFromAllCaches,
  removeTimeEntryFromCaches,
  replaceRoutineInAllCaches,
  replaceSpaceInCaches,
  replaceTaskInAllCaches,
} from './optimistic.ts';

const TASK_ROOTS = ['tasks', 'calendar', 'upcoming', 'task'] as const;
const EVENT_ROOTS = ['calendar', 'event'] as const;
const ROUTINE_ROOTS = ['routines', 'routine', 'calendar', 'tasks'] as const;
const SPACE_ROOTS = ['spaces', 'calendar', 'tasks', 'targets'] as const;
const TIME_ENTRY_ROOTS = ['task', 'calendar', 'timer'] as const;

type OutboxBase = Omit<OutboxItem, 'mutationId' | 'createdAt' | 'attempts'>;

/** Enqueue an undo inverse item with a success invalidate (delete undo). */
function enqueueInverse(queryClient: QueryClient, roots: readonly string[], item: OutboxBase): void {
  const mutationId = newId();
  registerCallbacks(mutationId, {
    onSuccess: () => {
      for (const root of roots) queryClient.invalidateQueries({ queryKey: [root] });
    },
  });
  void enqueue({ ...item, mutationId, createdAt: Date.now(), attempts: 0 });
}

// ---- tasks ---------------------------------------------------------------

export const patchTaskAction: ActionHandle<typeof patchTask> = defineAction({
  name: 'patchTask',
  endpoint: patchTask,
  optimistic: (qc, input) => {
    const { params, body } = input as { params: { id: string }; body: Partial<TaskDTO> & { baseVersion?: number } };
    const patch = { ...body };
    delete patch.baseVersion;
patchTaskInCaches(qc, params.id, patch);
  },
  onSuccess: (qc, data, input) => {
    const { params } = input as { params: { id: string } };
    replaceTaskInAllCaches(qc, { ...(data as TaskDTO), id: params.id });
  },
  rollback: (qc) => {
    for (const root of TASK_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...TASK_ROOTS],
});

export const deleteTaskAction: ActionHandle<typeof deleteTask> = defineAction({
  name: 'deleteTask',
  endpoint: deleteTask,
  optimistic: (qc, input) => {
    const { params } = input as { params: { id: string } };
    removeTaskFromAllCaches(qc, params.id);
  },
  inverse: (qc, input) => {
    const { params, snapshot } = input as { params: { id: string }; snapshot?: TaskDTO };
    if (snapshot) reinsertTaskInAllCaches(qc, snapshot);
    enqueueInverse(qc, TASK_ROOTS, {
      path: restoreTask.path,
      method: restoreTask.method,
      body: {},
      params,
    });
  },
  rollback: (qc) => {
    for (const root of TASK_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...TASK_ROOTS],
  labelKey: 'drawer.toast.undo',
});

export const restoreTaskAction: ActionHandle<typeof restoreTask> = defineAction({
  name: 'restoreTask',
  endpoint: restoreTask,
  onSuccess: (qc, data) => replaceTaskInAllCaches(qc, data as TaskDTO),
  rollback: (qc) => {
    for (const root of TASK_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...TASK_ROOTS],
});

export const duplicateTaskAction: ActionHandle<typeof duplicateTask> = defineAction({
  name: 'duplicateTask',
  endpoint: duplicateTask,
  onSuccess: (qc, data) => {
    replaceTaskInAllCaches(qc, data as TaskDTO);
  },
  invalidate: [...TASK_ROOTS],
});

// ---- events --------------------------------------------------------------

export const createEventAction: ActionHandle<typeof createEvent> = defineAction({
  name: 'createEvent',
  endpoint: createEvent,
  optimistic: (qc, input) => {
    const body = input as {
      body: Record<string, unknown> & { id: string; spaceId: string; title: string };
    };
    const draft = body.body;
    if (!draft.id) return;
    const now = Date.now();
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const startAt = (draft.startAt as number | null | undefined) ?? null;
    const endAt = (draft.endAt as number | null | undefined) ?? null;
    const event: EventDTO = {
      id: draft.id,
      spaceId: draft.spaceId,
      projectId: (draft.projectId as string | null | undefined) ?? null,
      title: draft.title,
      notesMd: (draft.notesMd as string | undefined) ?? '',
      allDay: (draft.allDay as boolean | undefined) ?? false,
      floating: (draft.floating as boolean | undefined) ?? false,
      busy: (draft.busy as boolean | undefined) ?? true,
      tz: (draft.tz as string | undefined) ?? tz,
      startAt,
      endAt,
      startLocal: (draft.startLocal as string | null | undefined) ?? null,
      endLocal: (draft.endLocal as string | null | undefined) ?? null,
      startDate: (draft.startDate as string | null | undefined) ?? null,
      endDate: (draft.endDate as string | null | undefined) ?? null,
      recurrence: null,
      sinceYear: null,
      sinceLabel: null,
      remindersMode: (draft.remindersMode as EventDTO['remindersMode']) ?? 'inherit',
      reminders: (draft.reminders as EventDTO['reminders']) ?? [],
      icsUid: null,
      seriesParentId: null,
      overrides: [],
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    const start = startAt ?? Date.now();
    const instance: EventInstanceDTO = {
      key: event.id,
      eventId: event.id,
      spaceId: event.spaceId,
      projectId: event.projectId,
      title: event.title,
      notesMd: event.notesMd,
      allDay: event.allDay,
      floating: event.floating,
      busy: event.busy,
      startAt: start,
      endAt: endAt ?? start,
      startDate: event.startDate,
      endDate: event.endDate,
      recurring: false,
      sinceLabel: null,
      remindersMode: event.remindersMode,
      reminders: event.reminders,
      version: event.version,
    };
    forEachQuery<CalendarResponse>(qc, 'calendar', (data) => {
      const exists = data.eventInstances.some((e) => e.key === instance.key);
      return exists ? data : { ...data, eventInstances: [...data.eventInstances, instance] };
    });
    qc.setQueryData<EventDTO>(['event', event.id], event);
  },
  onSuccess: (qc, data) => patchEventInCaches(qc, data as EventDTO),
  invalidate: [...EVENT_ROOTS],
});

export const patchEventAction: ActionHandle<typeof patchEvent> = defineAction({
  name: 'patchEvent',
  endpoint: patchEvent,
  optimistic: (qc, input) => {
    const { params, body } = input as { params: { id: string }; body: Partial<EventDTO> & { baseVersion?: number } };
    const patch = { ...body };
    delete patch.baseVersion;
const existing = qc.getQueryData<EventDTO>(['event', params.id]);
    if (existing) patchEventInCaches(qc, { ...existing, ...patch, version: existing.version + 1 });
  },
  onSuccess: (qc, data) => patchEventInCaches(qc, data as EventDTO),
  rollback: (qc) => {
    for (const root of EVENT_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...EVENT_ROOTS],
});

export const deleteEventAction: ActionHandle<typeof deleteEvent> = defineAction({
  name: 'deleteEvent',
  endpoint: deleteEvent,
  optimistic: (qc, input) => {
    const { params } = input as { params: { id: string } };
    removeEventFromCaches(qc, params.id);
  },
  inverse: (qc, input) => {
    const { params, snapshot } = input as { params: { id: string }; snapshot?: EventDTO };
    if (snapshot) {
      reinsertEventInCaches(qc, snapshot);
      enqueueInverse(qc, EVENT_ROOTS, {
        path: restoreEvent.path,
        method: restoreEvent.method,
        body: {},
        params,
      });
    }
  },
  rollback: (qc) => {
    for (const root of EVENT_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...EVENT_ROOTS],
  labelKey: 'drawer.toast.undo',
});

// ---- routines ------------------------------------------------------------

export const createRoutineAction: ActionHandle<typeof createRoutine> = defineAction({
  name: 'createRoutine',
  endpoint: createRoutine,
  onSuccess: (qc, data) => {
    const routine = data as RoutineDTO;
    const list = qc.getQueryData<RoutineDTO[]>(['routines']);
    if (list) qc.setQueryData(['routines'], [...list, routine]);
    qc.setQueryData<RoutineDTO>(['routine', routine.id], routine);
  },
  invalidate: [...ROUTINE_ROOTS],
});

function replaceRoutine(qc: QueryClient, data: unknown): void {
  replaceRoutineInAllCaches(qc, data as RoutineDTO);
}

export const patchRoutineAction: ActionHandle<typeof patchRoutine> = defineAction({
  name: 'patchRoutine',
  endpoint: patchRoutine,
  onSuccess: replaceRoutine,
  rollback: (qc) => {
    for (const root of ROUTINE_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...ROUTINE_ROOTS],
});

export const archiveRoutineAction: ActionHandle<typeof archiveRoutine> = defineAction({
  name: 'archiveRoutine',
  endpoint: archiveRoutine,
  onSuccess: replaceRoutine,
  invalidate: [...ROUTINE_ROOTS],
});

export const unarchiveRoutineAction: ActionHandle<typeof unarchiveRoutine> = defineAction({
  name: 'unarchiveRoutine',
  endpoint: unarchiveRoutine,
  onSuccess: replaceRoutine,
  invalidate: [...ROUTINE_ROOTS],
});

export const deleteRoutineAction: ActionHandle<typeof deleteRoutine> = defineAction({
  name: 'deleteRoutine',
  endpoint: deleteRoutine,
  optimistic: (qc, input) => {
    const { params } = input as { params: { id: string } };
    removeRoutineFromCaches(qc, params.id);
  },
  inverse: (qc, input) => {
    const { params, snapshot } = input as { params: { id: string }; snapshot?: RoutineDTO };
    if (snapshot) {
      reinsertRoutineInCaches(qc, snapshot);
      enqueueInverse(qc, ROUTINE_ROOTS, {
        path: restoreRoutine.path,
        method: restoreRoutine.method,
        body: {},
        params,
      });
    }
  },
  rollback: (qc) => {
    for (const root of ROUTINE_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...ROUTINE_ROOTS],
  labelKey: 'drawer.toast.undo',
});

// ---- spaces / projects ---------------------------------------------------

export const createSpaceAction: ActionHandle<typeof createSpace> = defineAction({
  name: 'createSpace',
  endpoint: createSpace,
  optimistic: (qc, input) => {
    const body = input as {
      body: Record<string, unknown> & { id: string; kind: string; name: string; color: string; icon: string };
    };
    const draft = body.body;
    if (!draft.id) return;
    const now = Date.now();
    const space: SpaceDTO = {
      id: draft.id,
      kind: draft.kind as SpaceDTO['kind'],
      name: draft.name,
      color: draft.color as SpaceDTO['color'],
      icon: draft.icon,
      visible: (draft.visible as boolean | undefined) ?? true,
      archivedAt: null,
      sortOrder: (draft.sortOrder as number | undefined) ?? 0,
      weeklyTargetMin: (draft.weeklyTargetMin as number | null | undefined) ?? null,
      defaultReminders: (draft.defaultReminders as SpaceDTO['defaultReminders']) ?? [],
      icsToken: null,
      projects: [],
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    addSpaceToCaches(qc, space);
  },
  onSuccess: (qc, data) => addSpaceToCaches(qc, data as SpaceDTO),
  invalidate: [...SPACE_ROOTS],
});

export const patchSpaceAction: ActionHandle<typeof patchSpace> = defineAction({
  name: 'patchSpace',
  endpoint: patchSpace,
  optimistic: (qc, input) => {
    const { params, body } = input as { params: { id: string }; body: Partial<SpaceDTO> & { baseVersion?: number } };
    const patch = { ...body };
    delete patch.baseVersion;
const existing = qc
      .getQueryData<SpaceDTO[]>(['spaces'])
      ?.find((s) => s.id === params.id);
    if (existing) replaceSpaceInCaches(qc, { ...existing, ...patch, version: existing.version + 1 });
  },
  onSuccess: (qc, data) => replaceSpaceInCaches(qc, data as SpaceDTO),
  invalidate: [...SPACE_ROOTS],
});

export const archiveSpaceAction: ActionHandle<typeof archiveSpace> = defineAction({
  name: 'archiveSpace',
  endpoint: archiveSpace,
  onSuccess: (qc, data) => replaceSpaceInCaches(qc, data as SpaceDTO),
  invalidate: [...SPACE_ROOTS],
});

export const restoreSpaceAction: ActionHandle<typeof restoreSpace> = defineAction({
  name: 'restoreSpace',
  endpoint: restoreSpace,
  onSuccess: (qc, data) => replaceSpaceInCaches(qc, data as SpaceDTO),
  invalidate: [...SPACE_ROOTS],
});

export const deleteSpaceAction: ActionHandle<typeof deleteSpace> = defineAction({
  name: 'deleteSpace',
  endpoint: deleteSpace,
  optimistic: (qc, input) => {
    const { params } = input as { params: { id: string } };
    removeSpaceFromCaches(qc, params.id);
  },
  inverse: (qc, input) => {
    const { snapshot } = input as { params: { id: string }; snapshot?: SpaceDTO };
    if (snapshot) {
      addSpaceToCaches(qc, snapshot);
      enqueueInverse(qc, SPACE_ROOTS, {
        path: createSpace.path,
        method: createSpace.method,
        body: {
          id: snapshot.id,
          kind: snapshot.kind,
          name: snapshot.name,
          color: snapshot.color,
          icon: snapshot.icon,
        },
        params: {},
      });
    }
  },
  invalidate: [...SPACE_ROOTS],
  labelKey: 'drawer.toast.undo',
});

export const createProjectAction: ActionHandle<typeof createProject> = defineAction({
  name: 'createProject',
  endpoint: createProject,
  optimistic: (qc, input) => {
    const { params, body } = input as {
      params: { id: string };
      body: Record<string, unknown> & { id: string; name: string; color: string };
    };
    const draft = body;
    if (!draft.id) return;
    const now = Date.now();
    const project: ProjectDTO = {
      id: draft.id,
      spaceId: params.id,
      name: draft.name,
      color: draft.color as ProjectDTO['color'],
      visible: (draft.visible as boolean | undefined) ?? true,
      archivedAt: null,
      sortOrder: (draft.sortOrder as number | undefined) ?? 0,
      weeklyTargetMin: (draft.weeklyTargetMin as number | null | undefined) ?? null,
      defaultReminders: (draft.defaultReminders as ProjectDTO['defaultReminders']) ?? [],
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    const list = qc.getQueryData<SpaceDTO[]>(['spaces']);
    if (list) {
      qc.setQueryData(
        ['spaces'],
        list.map((s) =>
          s.id === params.id
            ? { ...s, projects: s.projects.some((p) => p.id === project.id) ? s.projects : [...s.projects, project] }
            : s,
        ),
      );
    }
  },
  onSuccess: (qc, data) => {
    const project = data as ProjectDTO;
    const list = qc.getQueryData<SpaceDTO[]>(['spaces']);
    if (list) {
      qc.setQueryData(
        ['spaces'],
        list.map((s) =>
          s.id === project.spaceId ? { ...s, projects: s.projects.some((p) => p.id === project.id) ? s.projects : [...s.projects, project] } : s,
        ),
      );
    }
  },
  invalidate: [...SPACE_ROOTS],
});

export const patchProjectAction: ActionHandle<typeof patchProject> = defineAction({
  name: 'patchProject',
  endpoint: patchProject,
  onSuccess: (qc, data) => {
    const project = data as ProjectDTO;
    const list = qc.getQueryData<SpaceDTO[]>(['spaces']);
    if (list) {
      qc.setQueryData(
        ['spaces'],
        list.map((s) =>
          s.id === project.spaceId
            ? { ...s, projects: s.projects.map((p) => (p.id === project.id ? project : p)) }
            : s,
        ),
      );
    }
  },
  invalidate: [...SPACE_ROOTS],
});

export const deleteProjectAction: ActionHandle<typeof deleteProject> = defineAction({
  name: 'deleteProject',
  endpoint: deleteProject,
  optimistic: (qc, input) => {
    const { params, spaceId } = input as { params: { id: string }; spaceId?: string };
    const list = qc.getQueryData<SpaceDTO[]>(['spaces']);
    if (list && spaceId) {
      qc.setQueryData(
        ['spaces'],
        list.map((s) => (s.id === spaceId ? { ...s, projects: s.projects.filter((p) => p.id !== params.id) } : s)),
      );
    }
  },
  inverse: (qc, input) => {
    const { params, snapshot, spaceId } = input as {
      params: { id: string };
      snapshot?: ProjectDTO;
      spaceId?: string;
    };
    if (snapshot && spaceId) {
      const list = qc.getQueryData<SpaceDTO[]>(['spaces']);
      if (list) {
        qc.setQueryData(
          ['spaces'],
          list.map((s) =>
            s.id === spaceId ? { ...s, projects: [...s.projects, snapshot] } : s,
          ),
        );
      }
      enqueueInverse(qc, SPACE_ROOTS, {
        path: restoreProject.path,
        method: restoreProject.method,
        body: {},
        params,
      });
    }
  },
  invalidate: [...SPACE_ROOTS],
  labelKey: 'drawer.toast.undo',
});

// ---- time entries --------------------------------------------------------

export const createTimeEntryAction: ActionHandle<typeof createTimeEntry> = defineAction({
  name: 'createTimeEntry',
  endpoint: createTimeEntry,
  optimistic: (qc, input) => {
    const { params, body } = input as {
      params: { id: string };
      body: { id?: string; startAt: number; endAt?: number };
    };
    const entry: TimeEntryDTO = {
      id: body.id ?? newId(),
      taskId: params.id,
      startAt: body.startAt,
      endAt: body.endAt ?? null,
      source: 'manual',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
    };
    addTimeEntryInCaches(qc, params.id, entry);
  },
  onSuccess: (qc, data) => {
    const entry = data as TimeEntryDTO;
    addTimeEntryInCaches(qc, entry.taskId, entry);
  },
  rollback: (qc) => {
    for (const root of TIME_ENTRY_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...TIME_ENTRY_ROOTS],
});

export const patchTimeEntryAction: ActionHandle<typeof patchTimeEntry> = defineAction({
  name: 'patchTimeEntry',
  endpoint: patchTimeEntry,
  optimistic: (qc, input) => {
    const { params, body, taskId } = input as {
      params: { id: string };
      body: { startAt?: number; endAt?: number };
      taskId?: string;
    };
    if (taskId) patchTimeEntryInCaches(qc, taskId, params.id, body);
  },
  onSuccess: (qc, data) => {
    const entry = data as TimeEntryDTO;
    patchTimeEntryInCaches(qc, entry.taskId, entry.id, entry);
  },
  rollback: (qc) => {
    for (const root of TIME_ENTRY_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...TIME_ENTRY_ROOTS],
});

export const deleteTimeEntryAction: ActionHandle<typeof deleteTimeEntry> = defineAction({
  name: 'deleteTimeEntry',
  endpoint: deleteTimeEntry,
  optimistic: (qc, input) => {
    const { params, taskId } = input as { params: { id: string }; taskId?: string };
    if (taskId) removeTimeEntryFromCaches(qc, taskId, params.id);
  },
  inverse: (qc, input) => {
    const { snapshot, taskId } = input as {
      params: { id: string };
      snapshot?: TimeEntryDTO;
      taskId?: string;
    };
    if (snapshot && taskId) {
      addTimeEntryInCaches(qc, taskId, snapshot);
      enqueueInverse(qc, TIME_ENTRY_ROOTS, {
        path: createTimeEntry.path,
        method: createTimeEntry.method,
        body: { startAt: snapshot.startAt, endAt: snapshot.endAt ?? undefined },
        params: { id: taskId },
      });
    }
  },
  rollback: (qc) => {
    for (const root of TIME_ENTRY_ROOTS) qc.invalidateQueries({ queryKey: [root] });
  },
  invalidate: [...TIME_ENTRY_ROOTS],
  labelKey: 'drawer.toast.undo',
});

// Timer start/stop live in features/timer/actions.ts (startTimerAction etc.).

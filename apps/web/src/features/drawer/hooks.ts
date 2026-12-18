// Drawer hooks: detail queries, debounced autosave, item-key parsing.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  getEvent,
  getRoutine,
  getTask,
  type CalendarResponse,
  type EventDTO,
  type EventInstanceDTO,
  type RoutineDetailDTO,
  type TaskDTO,
  type TaskDetailDTO,
} from '@prime/contracts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useDrawerFeature } from './state.ts';

interface UpcomingCache {
  days: Array<{ tasks: TaskDTO[] }>;
}

/** Find a cached TaskDTO by id across every task-containing cache. */
function findCachedTask(queryClient: QueryClient, id: string): TaskDTO | undefined {
  const unscheduled = queryClient.getQueryData<TaskDTO[]>(queryKeys.tasksUnscheduled());
  const foundU = unscheduled?.find((t) => t.id === id);
  if (foundU) return foundU;
  const overdue = queryClient.getQueryData<TaskDTO[]>(queryKeys.tasksOverdue());
  const foundO = overdue?.find((t) => t.id === id);
  if (foundO) return foundO;
  const calendars = queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] });
  for (const [, data] of calendars) {
    const found = data?.tasks.find((t) => t.id === id);
    if (found) return found;
  }
  const upcoming = queryClient.getQueriesData<UpcomingCache>({ queryKey: ['upcoming'] });
  for (const [, data] of upcoming) {
    const found = data?.days.flatMap((d) => d.tasks).find((t) => t.id === id);
    if (found) return found;
  }
  return undefined;
}

/** Synthesize an EventDTO from any cached calendar instance for the event. */
function findCachedEvent(queryClient: QueryClient, id: string): EventDTO | undefined {
  const calendars = queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] });
  for (const [, data] of calendars) {
    const inst = data?.eventInstances.find((e) => e.eventId === id);
    if (inst) {
      return {
        id: inst.eventId,
        spaceId: inst.spaceId,
        projectId: inst.projectId,
        title: inst.title,
        notesMd: inst.notesMd,
        allDay: inst.allDay,
        floating: inst.floating,
        busy: inst.busy,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        startAt: inst.startAt,
        endAt: inst.endAt,
        startLocal: null,
        endLocal: null,
        startDate: inst.startDate,
        endDate: inst.endDate,
        recurrence: null,
        sinceYear: null,
        sinceLabel: null,
        remindersMode: inst.remindersMode,
        reminders: inst.reminders,
        icsUid: null,
        seriesParentId: null,
        overrides: [],
        createdAt: inst.startAt,
        updatedAt: inst.startAt,
        version: inst.version,
      };
    }
  }
  return undefined;
}

export function useTaskDetail(id: string | undefined) {
  const queryClient = useQueryClient();
  const idSafe = id ?? '';
  return useQuery({
    queryKey: queryKeys.task(idSafe),
    queryFn: () => api(getTask, { params: { id: idSafe } }).then((r) => r.data),
    enabled: !!id,
    // Open immediately from any cached task while offline; refetch full detail online.
    initialData: id
      ? (() => {
          const found = findCachedTask(queryClient, id);
          return found ? { task: found, activity: [], timeEntries: [] } : undefined;
        })()
      : undefined,
    initialDataUpdatedAt: 0,
  });
}

export function useEventDetail(id: string | undefined) {
  const queryClient = useQueryClient();
  const idSafe = id ?? '';
  return useQuery({
    queryKey: queryKeys.event(idSafe),
    queryFn: () => api(getEvent, { params: { id: idSafe } }).then((r) => r.data),
    enabled: !!id,
    initialData: id ? findCachedEvent(queryClient, id) : undefined,
    initialDataUpdatedAt: 0,
  });
}

export function useRoutineDetail(id: string | undefined) {
  const idSafe = id ?? '';
  return useQuery({
    queryKey: queryKeys.routine(idSafe),
    queryFn: () => api(getRoutine, { params: { id: idSafe } }).then((r) => r.data),
    enabled: !!id,
    // Routine edits (archive/schedule) must be visible when the drawer opens,
    // even when a stale copy was rehydrated from the persisted cache.
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

/** True when `data` looks like a valid detail payload (fixture-mode fallback). */
export function isTaskDetail(data: unknown): data is TaskDetailDTO {
  return !!data && typeof data === 'object' && 'task' in data && (data as { task?: unknown }).task != null;
}

export function isEvent(data: unknown): data is EventDTO {
  return !!data && typeof data === 'object' && 'id' in data && 'recurrence' in data;
}

export function isRoutineDetail(data: unknown): data is RoutineDetailDTO {
  return !!data && typeof data === 'object' && 'id' in data && 'stats' in data;
}

/**
 * Debounced autosave: field edits accumulate in a
 * pending patch; `run` fires after 600ms of inactivity.
 */
export function useDebouncedAutosave(enabled: boolean, run: (body: Record<string, unknown>) => void): {
  dirty: boolean;
  savedTick: number;
  markDirty: (patch: Record<string, unknown>) => void;
} {
  const [dirty, setDirty] = useState(false);
  const [savedTick, setSavedTick] = useState(0);
  const [revision, setRevision] = useState(0);
  const pendingRef = useRef<Record<string, unknown> | null>(null);
  const runRef = useRef(run);
  const enabledRef = useRef(enabled);

  // Keep the latest run identity for the debounce timer without re-arming it.
  useEffect(() => {
    runRef.current = run;
  }, [run]);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  const markDirty = useCallback((patch: Record<string, unknown>) => {
    pendingRef.current = { ...pendingRef.current, ...patch };
    setDirty(true);
    // Bump revision so a burst of keystrokes re-arms the debounce (600ms after
    // the LAST edit, not the first).
    setRevision((r) => r + 1);
  }, []);

  useEffect(() => {
    if (!dirty || !enabled) return;
    const id = setTimeout(() => {
      const body = pendingRef.current;
      pendingRef.current = null;
      setDirty(false);
      if (body && Object.keys(body).length > 0) {
        runRef.current(body);
        setSavedTick(Date.now());
      }
    }, 600);
    return () => clearTimeout(id);
  }, [dirty, enabled, revision]);

  // Flush any pending patch synchronously on unmount so closing a drawer within
  // the debounce window never loses the user's edits.
  useEffect(() => {
    return () => {
      const body = pendingRef.current;
      if (body && Object.keys(body).length > 0 && enabledRef.current) {
        pendingRef.current = null;
        runRef.current(body);
      }
    };
  }, []);

  return { dirty, savedTick, markDirty };
}

export type ParsedItem =
  | { kind: 'task'; id: string }
  | { kind: 'event'; id: string; occurrence?: string }
  | { kind: 'routine'; id: string };

/** Parse `task:<id>` | `event:<key>` (eventId[@occurrence]) | `routine:<id>`. */
export function parseItem(item: string | undefined): ParsedItem | null {
  if (!item) return null;
  const [kind, rest] = item.split(':');
  if (!rest) return null;
  if (kind === 'task') return { kind: 'task', id: rest };
  if (kind === 'routine') return { kind: 'routine', id: rest };
  if (kind === 'event') {
    const [id, occurrence] = rest.split('@');
    if (!id) return null;
    return occurrence ? { kind: 'event', id, occurrence } : { kind: 'event', id };
  }
  return null;
}

/** EventDrawer item-key → event id + occurrence date (if recurring). */
export function parseEventKey(key: string): { id: string; occurrence?: string } {
  const [id, occurrence] = key.split('@');
  return { id: id ?? key, occurrence };
}

/** The live occurrence instance for an occurrence-scoped event drawer. */
export function useEventOccurrence(id: string, occurrence: string | undefined): EventInstanceDTO | undefined {
  const queryClient = useQueryClient();
  return useMemo(() => {
    if (!occurrence) return undefined;
    const key = `${id}@${occurrence}`;
    const caches = queryClient.getQueriesData({ queryKey: ['calendar'] }) as Array<
      [unknown, { eventInstances?: EventInstanceDTO[] } | undefined]
    >;
    for (const [, data] of caches) {
      const inst = data?.eventInstances?.find((e) => e.key === key);
      if (inst) return inst;
    }
    return undefined;
  }, [queryClient, id, occurrence]);
}

/** Store access for the new-routine draft (create flow). */
export function useNewRoutineDraft(): ReturnType<typeof useDrawerFeature.getState>['newRoutineDraft'] {
  return useDrawerFeature((s) => s.newRoutineDraft);
}

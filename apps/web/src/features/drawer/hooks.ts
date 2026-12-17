// Drawer hooks: detail queries, debounced autosave, item-key parsing.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getEvent,
  getRoutine,
  getTask,
  type EventDTO,
  type EventInstanceDTO,
  type RoutineDetailDTO,
  type TaskDetailDTO,
} from '@prime/contracts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { useDrawerFeature } from './state.ts';

export function useTaskDetail(id: string | undefined) {
  const idSafe = id ?? '';
  return useQuery({
    queryKey: queryKeys.task(idSafe),
    queryFn: () => api(getTask, { params: { id: idSafe } }).then((r) => r.data),
    enabled: !!id,
  });
}

export function useEventDetail(id: string | undefined) {
  const idSafe = id ?? '';
  return useQuery({
    queryKey: queryKeys.event(idSafe),
    queryFn: () => api(getEvent, { params: { id: idSafe } }).then((r) => r.data),
    enabled: !!id,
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
  const pendingRef = useRef<Record<string, unknown> | null>(null);
  const runRef = useRef(run);

  // Keep the latest run identity for the debounce timer without re-arming it.
  useEffect(() => {
    runRef.current = run;
  }, [run]);

  const markDirty = useCallback((patch: Record<string, unknown>) => {
    pendingRef.current = { ...pendingRef.current, ...patch };
    setDirty(true);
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
  }, [dirty, enabled]);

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

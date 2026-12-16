// Drag-hint pipeline: at drag start fetch `GET /scheduling/context` (60s query
// cache), post to the scheduling worker, keep the bands in a store; the overlay
// layer renders them and the floating drag label appends quality + top reason.
import { useEffect } from 'react';
import { create } from 'zustand';
import {
  getSchedulingContext,
  type CalendarResponse,
  type EpochMs,
  type Interval,
  type LocalDate,
  type QualityBand,
  type ReasonChip,
  type SchedulingContext,
  type TaskDTO,
  type TaskDetailDTO,
  type UserSettings,
} from '@prime/contracts';
import { addDays, dayStartInstant, nightIntervals } from '@prime/core';
import { api } from '../../api/client.ts';
import { useOnline } from '../../hooks/useOnline.ts';
import { useDrag } from '../../state/drag.ts';
import { queryClient } from '../../app/queryClient.ts';
import { router } from '../../app/router.tsx';
import { calendarNow } from '../calendar/now.ts';
import { registerDragLabelAnnotator } from '../calendar/drag/label.ts';
import { bandAt } from './bands.ts';
import { dragAnnotatorText } from './copy.ts';
import { fixtureSchedulingContext } from './fixture.ts';
import type { DragComputeResult, DragTask } from './workerCompute.ts';
import i18n from '../../i18n/index.ts';

const FIXTURES = import.meta.env.VITE_FIXTURES === '1';

export type DragHintsStatus = 'idle' | 'loading' | 'ready' | 'offline';

interface DragHintsState {
  bands: QualityBand[];
  reasons: ReasonChip[];
  status: DragHintsStatus;
  setResult: (bands: QualityBand[], reasons: ReasonChip[]) => void;
  setStatus: (status: DragHintsStatus) => void;
  reset: () => void;
}

export const useDragHints = create<DragHintsState>((set) => ({
  bands: [],
  reasons: [],
  status: 'idle',
  setResult: (bands, reasons) => set({ bands, reasons, status: 'ready' }),
  setStatus: (status) => set({ status }),
  reset: () => set({ bands: [], reasons: [], status: 'idle' }),
}));

let worker: Worker | null = null;
let requestId = 0;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../../workers/scheduling.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; result: DragComputeResult }>) => {
      if (e.data && e.data.id === requestId) {
        useDragHints.getState().setResult(e.data.result.bands, e.data.result.reasons);
      }
    };
  }
  return worker;
}

/** Settings needed to anchor the visible range (falls back to defaults). */
function settingsAndTz(): { tz: string; settings: UserSettings | undefined } {
  const settings = queryClient.getQueryData<UserSettings>(['settings']);
  return { tz: settings?.timezone ?? 'UTC', settings };
}

function defaultBoundaries(): UserSettings['dayBoundaries'] {
  return {
    perWeekday: false,
    default: { start: '08:00', end: '00:00' },
    days: {
      1: { start: '08:00', end: '00:00' },
      2: { start: '08:00', end: '00:00' },
      3: { start: '08:00', end: '00:00' },
      4: { start: '08:00', end: '00:00' },
      5: { start: '08:00', end: '00:00' },
      6: { start: '08:00', end: '00:00' },
      7: { start: '08:00', end: '00:00' },
    },
  };
}

/** Visible calendar range from the URL (day/week/month). */
export function visibleRange(): { from: EpochMs; to: EpochMs } {
  const { tz, settings } = settingsAndTz();
  const boundaries = settings?.dayBoundaries ?? defaultBoundaries();
  const search = (router.state.location.search ?? {}) as { view?: string; date?: string };
  const today = Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
  const date = (search.date as LocalDate | undefined) ?? today;
  const view = search.view ?? 'week';
  const span = view === 'day' ? 1 : view === 'month' ? 31 : 7;
  const from = dayStartInstant(date, boundaries, tz);
  const to = dayStartInstant(addDays(date, span), boundaries, tz);
  return { from, to };
}

/** Fetch the context for a range (60s query cache), fixture-aware. */
async function fetchContext(range: Interval): Promise<SchedulingContext> {
  if (FIXTURES) return fixtureSchedulingContext(range.from, range.to);
  const key = ['scheduling', 'context', range.from, range.to];
  return queryClient.fetchQuery({
    queryKey: key,
    queryFn: () => api(getSchedulingContext, { query: { from: range.from, to: range.to } }).then((r) => r.data),
    staleTime: 60_000,
  });
}

/** Offline fallback: night + explicit blocks from the cached calendar only. */
function offlineBands(range: Interval): QualityBand[] {
  const { tz, settings } = settingsAndTz();
  const boundaries = settings?.dayBoundaries ?? defaultBoundaries();
  const bands: QualityBand[] = [];
  for (const [, data] of queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] })) {
    for (const b of data?.blocks ?? []) {
      if (b.kind === 'explicit') bands.push({ from: b.startAt, to: b.endAt, quality: 'blocked', label: b.name });
    }
  }
  for (const n of nightIntervals(range.from, range.to, boundaries, tz)) {
    bands.push({ from: n.from, to: n.to, quality: 'blocked', label: 'Night' });
  }
  return bands;
}

/** The dragged task's priority/deadline, when the session references a task. */
function draggedTask(taskId: string | undefined): DragTask | null {
  if (!taskId) return null;
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', taskId]);
  const task: TaskDTO | undefined =
    detail?.task ??
    queryClient
      .getQueriesData<TaskDTO[]>({ queryKey: ['tasks'] })
      .flatMap(([, list]) => list ?? [])
      .find((t) => t.id === taskId);
  if (!task) return null;
  return {
    durationMin: task.estimateMin,
    priority: task.priority,
    deadlineAt: task.deadlineAt ?? undefined,
  };
}

/** Recompute bands when a drag session starts (or the connection returns). */
export function useDragHintsSync(): void {
  const session = useDrag((s) => s.session);
  const online = useOnline();

  useEffect(() => {
    const hints = useDragHints.getState();
    if (!session || !session.durationMin) {
      hints.reset();
      return;
    }
    if (!online) {
      hints.setStatus('offline');
      hints.setResult(offlineBands(visibleRange()), []);
      return;
    }
    hints.setStatus('loading');
    const task = draggedTask(session.taskId);
    const range = visibleRange();
    void fetchContext(range).then((context) => {
      const id = ++requestId;
      getWorker().postMessage({
        id,
        input: {
          context,
          task: {
            durationMin: session.durationMin as number,
            priority: task?.priority ?? 3,
            deadlineAt: task?.deadlineAt,
          },
          now: calendarNow(),
          range,
        },
      });
    });
  }, [session, online]);
}

const fixedT = i18n.getFixedT(null, 'suggest');

/** "Good · Before deadline Fri" for the hovered drop position, or null. */
export function dragLabelSuffix(from: number): string | null {
  const state = useDragHints.getState();
  if (state.status !== 'ready' && state.status !== 'offline') return null;
  const band = bandAt(state.bands, from);
  if (!band) return null;
  const chip = state.reasons[0] ?? null;
  return dragAnnotatorText(band.quality, chip, fixedT);
}

/** Appends the quality + top reason to the floating drag label. */
export function registerHintsAnnotator(): void {
  registerDragLabelAnnotator((from) => dragLabelSuffix(from));
}

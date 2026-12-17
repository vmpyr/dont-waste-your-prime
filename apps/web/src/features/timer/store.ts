// Timer start/switch state: requestStart shows the switch-confirm dialog when
// another timer runs; otherwise starts immediately.
import { create } from 'zustand';
import type { TaskDTO, TimerStateDTO } from '@prime/contracts';
import { queryClient } from '../../app/queryClient.ts';
import { runAction } from '../completion/runAction.ts';
import { startTimerAction, stopTimerAction } from './actions.ts';

export interface PendingStart {
  taskId: string;
  title: string;
}

interface TimerStoreState {
  /** Task waiting for the user to confirm switching away from a running timer. */
  pendingStart: PendingStart | null;
  requestStart: (taskId: string, title?: string) => void;
  cancelSwitch: () => void;
  confirmSwitch: () => void;
}

/** Start a timer for a task; when another timer runs, ask first . */
export function startTimerFor(taskId: string, title?: string): void {
  useTimerStore.getState().requestStart(taskId, title);
}

function resolveTitle(taskId: string): string {
  const timer = queryClient.getQueryData<TimerStateDTO>(['timer']);
  if (timer?.task?.id === taskId) return timer.task.title;
  const list = queryClient.getQueryData<TaskDTO[]>(['tasks', 'unscheduled']);
  return list?.find((t) => t.id === taskId)?.title ?? taskId;
}

export const useTimerStore = create<TimerStoreState>((set, get) => ({
  pendingStart: null,

  requestStart: (taskId, title) => {
    const timer = queryClient.getQueryData<TimerStateDTO>(['timer']);
    if (timer?.task && timer.entry) {
      set({ pendingStart: { taskId, title: title ?? resolveTitle(taskId) } });
    } else {
      runAction(startTimerAction, { body: { taskId } });
    }
  },

  cancelSwitch: () => set({ pendingStart: null }),

  confirmSwitch: () => {
    const { pendingStart } = get();
    if (!pendingStart) return;
    // Stop the running one (time logged, stays in_progress), then start the new.
    runAction(stopTimerAction, { body: { notDone: true } });
    runAction(startTimerAction, { body: { taskId: pendingStart.taskId } });
    set({ pendingStart: null });
  },
}));

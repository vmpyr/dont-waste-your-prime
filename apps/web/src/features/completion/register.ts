// Completion keyboard commands: C = completion for selected,
// Shift+C = instant done (no popover, Undo toast), X = skip selected.
import { registerCommand } from '../../app/commands.ts';
import { queryClient } from '../../app/queryClient.ts';
import type { CalendarResponse, MeResponse, TaskDTO, TaskDetailDTO, TimeEntryDTO } from '@prime/contracts';
import { completeTaskAction, reopenTaskAction } from '../../api/optimistic/tasks.ts';
import i18n from '../../i18n/index.ts';
import { useSelection } from '../../state/selection.ts';
import { useToasts } from '../../state/toasts.ts';
import { useUndo, undoLast } from '../../state/undo.ts';
import { openCompletion, openSkip } from './store.ts';
import { runAction } from './runAction.ts';
import { computeCompletionDefaults } from './useCompletionForm.ts';

function selectedTaskId(): string | null {
  const selection = useSelection.getState().selection;
  return selection?.kind === 'task' ? selection.id: null;
}

/** Locate a task in any cache — drawer detail, backlog, or a calendar view. */
function findTaskAnywhere(taskId: string): TaskDTO | undefined {
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', taskId]);
  if (detail?.task) return detail.task;
  for (const view of ['unscheduled', 'overdue'] as const) {
    const found = queryClient.getQueryData<TaskDTO[]>(['tasks', view])?.find((t) => t.id === taskId);
    if (found) return found;
  }
  const calendars = queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] });
  for (const [, data] of calendars) {
    const found = data?.tasks.find((t) => t.id === taskId);
    if (found) return found;
  }
  return undefined;
}

/** Shift-click / Shift+C instant done: completes with defaults + Undo toast. */
export function instantDone(taskId: string): void {
  const detail = queryClient.getQueryData<TaskDetailDTO>(['task', taskId]);
  const task = detail?.task ?? findTaskAnywhere(taskId);
  if (!task) return;

  const me = queryClient.getQueryData<MeResponse | null>(['me']);
  const settings = me?.settings;
  const entries: TimeEntryDTO[] = detail?.timeEntries ?? [];
  const defaults = computeCompletionDefaults(task, entries, Date.now(), {
    latePrefillMin: settings?.latePrefillMin ?? 360,
    reflectionThreshold: settings?.reflectionThreshold ?? 0.25,
  });

  runAction(completeTaskAction, {
    params: { id: taskId },
    body: { finishedAt: defaults.finishedAt, startedAt: defaults.startedAt, notesMd: task.notesMd ?? '' },
  });

  useUndo.getState().push({
    label: i18n.t('completion:undo'),
    inverse: () => runAction(reopenTaskAction, { params: { id: taskId }, body: {} }),
  });
  useToasts.getState().show({
    variant: 'success',
    message: i18n.t('completion:doneToast', { title: task.title }),
    duration: 8000,
    actions: [{ label: i18n.t('completion:undo'), onClick: () => void undoLast() }],
  });
}

export function register(): void {
  registerCommand({
    id: 'complete.selected',
    labelKey: 'completion:command.selected',
    shortcut: 'c',
    group: 'complete',
    scope: 'global',
    handler: () => {
      const id = selectedTaskId();
      if (id) openCompletion(id);
    },
  });

  registerCommand({
    id: 'complete.instant',
    labelKey: 'completion:command.instant',
    shortcut: 'Shift+c',
    group: 'complete',
    scope: 'global',
    handler: () => {
      const id = selectedTaskId();
      if (id) instantDone(id);
    },
  });

  registerCommand({
    id: 'complete.skip',
    labelKey: 'completion:command.skip',
    shortcut: 'x',
    group: 'complete',
    scope: 'global',
    handler: () => {
      const id = selectedTaskId();
      if (id) openSkip(id);
    },
  });
}

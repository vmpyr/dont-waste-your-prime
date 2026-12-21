// Reopen a done/skipped task and show a toast whose Undo restores the closed state.
import {
  REFLECTION_REASONS,
  type ReflectionReason,
  type SkipReason,
  type TaskDTO,
} from '@prime/contracts';
import {
  completeTaskAction,
  reopenTaskAction,
  skipTaskAction,
} from '../../api/optimistic/tasks.ts';
import i18n from '../../i18n/index.ts';
import { useToasts } from '../../state/toasts.ts';
import { useUndo, undoLast } from '../../state/undo.ts';
import { findTaskAnywhere } from './findTask.ts';
import { runAction } from './runAction.ts';

export function reopenTaskWithUndo(taskId: string, taskSnapshot?: TaskDTO): void {
  const task = taskSnapshot ?? findTaskAnywhere(taskId);
  const prevStatus = task?.status;
  const prevCompletion = task?.completion ?? null;
  const prevNotes = task?.notesMd;
  const prevTemplateValues = task?.templateValues;

  runAction(reopenTaskAction, { params: { id: taskId }, body: {} });

  let inverse: (() => void) | null = null;
  if (prevStatus === 'done' && prevCompletion) {
    const completion = prevCompletion;
    const finishedAt = completion.finishedAt ?? Date.now();
    const startedAt = completion.startedAt ?? finishedAt;
    const reason = completion.reflectionReason;
    const reflectionReason =
      reason != null && (REFLECTION_REASONS as readonly string[]).includes(reason)
        ? (reason as ReflectionReason)
        : undefined;
    inverse = () => {
      runAction(completeTaskAction, {
        params: { id: taskId },
        body: {
          startedAt,
          finishedAt,
          ...(reflectionReason ? { reflectionReason } : {}),
          ...(completion.reflectionText != null
            ? { reflectionText: completion.reflectionText }
            : {}),
          ...(prevNotes != null ? { notesMd: prevNotes } : {}),
          ...(prevTemplateValues != null ? { templateValues: prevTemplateValues } : {}),
        },
      });
    };
  } else if (prevStatus === 'skipped' && prevCompletion) {
    const completion = prevCompletion;
    const reason = (completion.reflectionReason ?? 'no_reason') as SkipReason;
    inverse = () => {
      runAction(skipTaskAction, {
        params: { id: taskId },
        body: {
          reason,
          ...(completion.reflectionText != null ? { text: completion.reflectionText } : {}),
        },
      });
    };
  }

  const hasInverse = inverse != null;
  if (inverse) {
    useUndo.getState().push({ label: i18n.t('completion:undo'), inverse });
  }
  useToasts.getState().show({
    variant: 'default',
    message: i18n.t('completion:reopenedToast', { title: task?.title ?? '' }),
    duration: 6000,
    actions: hasInverse
      ? [{ label: i18n.t('completion:undo'), onClick: () => void undoLast() }]
      : undefined,
  });
}

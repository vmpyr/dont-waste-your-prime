// Drop handler for drag sessions: schedules tasks via the
// registered action, patches events, shows the moved/night toasts with Undo,
// and offers "Apply to following / All" for routine and event occurrences.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { applyMove, type TimeZone } from '@prime/contracts';
import { formatDuration, formatTime } from '@prime/core';
import { api } from '../../../api/client.ts';
import { useAction } from '../../../api/actions.ts';
import { scheduleTaskAction, unscheduleTaskAction } from '../../../api/optimistic/tasks.ts';
import { patchTaskAction } from '../../drawer/actions.ts';
import { calendarMoveEventAction } from '../actions.ts';
import { useToasts } from '../../../state/toasts.ts';
import { undoLast, useUndo } from '../../../state/undo.ts';
import type { DragItemInfo, DropResult } from './controller.ts';
import { isDraggableItem } from './locked.ts';
import { occurrenceDateOf } from './occurrence.ts';

/**
 * Returns a drop callback: pass the dragged item plus the computed drop range.
 * Item is a parameter so callers can build it inside event handlers (Date.now
 * stays out of render).
 */
export function useDropHandler(tz: TimeZone, hour12: boolean) {
  const { t } = useTranslation('calendar');
  const queryClient = useQueryClient();
  const schedule = useAction(scheduleTaskAction);
  const unschedule = useAction(unscheduleTaskAction);
  const patchTask = useAction(patchTaskAction);
  const moveEvent = useAction(calendarMoveEventAction);

  const applyMoveTo = useCallback(
    (taskId: string, scope: 'following' | 'all'): Promise<void> =>
      api(applyMove, { params: { id: taskId }, query: { scope }, body: {} })
        .then(() => queryClient.invalidateQueries({ queryKey: ['calendar'] }))
        .then(() => undefined)
        .catch(() => {
          useToasts.getState().show({ variant: 'danger', message: t('drag.applyMoveFailed'), duration: 8000 });
        }),
    [queryClient, t],
  );

  const applyEventMoveTo = useCallback(
    (eventId: string, occurrence: string, scope: 'following' | 'all', from: number, to: number): void => {
      moveEvent.run({
        params: { id: eventId },
        body: { startAt: from, endAt: to },
        query: scope === 'all' ? { scope: 'all' } : { occurrence, scope },
      });
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
    },
    [moveEvent, queryClient],
  );

  return useCallback(
    (item: DragItemInfo, drop: DropResult) => {
      // Defensive: closed tasks can never be moved/resized (no optimistic toast).
      if (!isDraggableItem(item)) return;
      const { from, to, night } = drop;
      const weekdayKey = `weekday.${Temporal.Instant.fromEpochMilliseconds(from).toZonedDateTimeISO(tz).dayOfWeek}`;
      const day = t(weekdayKey);
      const time = formatTime(from, tz, hour12);

      // Registers the Ctrl/⌘Z + toast-Undo inverse for this drop.
      const pushUndo = () => {
        useUndo.getState().push({
          label: t('drag.undo'),
          inverse: () => {
            if (item.type === 'task') {
              if (drop.kind === 'schedule' || item.startAt === 0) {
                unschedule.run({ params: { id: item.id } });
              } else {
                schedule.run({
                  params: { id: item.id },
                  body: { startAt: item.startAt, endAt: item.endAt },
                });
              }
            } else {
              const eventId = item.taskId ?? item.id;
              const occurrence = occurrenceDateOf(item.occurrenceKey);
              moveEvent.run({
                params: { id: eventId },
                body: { startAt: item.startAt, endAt: item.endAt },
                query: occurrence ? { occurrence, scope: 'this' } : { scope: 'all' },
              });
            }
          },
        });
      };

      const movedLabel =
        drop.kind === 'resize'
          ? t('drag.resized', {
              title: item.title,
              duration: formatDuration(Math.max(1, Math.round((to - from) / 60000))),
            })
          : drop.kind === 'schedule'
            ? t('drag.scheduled', { title: item.title, day, time })
            : t('drag.moved', { title: item.title, day, time });

      if (item.type === 'task') {
        // Occurrences: move this one and mark it detached (scope=this) so
        // "apply to following/all" works and routine edits skip it.
        if (item.routineId && item.occurrenceKey) {
          patchTask.run({ params: { id: item.id }, query: { scope: 'this' }, body: { startAt: from, endAt: to } });
        } else {
          schedule.run({ params: { id: item.id }, body: { startAt: from, endAt: to } });
        }
        pushUndo();

        // Routine occurrence → offer to apply the move to following/all.
        if (item.routineId && item.occurrenceKey) {
          useToasts.getState().show({
            variant: 'default',
            message: movedLabel,
            duration: 8000,
            actions: [
              {
                label: t('drag.applyFollowing'),
                onClick: () => void applyMoveTo(item.id, 'following'),
              },
              { label: t('drag.applyAll'), onClick: () => void applyMoveTo(item.id, 'all') },
            ],
          });
        } else if (night) {
          useToasts.getState().show({
            variant: 'warning',
            message: t('drag.night'),
            duration: 8000,
            actions: [{ label: t('drag.undo'), onClick: () => void undoLast() }],
          });
        } else {
          useToasts.getState().show({
            variant: 'success',
            message: movedLabel,
            duration: 6000,
            actions: [{ label: t('drag.undo'), onClick: () => void undoLast() }],
          });
        }
        return;
      }

      // Event move (occurrence or series).
      const eventId = item.taskId ?? item.id;
      const occurrence = occurrenceDateOf(item.occurrenceKey);
      moveEvent.run({
        params: { id: eventId },
        body: { startAt: from, endAt: to },
        query: occurrence ? { occurrence, scope: 'this' } : { scope: 'all' },
      });
      pushUndo();

      if (occurrence) {
        useToasts.getState().show({
          variant: 'default',
          message: movedLabel,
          duration: 8000,
          actions: [
            {
              label: t('drag.applyFollowing'),
              onClick: () => applyEventMoveTo(eventId, occurrence, 'following', from, to),
            },
            {
              label: t('drag.applyAll'),
              onClick: () => applyEventMoveTo(eventId, occurrence, 'all', from, to),
            },
          ],
        });
      } else if (night) {
        useToasts.getState().show({
          variant: 'warning',
          message: t('drag.night'),
          duration: 6000,
          actions: [{ label: t('drag.undo'), onClick: () => void undoLast() }],
        });
      } else {
        useToasts.getState().show({
          variant: 'success',
          message: movedLabel,
          duration: 6000,
          actions: [{ label: t('drag.undo'), onClick: () => void undoLast() }],
        });
      }
    },
    [tz, hour12, t, schedule, unschedule, patchTask, moveEvent, applyMoveTo, applyEventMoveTo],
  );
}
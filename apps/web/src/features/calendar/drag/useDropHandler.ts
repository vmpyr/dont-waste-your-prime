// Drop handler for drag sessions: schedules tasks via the
// registered action, patches events, shows the moved/night toasts with Undo,
// and offers "Apply to following / All" for routine occurrences.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { applyMove, type TimeZone } from '@prime/contracts';
import { formatTime } from '@prime/core';
import { api } from '../../../api/client.ts';
import { useAction } from '../../../api/actions.ts';
import { scheduleTaskAction, unscheduleTaskAction } from '../../../api/optimistic/tasks.ts';
import { calendarMoveEventAction } from '../actions.ts';
import { useToasts } from '../../../state/toasts.ts';
import type { DragItemInfo, DropResult } from './controller.ts';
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
  const moveEvent = useAction(calendarMoveEventAction);

  const applyMoveTo = useCallback(
    (taskId: string, scope: 'following' | 'all'): Promise<void> =>
      api(applyMove, { params: { id: taskId }, query: { scope }, body: {} })
        .then(() => queryClient.invalidateQueries({ queryKey: ['calendar'] }))
        .then(() => undefined),
    [queryClient],
  );

  return useCallback(
    (item: DragItemInfo, drop: DropResult) => {
      const { from, to, night } = drop;
      const when = (ms: number) =>
        `${t(`weekday.${Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(tz).dayOfWeek}`)} ${formatTime(ms, tz, hour12)}`;

      const undoRestore = () => {
        if (item.startAt === 0) {
          unschedule.run({ params: { id: item.id } });
        } else {
          schedule.run({
            params: { id: item.id },
            body: { startAt: item.startAt, endAt: item.endAt },
          });
        }
      };

      if (item.type === 'task') {
        const params = { id: item.id };
        schedule.run({ params, body: { startAt: from, endAt: to } });

        const movedLabel = t('drag.moved', { title: item.title, day: when(from) });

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
            actions: [{ label: t('drag.undo'), onClick: undoRestore }],
          });
        } else {
          useToasts.getState().show({ variant: 'success', message: movedLabel, duration: 6000 });
        }
        return;
      }

      // Event move (occurrence or series).
      const eventId = item.taskId ?? item.id;
      const occurrence = occurrenceDateOf(item.occurrenceKey);
      moveEvent.run({
        params: { id: eventId },
        body: { startAt: from, endAt: to },
        query: occurrence ? { occurrence, scope: 'this' } : { scope: 'this' },
      });
      if (night) {
        useToasts.getState().show({ variant: 'warning', message: t('drag.night'), duration: 6000 });
      }
    },
    [tz, hour12, t, schedule, unschedule, moveEvent, applyMoveTo],
  );
}

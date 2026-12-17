// Keyboard "Move to…" dialog: pick a date + start time, keep the
// duration. Keyboard alternative to drag-and-drop.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalDate, TimeZone, Weekday } from '@prime/contracts';
import { toInstant } from '@prime/core';
import { DateInput, Dialog, TimeInput } from '../../../ui/index.ts';
import { useAction } from '../../../api/actions.ts';
import { scheduleTaskAction } from '../../../api/optimistic/tasks.ts';
import { calendarMoveEventAction } from '../actions.ts';
import type { DragItemInfo } from './controller.ts';
import { occurrenceDateOf } from './occurrence.ts';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: DragItemInfo | null;
  tz: TimeZone;
  weekStart: Weekday;
  defaultDate: LocalDate;
}

export function MoveToDialog({ open, onOpenChange, item, tz, weekStart, defaultDate }: Props) {
  const { t } = useTranslation('calendar');
  // Remounted per open (CalendarScreen keys it) so initial state is fresh.
  const [date, setDate] = useState<LocalDate>(() => (item ? initialDate(item, tz) : defaultDate));
  const [time, setTime] = useState<string>(() => (item ? initialTime(item, tz) : '09:00'));
  const schedule = useAction(scheduleTaskAction);
  const moveEvent = useAction(calendarMoveEventAction);

  function apply(): void {
    if (!item) return;
    const from = toInstant(date, time, tz);
    const to = from + item.durationMin * 60000;
    if (item.type === 'task') {
      schedule.run({ params: { id: item.id }, body: { startAt: from, endAt: to } });
    } else {
      const occurrence = occurrenceDateOf(item.occurrenceKey);
      moveEvent.run({
        params: { id: item.taskId ?? item.id },
        body: { startAt: from, endAt: to },
        query: occurrence ? { occurrence, scope: 'this' } : { scope: 'this' },
      });
    }
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('moveTo.title')}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={() => onOpenChange(false)}>
            {t('moveTo.cancel')}
          </button>
          <button type="button" className="btn btn--primary" onClick={apply}>
            {t('moveTo.apply')}
          </button>
        </>
      }
    >
      <div className="cal-move">
        <label className="field">
          <span className="field__label">{t('moveTo.date')}</span>
          <DateInput value={date} onChange={setDate} weekStart={weekStart} />
        </label>
        <label className="field">
          <span className="field__label">{t('moveTo.start')}</span>
          <TimeInput value={time} onChange={setTime} />
        </label>
      </div>
    </Dialog>
  );
}

function initialDate(item: DragItemInfo, tz: TimeZone): LocalDate {
  return Temporal.Instant.fromEpochMilliseconds(item.startAt)
    .toZonedDateTimeISO(tz)
    .toPlainDate()
    .toString() as LocalDate;
}
function initialTime(item: DragItemInfo, tz: TimeZone): string {
  const z = Temporal.Instant.fromEpochMilliseconds(item.startAt).toZonedDateTimeISO(tz);
  return `${String(z.hour).padStart(2, '0')}:${String(z.minute).padStart(2, '0')}`;
}

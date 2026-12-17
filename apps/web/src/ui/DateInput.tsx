import { useState } from 'react';
import type { LocalDate } from '@prime/contracts';
import { formatDayLabel } from '@prime/core/format';
import { Popover } from './Popover.tsx';
import { Icon } from '../icons/sprite.tsx';
import './date-input.css';

function parse(date: LocalDate): Temporal.PlainDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.PlainDate.from({ year: y, month: m, day: d });
}

interface DateInputProps {
  value: LocalDate | null;
  onChange: (value: LocalDate) => void;
  weekStart?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
}

/** Date field with a mini-calendar popover (mini-month style). */
export function DateInput({ value, onChange, weekStart = 1 }: DateInputProps) {
  const today = Temporal.Now.plainDateISO();
  const anchor = value ? parse(value) : today;
  const [month, setMonth] = useState(() => (value ? parse(value) : today));
  const [open, setOpen] = useState(false);

  const firstDay = month.with({ day: 1 });
  const startWeekday = ((firstDay.dayOfWeek - weekStart + 7) % 7) as number;
  const daysInMonth = month.daysInMonth;

  const cells: Array<{ date: Temporal.PlainDate | null }> = [];
  for (let i = 0; i < startWeekday; i++) cells.push({ date: null });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ date: month.with({ day: d }) });

  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const weekdays = WEEKDAY_NAMES.map((_, i) => WEEKDAY_NAMES[(i + weekStart - 1) % 7]);

  const trigger = (
    <button
      type="button"
      className={['di-trigger', open && 'is-open'].filter(Boolean).join(' ')}
      onClick={() => setOpen((o) => !o)}
    >
      <Icon name="calendar" className="i di-trigger__icon" />
      <span className="di-trigger__label">
        {value ? formatDayLabel(value) : formatDayLabel(today.toString() as LocalDate)}
      </span>
      <Icon name="chevron-down" className="i di-trigger__chev" />
    </button>
  );

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      placement="bottom-start"
      content={
        <div className="datepicker">
          <div className="mini-month__head">
            <span>
              {months[month.month - 1]} {month.year}
            </span>
            <span className="mini-month__nav">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(month.subtract({ months: 1 }))}>
                <Icon name="chevron-left" />
              </button>
              <button type="button" aria-label="Next month" onClick={() => setMonth(month.add({ months: 1 }))}>
                <Icon name="chevron-right" />
              </button>
            </span>
          </div>
          <div className="mini-month__grid">
            {weekdays.map((w, i) => (
              <span key={i} className="mini-month__wd">
                {w}
              </span>
            ))}
            {cells.map((cell, i) => {
              const cellDate = cell.date;
              return cellDate ? (
                <button
                  key={i}
                  type="button"
                  className={[
                    'mini-month__day',
                    cellDate.equals(anchor) && 'is-selected',
                    cellDate.equals(today) && 'is-today',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => {
                    onChange(cellDate.toString() as LocalDate);
                    setOpen(false);
                  }}
                >
                  {cellDate.day}
                </button>
              ) : (
                <span key={i} className="mini-month__day" />
              );
            })}
          </div>
        </div>
      }
    />
  );
}
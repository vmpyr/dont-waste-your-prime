// Month view: 6-row grid of day cells with up to 4 chips + "+N more".
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addDays, formatLocalTime, toLocal } from '@prime/core';
import { patchSettings, type LocalDate } from '@prime/contracts';
import { api } from '../../../api/client.ts';
import { queryKeys } from '../../../api/queryKeys.ts';
import { Popover, Switch } from '../../../ui/index.ts';
import { colorProps } from '../../../lib/color.ts';
import type { CalendarContext, DayModel, GridItem } from '../data.ts';
import { useDropHandler } from '../drag/useDropHandler.ts';
import { dragController, type DragItemInfo } from '../drag/controller.ts';
import { useDragLabelFormatter } from '../drag/label.ts';
import { isDraggableItem } from '../drag/locked.ts';
import { sizeClass } from '../block/blockModel.ts';
import { MonthChip } from '../block/MonthChip.tsx';
import { useCalendarDays, useResolvedWeekStart } from '../data.ts';
import { useSettings } from '../../../hooks/useQueries.ts';

export interface MonthViewProps {
  date: LocalDate;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
}

const MAX_CHIPS = 4;

export function MonthView({ date, onOpenItem }: MonthViewProps) {
  const { t } = useTranslation('calendar');
  const weekStart = useResolvedWeekStart();
  const queryClient = useQueryClient();
  const { data: settings } = useSettings();
  const monthRef = useRef<HTMLDivElement>(null);

  const dates = useMemo(() => {
    const d = Temporal.PlainDate.from(date).with({ day: 1 });
    const delta = (d.dayOfWeek - weekStart + 7) % 7;
    const first = d.subtract({ days: delta });
    return Array.from({ length: 42 }, (_, i) => addDays(first.toString(), i));
  }, [date, weekStart]);

  const { days, ctx } = useCalendarDays(dates);

  // Register the 2-D month cells as the drop-target grid so chip drags
  // can retarget another day (kind 'month' keeps the time of day).
  useEffect(() => {
    const root = monthRef.current;
    if (!root) return;
    const cells = Array.from(root.querySelectorAll<HTMLElement>('.month__cell'));
    dragController.registerGrid({
      bodyEl: root,
      columns: cells.map((el) => ({ date: (el.dataset.date ?? '') as LocalDate, el })),
      axisStartH: 0,
      hourPx: 1,
      tz: ctx.tz,
      boundaries: ctx.boundaries,
      granularityMin: ctx.granularityMin,
    });
    return () => dragController.unregisterGrid();
  }, [ctx, days.length]);

  const showRoutines = settings?.monthShowRoutines ?? true;

  const toggle = useMutation({
    mutationFn: (monthShowRoutines: boolean) =>
      api(patchSettings, { body: { monthShowRoutines } }).then((r) => r.data),
    onSuccess: (updated) => queryClient.setQueryData(queryKeys.settings(), updated),
  });

  if (days.length === 0) return null;

  const viewMonth = date.slice(0, 7);
  const weekdays = Array.from({ length: 7 }, (_, i) => ((weekStart + i - 1) % 7) + 1);

  return (
    <div className="cal-month">
      <div className="cal-month__toolbar">
        <label className="cal-month__toggle">
          <Switch
            checked={showRoutines}
            onChange={(v) => toggle.mutate(v)}
            label={t('month.showRoutines')}
          />
          <span>{t('month.showRoutines')}</span>
        </label>
      </div>
      <div className="cal-month__head">
        {weekdays.map((w) => (
          <span key={w}>{t(`weekday.${w}`)}</span>
        ))}
      </div>
      <div className="month" ref={monthRef}>
        {days.map((day) => (
          <MonthCell
            key={day.date}
            day={day}
            ctx={ctx}
            showRoutines={showRoutines}
            viewMonth={viewMonth}
            onOpenItem={onOpenItem}
          />
        ))}
      </div>
    </div>
  );
}

function MonthCell({
  day,
  ctx,
  showRoutines,
  viewMonth,
  onOpenItem,
}: {
  day: DayModel;
  ctx: CalendarContext;
  showRoutines: boolean;
  viewMonth: string;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
}) {
  const { t } = useTranslation('calendar');
  const items = useMemo(() => {
    const list: Array<{ item: GridItem; from: number }> = [];
    for (const b of day.blocks) {
      if (showRoutines && b.item.routineId) {
        // keep
      }
      if (!showRoutines && b.item.routineId) continue;
      list.push({ item: b.item, from: b.from });
    }
    for (const ad of day.allDay) {
      list.push({
        item: {
          id: ad.id,
          type: 'event',
          title: ad.title,
          startAt: day.dayStart,
          endAt: day.dayStart,
          color: ad.color,
          projectColor: ad.projectColor,
          spaceName: '',
          busy: false,
        },
        from: day.dayStart,
      });
    }
    return list.sort((a, b) => a.from - b.from);
  }, [day, showRoutines]);

  const visible = items.slice(0, MAX_CHIPS);
  const overflow = items.length - visible.length;
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <div className="month__cell" data-date={day.date}>
      <div
        className={[
          'month__date',
          day.isToday && 'is-today',
          isOutOfMonth(day, viewMonth) && 'is-out',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <span className="num">{dayNumber(day.date)}</span>
      </div>
      {visible.map(({ item, from }) => (
        <MonthChipSlot
          key={`${item.type}-${item.id}`}
          item={item}
          from={from}
          ctx={ctx}
          onOpen={() => onOpenItem(item.type, item.id)}
        />
      ))}
      {overflow > 0 && (
        <Popover
          open={moreOpen}
          onOpenChange={setMoreOpen}
          placement="bottom-start"
          trigger={
            <button type="button" className="month__more">
              {t('month.more', { count: overflow })}
            </button>
          }
          content={
            <div className="cal-more" aria-label={`${day.date} ${t('month.openDay', { date: day.date })}`}>
              {items.map(({ item, from }) => {
                const cp = colorProps(item.color);
                return (
                  <button
                    key={`${item.type}-${item.id}`}
                    type="button"
                    className="cal-more__row"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenItem(item.type, item.id);
                    }}
                  >
                    <span
                      className={['dot', cp.className].filter(Boolean).join(' ')}
                      style={cp.style}
                    />
                    <span className="cal-more__title">{item.title}</span>
                    <span className="cal-more__time">
                      {formatLocalTime(toLocal(from, ctx.tz).time, ctx.hour12)}
                    </span>
                  </button>
                );
              })}
            </div>
          }
        />
      )}
    </div>
  );
}

function MonthChipSlot({
  item,
  from,
  ctx,
  onOpen,
}: {
  item: GridItem;
  from: number;
  ctx: CalendarContext;
  onOpen: () => void;
}) {
  const durationMin = Math.max(1, Math.round((item.endAt - item.startAt) / 60000));
  const dragItem: DragItemInfo = {
    id: item.id,
    type: item.type,
    title: item.title,
    color: item.color,
    projectColor: item.projectColor,
    startAt: item.startAt,
    endAt: item.endAt,
    durationMin,
    size: sizeClass(durationMin),
    routineId: item.routineId,
    occurrenceKey: item.occurrenceKey,
    taskId: item.eventId,
    status: item.status,
  };
  const dropFor = useDropHandler(ctx.tz, ctx.hour12);
  const formatLabel = useDragLabelFormatter(ctx.tz, ctx.hour12);

  return (
    <MonthChip
      title={item.title}
      time={from}
      color={item.color}
      projectColor={item.projectColor}
      done={item.status === 'done'}
      skipped={item.status === 'skipped'}
      progress={item.status === 'in_progress'}
      icon={item.sinceLabel ? 'cake' : undefined}
      tz={ctx.tz}
      hour12={ctx.hour12}
      onOpen={onOpen}
      onDragStart={(e) => {
        if (!isDraggableItem(dragItem)) return;
        dragController.begin(e.nativeEvent, e.currentTarget as HTMLElement, {
          kind: 'month',
          item: dragItem,
          formatLabel,
          onDrop: (d) => dropFor(dragItem, d),
        });
      }}
    />
  );
}

function isOutOfMonth(day: DayModel, viewMonth: string): boolean {
  return day.date.slice(0, 7) !== viewMonth;
}

function dayNumber(date: LocalDate): string {
  return String(Temporal.PlainDate.from(date).day);
}

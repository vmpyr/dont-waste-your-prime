// Week view: 7 day columns with gutter, night strip, all-day lane.
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalDate, SpaceDTO } from '@prime/contracts';
import { addDays } from '@prime/core';
import { useCalendarNow } from '../now.ts';
import { useUi } from '../../../state/ui.ts';
import {
  elapsedByTaskMap,
  useCalendarDays,
  useResolvedWeekStart,
  weekStartDate,
  type DayModel,
} from '../data.ts';
import { TimeGrid } from '../grid/TimeGrid.tsx';
import { Button, EmptyState, Kbd, Skeleton } from '../../../ui/index.ts';

export interface ViewCommonProps {
  date: LocalDate;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
  onDayClick: (date: LocalDate) => void;
  overlayLayer?: (day: DayModel) => ReactNode;
  spaces?: SpaceDTO[];
  defaultSpaceId: string;
}

export function WeekView({
  date,
  onOpenItem,
  onDayClick,
  overlayLayer,
  spaces,
  defaultSpaceId,
}: ViewCommonProps) {
  const { t } = useTranslation('calendar');
  const weekStart = useResolvedWeekStart();
  const dates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStartDate(date, weekStart), i)),
    [date, weekStart],
  );
  const { days, ctx, nightExpanded, query } = useCalendarDays(dates);
  const now = useCalendarNow(30_000);
  const elapsedByTask = useMemo(
    () => elapsedByTaskMap(query.data?.timeEntries ?? [], now),
    [query.data, now],
  );
  const toggleNight = () => useUi.getState().toggleNight();
  const stripVisible = ctx.nightRender !== 'hidden' || days.some((d) => d.nightItemCount > 0);

  if (days.length === 0) {
    return <CalSkeleton />;
  }

  // First-run week: nothing on the grid → a centered card with the three paths.
  const isEmpty =
    query.status === 'success' && days.every((d) => d.blocks.length === 0);

  return (
    <div style={{ position: 'relative', height: '100%', minWidth: 0 }}>
      <TimeGrid
        days={days}
        ctx={ctx}
        nightExpanded={nightExpanded}
        onToggleNight={toggleNight}
        stripVisible={stripVisible}
        now={now}
        elapsedByTask={elapsedByTask}
        onOpenItem={onOpenItem}
        onDayClick={onDayClick}
        overlayLayer={overlayLayer}
        spaces={spaces}
        defaultSpaceId={defaultSpaceId}
      />
      {isEmpty && (
        <div className="cal-empty-wrap">
          <div className="card">
            <EmptyState
              icon="calendar"
              title={t('empty.title')}
              hint={
                <>
                  {t('empty.hint1')} · {t('empty.hint2')} · {t('empty.hint3')}
                </>
              }
              action={
                <span className="dr-inline">
                  <Button variant="primary" size="sm" onClick={() => useUi.getState().setQuickAddOpen(true)}>
                    {t('empty.action')}
                  </Button>
                  <Kbd>N</Kbd>
                </span>
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function CalSkeleton() {
  return (
    <div className="cal" style={{ '--grid-start': 7 } as CSSProperties}>
      <div className="cal__body" style={{ flex: 'none', height: 'calc(100% - 40px)' }}>
        <div className="cal__gutter" />
        <div className="cal__col" style={{ padding: 8 }}>
          <Skeleton />
          <div style={{ height: 12 }} />
          <Skeleton />
        </div>
      </div>
    </div>
  );
}
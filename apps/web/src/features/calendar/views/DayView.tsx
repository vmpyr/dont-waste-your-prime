// Day view: single widened column with a summary rail on desktop.
import { useMemo, type ReactNode } from 'react';
import type { LocalDate, SpaceDTO } from '@prime/contracts';
import { useCalendarNow } from '../now.ts';
import { useBreakpoint } from '../../../hooks/useBreakpoint.ts';
import { useUi } from '../../../state/ui.ts';
import { elapsedByTaskMap, useCalendarDays, type DayModel } from '../data.ts';
import { TimeGrid } from '../grid/TimeGrid.tsx';
import { DaySummaryRail } from './DaySummaryRail.tsx';
import { CalSkeleton } from './WeekView.tsx';

export interface DayViewProps {
  date: LocalDate;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
  overlayLayer?: (day: DayModel) => ReactNode;
  spaces?: SpaceDTO[];
  defaultSpaceId: string;
}

const DAY_HOUR_PX = 72;

export function DayView({ date, onOpenItem, overlayLayer, spaces, defaultSpaceId }: DayViewProps) {
  const breakpoint = useBreakpoint();
  const dates = useMemo(() => [date], [date]);
  const { days, ctx, nightExpanded, query } = useCalendarDays(dates, DAY_HOUR_PX);
  const now = useCalendarNow(30_000);
  const elapsedByTask = useMemo(
    () => elapsedByTaskMap(query.data?.timeEntries ?? [], now),
    [query.data, now],
  );
  const toggleNight = () => useUi.getState().toggleNight();
  const stripVisible = ctx.nightRender !== 'hidden' || days.some((d) => d.nightItemCount > 0);
  const showRail = breakpoint !== 'mobile';

  if (days.length === 0) {
    return <CalSkeleton />;
  }

  return (
    <div className="cal-day-wrap">
      <div className="cal-day">
        <TimeGrid
          days={days}
          ctx={ctx}
          nightExpanded={nightExpanded}
          onToggleNight={toggleNight}
          stripVisible={stripVisible}
          now={now}
          elapsedByTask={elapsedByTask}
          onOpenItem={onOpenItem}
          onDayClick={() => {}}
          dayMode
          overlayLayer={overlayLayer}
          spaces={spaces}
          defaultSpaceId={defaultSpaceId}
        />
      </div>
      {showRail && (
        <DaySummaryRail
          day={days[0]}
          now={now}
          tz={ctx.tz}
          hour12={ctx.hour12}
          onOpenItem={onOpenItem}
        />
      )}
    </div>
  );
}

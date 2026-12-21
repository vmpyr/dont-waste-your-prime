// Agenda view: chronological list grouped by day with sticky headers.
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { addDays, formatDayLabel, formatDuration, formatRange } from '@prime/core';
import type { LocalDate } from '@prime/contracts';
import { Button, EmptyState, Icon } from '../../../ui/index.ts';
import { blockColorProps } from '../../../lib/color.ts';
import { useUi } from '../../../state/ui.ts';
import { openCompletion } from '../../completion/index.ts';
import { reopenTaskWithUndo } from '../../completion/reopen.ts';
import { instantDone } from '../../completion/register.ts';
import { useCalendarDays } from '../data.ts';

export interface AgendaRow {
  id: string;
  type: 'task' | 'event';
  title: string;
  from: number;
  to: number;
  color: string;
  projectColor: string | null;
  done: boolean;
  skipped: boolean;
  missed: boolean;
  nightPlaced: boolean;
  allDay: boolean;
  spaceName: string;
}

export interface AgendaDay {
  date: LocalDate;
  rows: AgendaRow[];
  isToday: boolean;
  plannedMin: number;
}

export interface AgendaViewProps {
  date: LocalDate;
  onOpenItem: (type: 'task' | 'event', id: string) => void;
}

const AGENDA_DAYS = 30;

export function AgendaView({ date, onOpenItem }: AgendaViewProps) {
  const { t } = useTranslation('calendar');
  const dates = useMemo(
    () => Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(date, i)),
    [date],
  );
  const { days, ctx } = useCalendarDays(dates);

  if (days.length === 0) return null;

  const groups: AgendaDay[] = days
    .map((day) => {
      const rows: AgendaRow[] = [
        ...day.blocks
          .filter((b) => !b.hidden)
          .map((b) => ({
            id: b.item.id,
            type: b.item.type,
            title: b.item.title,
            from: b.from,
            to: b.to,
            color: b.item.color,
            projectColor: b.item.projectColor,
            done: b.item.status === 'done',
            skipped: b.item.status === 'skipped',
            missed: b.item.missed ?? false,
            nightPlaced: b.item.nightPlaced ?? false,
            allDay: false,
            spaceName: joinSpace(b.item.spaceName, b.item.projectName),
          })),
        ...day.allDay.map((a) => ({
          id: a.id,
          type: 'event' as const,
          title: a.title,
          from: day.dayStart,
          to: day.dayStart + 3600000,
          color: a.color,
          projectColor: a.projectColor,
          done: false,
          skipped: false,
          missed: false,
          nightPlaced: false,
          allDay: true,
          spaceName: '',
        })),
      ].sort((a, b) => a.from - b.from);
      return {
        date: day.date,
        rows,
        isToday: day.isToday,
        plannedMin: rows
          .filter((r) => !r.allDay)
          .reduce((sum, r) => sum + Math.max(1, Math.round((r.to - r.from) / 60000)), 0),
      };
    })
    .filter((g) => g.rows.length > 0);

  return (
    <div className="agenda">
      {groups.map((group) => (
        <section key={group.date}>
          <div className="agenda__day">
            {group.isToday
              ? t('agenda.todayHeader', { day: formatDayLabel(group.date) })
              : t('agenda.dayHeader', { day: formatDayLabel(group.date) })}
            {group.plannedMin > 0 && (
              <small>{t('agenda.planned', { duration: formatDuration(group.plannedMin) })}</small>
            )}
          </div>
          {group.rows.map((row) => {
            const cp = blockColorProps(row.color, row.projectColor);
            return (
              <button
                key={`${row.type}-${row.id}`}
                type="button"
                className={[
                  'agenda__row',
                  cp.className,
                  (row.done || row.skipped) && 'agenda__row--done',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={cp.style}
                onClick={(e) => {
                  if (row.type === 'task') {
                    const checkEl = (e.target as HTMLElement | null)?.closest(
                      '.cal-check',
                    ) as HTMLElement | null;
                    if (checkEl) {
                      if (row.done || row.skipped) {
                        reopenTaskWithUndo(row.id);
                      } else if (e.shiftKey) {
                        instantDone(row.id);
                      } else {
                        openCompletion(row.id, checkEl);
                      }
                      return;
                    }
                  }
                  onOpenItem(row.type, row.id);
                }}
              >
                <span className="agenda__time">
                  {row.allDay
                    ? t('agenda.allDay')
                    : formatRange(row.from, row.to, ctx.tz, ctx.hour12)}
                </span>
                <span className="agenda__bar" />
                {row.type === 'task' ? (
                  <span className="cal-check" aria-hidden="true">
                    <Icon name="check" className="i i--check" />
                  </span>
                ) : (
                  <span className="cal-spacer" />
                )}
                <span className="agenda__title-cell">
                  {row.missed && <Icon name="alert-triangle" className="cal-warn" />}
                  {row.nightPlaced && <Icon name="moon" className="cal-muted" />}
                  <span className="agenda__title">{row.title}</span>
                </span>
                {row.spaceName ? (
                  <span className="agenda__chip">
                    <span className="dot" />
                    {row.spaceName}
                  </span>
                ) : (
                  <span />
                )}
                <span className="agenda__dur">
                  {row.allDay
                    ? ''
                    : formatDuration(Math.max(1, Math.round((row.to - row.from) / 60000)))}
                </span>
              </button>
            );
          })}
        </section>
      ))}
      {groups.length === 0 && (
        <div className="cal-agenda-empty">
          <EmptyState
            icon="calendar"
            title={t('agenda.empty')}
            hint={t('agenda.emptyHint')}
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => useUi.getState().setQuickAddOpen(true)}
              >
                {t('empty.action')}
              </Button>
            }
          />
        </div>
      )}
    </div>
  );
}

function joinSpace(space: string, project: string | null | undefined): string {
  return project ? `${space} / ${project}` : space;
}

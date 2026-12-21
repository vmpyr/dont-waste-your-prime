// Overdue tab: missed scheduled tasks, deadline-passed unscheduled tasks and
// routine occurrences in the auto-skip window, each with hover actions
// (Done… · Reschedule · Back to Unscheduled · Skip).
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { SpaceDTO, TaskDTO } from '@prime/contracts';
import { useAction } from '../../api/actions.ts';
import { unscheduleTaskAction } from '../../api/optimistic/tasks.ts';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { EmptyState, Icon, PriorityFlag, Tooltip } from '../../ui/index.ts';
import { colorProps } from '../../lib/color.ts';
import { colorsFor } from '../calendar/data.ts';
import { taskSpaceVisible } from './backlog.ts';
import { autoSkipRemaining, classifyOverdue, groupOverdue, type OverdueGroup } from './overdue.ts';
import { localDateOf, timeMeta, weekdayName, type TFunc } from './labels.ts';
import { openCompletionGuarded, openSkipGuarded, openSuggestGuarded } from './guards.ts';
import { useOverdueTasks } from './useQueries.ts';

const GROUPS: Array<{ key: OverdueGroup; labelKey: string }> = [
  { key: 'missed', labelKey: 'overdue.missed' },
  { key: 'deadline', labelKey: 'overdue.deadline' },
  { key: 'routine', labelKey: 'overdue.routines' },
];

export function OverduePanel() {
  const { t } = useTranslation('sidebar');
  const { data, isLoading, isError, refetch } = useOverdueTasks();
  const { data: spaces } = useSpaces();
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';
  const hour12 = settings?.hour12 ?? false;
  const weekStart = settings?.weekStart ?? 1;
  const now = useNow(60_000);

  const visible = useMemo(
    () => (data ?? []).filter((task) => taskSpaceVisible(task, spaces)),
    [data, spaces],
  );
  const groups = useMemo(() => groupOverdue(visible), [visible]);

  if (isLoading) {
    return (
      <div className="sb-skel-list" aria-hidden="true">
        <span className="skeleton sb-skel__group" />
        <div className="sb-skel">
          <span className="skeleton sb-skel__dot" />
          <span className="sb-skel__lines">
            <span className="skeleton sb-skel__title" />
            <span className="skeleton sb-skel__meta" />
          </span>
        </div>
        <div className="sb-skel">
          <span className="skeleton sb-skel__dot" />
          <span className="sb-skel__lines">
            <span className="skeleton sb-skel__title" />
            <span className="skeleton sb-skel__meta" />
          </span>
        </div>
      </div>
    );
  }

  if (isError && !data) {
    return (
      <div className="banner banner--error sb-banner">
        <Icon name="alert-circle" />
        <div className="banner__body">
          <span className="banner__title">{t('error')}</span>
          <div className="banner__actions">
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => void refetch()}>
              {t('retry')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (visible.length === 0) {
    return <EmptyState icon="check-circle" title={t('empty.overdueTitle')} hint={t('empty.overdueHint')} />;
  }

  return (
    <>
      {GROUPS.map(({ key, labelKey }) =>
        groups[key].length === 0 ? null : (
          <div key={key}>
            <div className="side-group">{t(labelKey)}</div>
            {groups[key].map((task) => (
              <OverdueRow key={task.id} task={task} spaces={spaces} now={now} tz={tz} hour12={hour12} weekStart={weekStart} />
            ))}
          </div>
        ),
      )}
    </>
  );
}

function OverdueRow({
  task,
  spaces,
  now,
  tz,
  hour12,
  weekStart,
}: {
  task: TaskDTO;
  spaces: SpaceDTO[] | undefined;
  now: number;
  tz: string;
  hour12: boolean;
  weekStart: number;
}) {
  const { t } = useTranslation('sidebar');
  const { color } = colorsFor(spaces, task.spaceId, task.projectId);
  const cp = colorProps(color);
  const unschedule = useAction(unscheduleTaskAction);
  const group = classifyOverdue(task);

  const meta = (() => {
    if (group === 'deadline') {
      const date = task.deadlineAt != null ? localDateOf(task.deadlineAt, tz) : null;
      const d = date ? Temporal.PlainDate.from(date) : null;
      const day = date && d ? `${weekdayName(date, t)} ${d.day}` : '';
      return { text: t('overdue.due', { day }), pill: null };
    }
    // Auto-skip only applies to future fixed routine occurrences.
    const pill =
      task.routineId != null && task.autoSkipAt != null && task.autoSkipAt > now
        ? autoSkipLabel(task.autoSkipAt, now, t)
        : null;
    return {
      text: timeMeta(task.startAt, task.estimateMin, tz, hour12, weekStart, now, t),
      pill,
    };
  })();

  const actions: Array<{ icon: 'check-circle' | 'sparkles' | 'inbox' | 'skip-forward'; label: string; run: (el: HTMLElement) => void }> = [
    {
      icon: 'check-circle',
      label: t('overdue.done'),
      run: (el) => void openCompletionGuarded(task.id, el),
    },
    {
      icon: 'sparkles',
      label: t('overdue.reschedule'),
      run: (el) => void openSuggestGuarded(task.id, el),
    },
  ];
  // Routine occurrences have no backlog to unschedule into.
  if (group !== 'deadline' && group !== 'routine') {
    actions.push({
      icon: 'inbox',
      label: t('overdue.backToUnscheduled'),
      run: () => unschedule.run({ params: { id: task.id } }),
    });
  }
  actions.push({
    icon: 'skip-forward',
    label: t('overdue.skip'),
    run: (el) => void openSkipGuarded(task.id, el),
  });

  return (
    <div className={['sb-od-row', cp.className].filter(Boolean).join(' ')} style={cp.style}>
      <span className="sb-od-dot">
        <span className="dot" />
      </span>
      <span className="sb-od-content">
        <span className="sb-od-title">{task.title}</span>
        <span className="sb-od-meta">
          <span className="sb-od-meta__txt">{meta.text}</span>
          {group === 'deadline' && <PriorityFlag priority={task.priority} />}
          {meta.pill && (
            <span className="sb-od-pill">
              <Icon name="clock" />
              {meta.pill}
            </span>
          )}
        </span>
      </span>
      <span className="sb-od-actions">
        {actions.map((action) => (
          <Tooltip key={action.icon} label={action.label}>
            <button
              type="button"
              className="sb-icon-btn"
              aria-label={action.label}
              onClick={(e) => {
                e.stopPropagation();
                action.run(e.currentTarget);
              }}
            >
              <Icon name={action.icon} />
            </button>
          </Tooltip>
        ))}
      </span>
    </div>
  );
}

/** "Auto-skips in 16h" / "Auto-skips in 45m" — rounded down per the design. */
function autoSkipLabel(autoSkipAt: number, now: number, t: TFunc): string {
  const { hours, minutes } = autoSkipRemaining(autoSkipAt, now);
  if (hours >= 1) return t('overdue.autoSkipsInH', { hours });
  return t('overdue.autoSkipsInM', { minutes: Math.max(1, minutes) });
}

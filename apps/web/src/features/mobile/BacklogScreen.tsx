// Mobile Backlog tab: inline add, sort/filter toolbar, "Routines this week"
// flexible-occurrence group and the backlog rows.
// rows are drag sources onto the calendar (long-press) and tap to open.
import { useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { SpaceDTO, TaskDTO } from '@prime/contracts';
import { formatDuration } from '@prime/core';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { Button, DeadlineBadge, Icon, Menu, Popover, PriorityFlag } from '../../ui/index.ts';
import { blockColorProps } from '../../lib/color.ts';
import { colorsFor, useResolvedWeekStart } from '../calendar/data.ts';
import { dragController } from '../calendar/drag/controller.ts';
import { useDragSource } from '../calendar/drag/useDragSource.ts';
import { openCompletion } from '../completion/index.ts';
import { openTaskDrawer } from '../drawer/entries.ts';
import { openSuggest } from '../suggest/index.ts';
import { useQuickAdd } from '../quickadd/store.ts';
import {
  BACKLOG_SORTS,
  groupUnscheduled,
  isBacklogCandidate,
  sortBacklog,
  taskSpaceVisible,
  weekStartOf,
  type BacklogSort,
  type RoutineGroup,
} from '../sidebar/backlog.ts';
import { deadlineInfo } from '../sidebar/labels.ts';
import { useRoutines, useUnscheduledTasks } from '../sidebar/useQueries.ts';

type FilterMap = Set<string>;

/** Default filter: every visible space plus its projects. */
function defaultFilter(spaces: SpaceDTO[] | undefined): FilterMap {
  const out = new Set<string>();
  for (const s of spaces ?? []) {
    if (!s.visible || s.archivedAt != null) continue;
    out.add(s.id);
    for (const p of s.projects) out.add(p.id);
  }
  return out;
}

function toggleFilterItem(filter: FilterMap, id: string, spaces: SpaceDTO[] | undefined): FilterMap {
  const next = new Set(filter);
  const space = spaces?.find((s) => s.id === id);
  if (space) {
    if (next.has(id)) {
      next.delete(id);
      for (const p of space.projects) next.delete(p.id);
    } else {
      next.add(id);
      for (const p of space.projects) next.add(p.id);
    }
  } else if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

function passesFilter(task: TaskDTO, filter: FilterMap): boolean {
  if (!filter.has(task.spaceId)) return false;
  if (task.projectId != null && !filter.has(task.projectId)) return false;
  return true;
}

export default function BacklogScreen() {
  const { t } = useTranslation('mobile');
  const { data, isLoading, isError, refetch } = useUnscheduledTasks();
  const { data: spaces } = useSpaces();
  const { data: routines } = useRoutines();
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';
  const weekStart = useResolvedWeekStart();
  const now = useNow(60_000);
  const missedGraceMin = settings?.missedGraceMin ?? 30;

  const [sort, setSort] = useState<BacklogSort>('priority');
  // null = default filter (every visible space + projects); any set is custom.
  const [filter, setFilter] = useState<FilterMap | null>(null);
  const [openPop, setOpenPop] = useState<'sort' | 'filter' | null>(null);

  const weekStartDate = useMemo(
    () => weekStartOf(Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(), weekStart),
    [tz, weekStart],
  );

  const activeFilter = useMemo(() => filter ?? defaultFilter(spaces), [filter, spaces]);

  const visible = useMemo(
    () =>
      (data ?? []).filter(
        (task) => taskSpaceVisible(task, spaces) && isBacklogCandidate(task, now, missedGraceMin),
      ),
    [data, spaces, now, missedGraceMin],
  );
  const grouped = useMemo(
    () => groupUnscheduled(visible, spaces, routines, weekStartDate),
    [visible, spaces, routines, weekStartDate],
  );

  const spaceOrder = useMemo(() => {
    const order = new Map<string, number>();
    (spaces ?? [])
      .filter((s) => s.archivedAt == null)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .forEach((s, i) => order.set(s.id, i));
    return order;
  }, [spaces]);

  const backlog = useMemo(
    () => sortBacklog(grouped.backlog.filter((task) => passesFilter(task, activeFilter)), sort, spaceOrder),
    [grouped.backlog, activeFilter, sort, spaceOrder],
  );
  const routineGroups = useMemo(
    () => grouped.routines.filter((g) => g.tasks.some((task) => passesFilter(task, activeFilter))),
    [grouped.routines, activeFilter],
  );

  const totalCount = routineGroups.reduce((n, g) => n + g.remaining, 0) + backlog.length;
  const hasAny = grouped.routines.length + grouped.backlog.length > 0;
  const showError = isError && !data;

  return (
    <div className="mw-list">
      <button type="button" className="mw-add" onClick={() => useQuickAdd.getState().openWith('')}>
        <Icon name="plus" />
        {t('backlog.add')}
      </button>

      <div className="mw-toolbar">
        <span className="fs-12 text-3" style={{ fontWeight: 500 }}>
          {t('backlog.sortedBy', { sort: t(`backlog.sort.${sort}`) })}
        </span>
        <span style={{ flex: 1 }} />
        <Popover
          placement="bottom-end"
          open={openPop === 'sort'}
          onOpenChange={(o) => setOpenPop(o ? 'sort' : null)}
          trigger={
            <button type="button" className="tool-btn" aria-label={t('backlog.sortLabel')}>
              <Icon name="sort" />
            </button>
          }
          content={
            <Menu
              items={BACKLOG_SORTS.map((s) => ({
                id: s,
                icon: s === sort ? ('check' as const) : undefined,
                label: t(`backlog.sort.${s}`),
                onSelect: () => {
                  setSort(s);
                  setOpenPop(null);
                },
              }))}
            />
          }
        />
        <Popover
          placement="bottom-end"
          open={openPop === 'filter'}
          onOpenChange={(o) => setOpenPop(o ? 'filter' : null)}
          trigger={
            <button type="button" className="tool-btn" aria-label={t('backlog.filterLabel')}>
              <Icon name="filter" />
            </button>
          }
          content={
            <div className="sb-filter-pop">
              <div className="sb-filter__head">
                {t('backlog.filterLabel')}
                <button type="button" className="sb-filter__clear" onClick={() => setFilter(defaultFilter(spaces))}>
                  {t('backlog.clearFilter')}
                </button>
              </div>
              {(spaces ?? [])
                .filter((s) => s.archivedAt == null)
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((space) => (
                  <div key={space.id}>
                    <FilterItem
                      name={space.name}
                      color={space.color}
                      checked={activeFilter.has(space.id)}
                      onToggle={() => setFilter(toggleFilterItem(activeFilter, space.id, spaces))}
                    />
                    {space.projects.map((p) => (
                      <FilterItem
                        key={p.id}
                        name={p.name}
                        color={space.color}
                        projectColor={p.color}
                        indent
                        checked={activeFilter.has(p.id)}
                        onToggle={() => setFilter(toggleFilterItem(activeFilter, p.id, spaces))}
                      />
                    ))}
                  </div>
                ))}
            </div>
          }
        />
        <span className="badge badge--count">{totalCount}</span>
      </div>

      {isLoading && <BacklogSkeleton />}
      {showError && (
        <div className="banner banner--error" style={{ margin: 12 }}>
          <Icon name="alert-circle" />
          <div className="banner__body">
            <span className="banner__title">{t('backlog.error')}</span>
            <div className="banner__actions">
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                {t('backlog.retry')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {!isLoading && !showError && !hasAny && (
        <div className="mw-emptycard">
          <span className="empty__icon">
            <Icon name="check-circle" className="i i-xl" />
          </span>
          <span className="mw-emptycard__title">{t('backlog.emptyTitle')}</span>
          <span className="mw-emptycard__hint">{t('backlog.emptyHint')}</span>
          <div className="empty__action">
            <Button variant="primary" size="lg" onClick={() => useQuickAdd.getState().openWith('')}>
              {t('backlog.addTask')}
            </Button>
          </div>
        </div>
      )}

      {!isLoading &&
        !showError &&
        hasAny &&
        backlog.length === 0 &&
        routineGroups.length === 0 && (
          <div className="mw-emptycard">
            <span className="mw-emptycard__title">{t('backlog.filteredTitle')}</span>
            <span className="mw-emptycard__hint">{t('backlog.filteredHint')}</span>
            <div className="empty__action">
              <Button variant="secondary" size="sm" onClick={() => setFilter(null)}>
                {t('backlog.clearFilterBtn')}
              </Button>
            </div>
          </div>
        )}

      {!isLoading && !showError && hasAny && (
        <>
          {routineGroups.length > 0 && (
            <>
              <div className="mw-group">{t('backlog.routinesThisWeek')}</div>
              {routineGroups.map((group) => (
                <RoutineRow key={group.routineId} group={group} spaces={spaces} />
              ))}
            </>
          )}
          {backlog.length > 0 && (
            <>
              <div className="mw-group">{t('backlog.group')}</div>
              {backlog.map((task) => (
                <TaskRow key={task.id} task={task} spaces={spaces} tz={tz} weekStart={weekStart} now={now} />
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}

function FilterItem({
  name,
  color,
  projectColor,
  indent,
  checked,
  onToggle,
}: {
  name: string;
  color: string;
  projectColor?: string;
  indent?: boolean;
  checked: boolean;
  onToggle: () => void;
}) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggle();
    }
  };
  const cp = blockColorProps(color, projectColor);
  return (
    <div
      role="checkbox"
      aria-checked={checked}
      tabIndex={0}
      className={['sb-filter-item', indent && 'sb-filter-item--indent'].filter(Boolean).join(' ')}
      onClick={onToggle}
      onKeyDown={onKeyDown}
    >
      <span className={['dot', cp.className].filter(Boolean).join(' ')} style={cp.style} />
      <span className="sb-filter-item__name">{name}</span>
      {checked && <Icon name="check" />}
    </div>
  );
}

function RoutineRow({ group, spaces }: { group: RoutineGroup; spaces: SpaceDTO[] | undefined }) {
  const { t } = useTranslation('mobile');
  const { color, projectColor } = colorsFor(spaces, group.spaceId, group.projectId);
  const cp = blockColorProps(color, projectColor);
  const first = group.tasks[0] as TaskDTO;
  const { onPointerDown } = useDragSource({ kind: 'task', task: first, color, projectColor });

  const total = group.total ?? group.remaining;
  const done = group.total != null ? Math.max(0, group.total - group.remaining) : 0;
  const dots = Array.from({ length: total }, (_, i) => {
    if (i < done) return { background: 'var(--p, var(--c))' };
    if (i < done + group.remaining) return { background: 'var(--p, var(--c))', opacity: 0.35 };
    return { background: 'var(--surface-3)', border: '1px solid var(--border)' };
  });

  return (
    <div
      role="button"
      tabIndex={0}
      className={['mw-row', cp.className].filter(Boolean).join(' ')}
      style={cp.style}
      onPointerDown={onPointerDown}
      onClick={() => {
        if (dragController.shouldSuppressClick()) return;
        void openTaskDrawer(first.id);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void openTaskDrawer(first.id);
        }
      }}
    >
      <span className="mw-row__dot">
        <span className={['dot', projectColor ? 'dot--project' : ''].filter(Boolean).join(' ')} />
      </span>
      <span className="mw-row__content">
        <span className="mw-row__title">{group.title}</span>
        <span className="mw-row__meta">
          {group.total != null
            ? t('backlog.routinesLeft', { remaining: group.remaining, total: group.total })
            : t('backlog.routinesLeftShort', { remaining: group.remaining })}
          <span className="routine-row__dots">
            {dots.map((d, i) => (
              <span key={i} className="dot" style={d} />
            ))}
          </span>
        </span>
      </span>
      <button
        type="button"
        className="mw-row__action"
        aria-label={t('backlog.suggest')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          void openSuggest(first.id);
        }}
      >
        <Icon name="sparkles" />
      </button>
    </div>
  );
}

function TaskRow({
  task,
  spaces,
  tz,
  weekStart,
  now,
}: {
  task: TaskDTO;
  spaces: SpaceDTO[] | undefined;
  tz: string;
  weekStart: number;
  now: number;
}) {
  const { t } = useTranslation('mobile');
  const { color, projectColor } = colorsFor(spaces, task.spaceId, task.projectId);
  const cp = blockColorProps(color, projectColor);
  const { onPointerDown } = useDragSource({ kind: 'task', task, color, projectColor });
  const deadline = task.deadlineAt != null ? deadlineInfo(task.deadlineAt, now, tz, weekStart, t) : null;

  return (
    <div
      role="button"
      tabIndex={0}
      className={['mw-row', cp.className].filter(Boolean).join(' ')}
      style={cp.style}
      onPointerDown={onPointerDown}
      onClick={() => {
        if (dragController.shouldSuppressClick()) return;
        void openTaskDrawer(task.id);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void openTaskDrawer(task.id);
        }
      }}
    >
      <span className="mw-row__dot">
        <span className={['dot', projectColor ? 'dot--project' : ''].filter(Boolean).join(' ')} />
      </span>
      <span className="mw-row__content">
        <span className="mw-row__title">{task.title}</span>
        <span className="mw-row__meta">
          <span className="tnum">{formatDuration(task.estimateMin)}</span>
          {deadline && <DeadlineBadge label={t('backlog.due', { day: deadline.label })} tone={deadline.tone} />}
          <PriorityFlag priority={task.priority} />
        </span>
      </span>
      <button
        type="button"
        className="mw-row__action"
        aria-label={t('upcoming.done')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          openCompletion(task.id);
        }}
      >
        <Icon name="check-circle" />
      </button>
      <button
        type="button"
        className="mw-row__action"
        aria-label={t('backlog.suggest')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          void openSuggest(task.id);
        }}
      >
        <Icon name="sparkles" />
      </button>
    </div>
  );
}

function BacklogSkeleton() {
  return (
    <>
      <div className="skeleton" style={{ height: 40, margin: '8px 16px 4px', borderRadius: 'var(--r-sm)' }} />
      {[0, 1, 2].map((i) => (
        <div key={i} className="mw-row" aria-hidden="true">
          <span className="skeleton" style={{ width: 12, height: 12, borderRadius: '50%', alignSelf: 'flex-start', marginTop: 14 }} />
          <span className="mw-row__content">
            <span className="skeleton" style={{ height: 14, width: '70%' }} />
            <span className="skeleton" style={{ height: 12, width: '40%' }} />
          </span>
          <span className="skeleton" style={{ width: 32, height: 32, borderRadius: 'var(--r-sm)' }} />
        </div>
      ))}
    </>
  );
}

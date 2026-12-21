// Unscheduled tab: inline add, sort/filter toolbar, the "Routines this week"
// flexible-occurrence group and the backlog. Rows are drag sources onto the
// calendar; long lists virtualize inside the shared tab-panel scroll region.
import { useMemo, useState, type KeyboardEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { SpaceDTO, TaskDTO } from '@prime/contracts';
import { formatDuration } from '@prime/core';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { useNow } from '../../hooks/useNow.ts';
import { useUi } from '../../state/ui.ts';
import { useSelection } from '../../state/selection.ts';
import { Button, DeadlineBadge, EmptyState, Icon, Menu, Popover, PriorityFlag, Tooltip } from '../../ui/index.ts';
import { blockColorProps } from '../../lib/color.ts';
import { colorsFor } from '../calendar/data.ts';
import { useDragSource } from '../calendar/drag/useDragSource.ts';
import { dragController } from '../calendar/drag/controller.ts';
import {
  BACKLOG_SORTS,
  groupUnscheduled,
  isBacklogCandidate,
  sortBacklog,
  spaceVisible,
  taskSpaceVisible,
  weekStartOf,
  type BacklogSort,
  type RoutineGroup,
} from './backlog.ts';
import { deadlineInfo } from './labels.ts';
import { openCompletionGuarded, openSuggestGuarded, openTaskDrawerGuarded } from './guards.ts';
import { useRoutines, useUnscheduledTasks } from './useQueries.ts';

const VIRTUALIZE_THRESHOLD = 30;

type FilterMap = Set<string>;

/** Build the default filter: every visible space plus its projects. */
function defaultFilter(spaces: SpaceDTO[] | undefined): FilterMap {
  const out = new Set<string>();
  for (const s of spaces ?? []) {
    if (!spaceVisible(s)) continue;
    out.add(s.id);
    for (const p of s.projects) out.add(p.id);
  }
  return out;
}

function toggleFilterItem(filter: FilterMap, id: string, spaces: SpaceDTO[] | undefined): FilterMap {
  const next = new Set(filter);
  const space = spaces?.find((s) => s.id === id);
  if (space) {
    // Toggling a space cascades to its projects.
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

export function UnscheduledPanel({ scrollRef }: { scrollRef: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation('sidebar');
  const { data, isLoading, isError, refetch } = useUnscheduledTasks();
  const { data: spaces } = useSpaces();
  const { data: routines } = useRoutines();
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';
  const weekStart = settings?.weekStart ?? 1;
  const now = useNow(60_000);

  const [sort, setSort] = useState<BacklogSort>('priority');
  // null = default filter (every visible space + projects); any set is custom.
  const [filter, setFilter] = useState<FilterMap | null>(null);
  const [openPop, setOpenPop] = useState<'sort' | 'filter' | null>(null);

  const weekStartDate = useMemo(
    () => weekStartOf(Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString(), weekStart),
    [tz, weekStart],
  );

  const activeFilter = useMemo(() => filter ?? defaultFilter(spaces), [filter, spaces]);

  const missedGraceMin = settings?.missedGraceMin ?? 30;
  const visible = useMemo(
    () =>
      (data ?? []).filter(
        (task) => taskSpaceVisible(task, spaces) && isBacklogCandidate(task, now, missedGraceMin),
      ),
    [data, spaces, now, missedGraceMin],
  );
  const grouped = useMemo(() => groupUnscheduled(visible, spaces, routines, weekStartDate), [visible, spaces, routines, weekStartDate]);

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

  const hasAny = grouped.routines.length + grouped.backlog.length > 0;

  if (isLoading) return <UnscheduledSkeleton />;

  if (isError && !data) {
    return (
      <div className="banner banner--error sb-banner">
        <Icon name="alert-circle" />
        <div className="banner__body">
          <span className="banner__title">{t('error')}</span>
          <div className="banner__actions">
            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
              {t('retry')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!hasAny) {
    return (
      <>
        <SideAdd />
        <Toolbar sort={sort} openPop={openPop} onOpenPop={setOpenPop} onSort={setSort} filter={activeFilter} spaces={spaces} onFilter={setFilter} />
        <EmptyState
          icon="inbox"
          title={t('empty.backlogTitle')}
          hint={t('empty.backlogHint')}
          action={
            <>
              <Button variant="primary" size="sm" onClick={() => useUi.getState().setQuickAddOpen(true)}>
                {t('empty.addTask')}
              </Button>
            </>
          }
        />
      </>
    );
  }

  if (backlog.length === 0 && routineGroups.length === 0) {
    const spaceName = spaces?.find((s) => activeFilter.has(s.id))?.name ?? '';
    return (
      <>
        <SideAdd />
        <Toolbar sort={sort} openPop={openPop} onOpenPop={setOpenPop} onSort={setSort} filter={activeFilter} spaces={spaces} onFilter={setFilter} />
        <EmptyState
          icon="filter"
          title={t('empty.filteredTitle', { space: spaceName })}
          hint={t('empty.filteredHint', { space: spaceName })}
          action={
            <Button variant="secondary" size="sm" onClick={() => setFilter(null)}>
              {t('empty.clearFilter')}
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <SideAdd />
      <Toolbar
        sort={sort}
        openPop={openPop}
        onOpenPop={setOpenPop}
        onSort={setSort}
        filter={activeFilter}
        spaces={spaces}
        onFilter={setFilter}
      />
      <BacklogList
        scrollRef={scrollRef}
        routineGroups={routineGroups}
        backlog={backlog}
        spaces={spaces}
        tz={tz}
        weekStart={weekStart}
        now={now}
      />
    </>
  );
}

function SideAdd() {
  const { t } = useTranslation('sidebar');
  return (
    <button type="button" className="side-add" onClick={() => useUi.getState().setQuickAddOpen(true)}>
      <Icon name="plus" />
      {t('addBacklog')}
    </button>
  );
}

function Toolbar({
  sort,
  openPop,
  onOpenPop,
  onSort,
  filter,
  spaces,
  onFilter,
}: {
  sort: BacklogSort;
  openPop: 'sort' | 'filter' | null;
  onOpenPop: (p: 'sort' | 'filter' | null) => void;
  onSort: (s: BacklogSort) => void;
  filter: FilterMap;
  spaces: SpaceDTO[] | undefined;
  onFilter: (f: FilterMap) => void;
}) {
  const { t } = useTranslation('sidebar');
  const items = (spaces ?? [])
    .filter((s) => s.archivedAt == null)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="side-toolbar">
      <span className="side-toolbar__label">{t(`sort.${sort}`)}</span>
      <div className="side-toolbar__spacer" />
      <Popover
        placement="bottom-end"
        open={openPop === 'sort'}
        onOpenChange={(o) => onOpenPop(o ? 'sort' : null)}
        trigger={
          <button type="button" className="tool-btn" aria-label={t('sortLabel')}>
            <Icon name="sort" />
          </button>
        }
        content={
          <Menu
            className="sb-sort-menu"
            items={BACKLOG_SORTS.map((s) => ({
              id: s,
              icon: s === sort ? ('check' as const) : undefined,
              label: t(`sort.${s}`),
              onSelect: () => {
                onSort(s);
                onOpenPop(null);
              },
            }))}
          />
        }
      />
      <Popover
        placement="bottom-end"
        open={openPop === 'filter'}
        onOpenChange={(o) => onOpenPop(o ? 'filter' : null)}
        trigger={
          <button type="button" className="tool-btn" aria-label={t('filterLabel')}>
            <Icon name="filter" />
          </button>
        }
        content={
          <div className="sb-filter-pop">
            <div className="sb-filter__head">
              {t('filterLabel')}
              <button
                type="button"
                className="sb-filter__clear"
                onClick={() => onFilter(defaultFilter(spaces))}
              >
                {t('clearFilter')}
              </button>
            </div>
            {items.map((space) => (
              <div key={space.id}>
                <FilterItem
                  name={space.name}
                  color={space.color}
                  checked={filter.has(space.id)}
                  onToggle={() => onFilter(toggleFilterItem(filter, space.id, spaces))}
                />
                {space.projects.map((p) => (
                  <FilterItem
                    key={p.id}
                    name={p.name}
                    color={space.color}
                    projectColor={p.color}
                    indent
                    checked={filter.has(p.id)}
                    onToggle={() => onFilter(toggleFilterItem(filter, p.id, spaces))}
                  />
                ))}
              </div>
            ))}
          </div>
        }
      />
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

function BacklogList({
  scrollRef,
  routineGroups,
  backlog,
  spaces,
  tz,
  weekStart,
  now,
}: {
  scrollRef: RefObject<HTMLDivElement | null>;
  routineGroups: RoutineGroup[];
  backlog: TaskDTO[];
  spaces: SpaceDTO[] | undefined;
  tz: string;
  weekStart: number;
  now: number;
}) {
  const { t } = useTranslation('sidebar');

  type Item =
    | { kind: 'group'; label: string }
    | { kind: 'routine'; group: RoutineGroup }
    | { kind: 'row'; task: TaskDTO };

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    if (routineGroups.length > 0) {
      out.push({ kind: 'group', label: t('group.routinesThisWeek') });
      for (const g of routineGroups) out.push({ kind: 'routine', group: g });
    }
    if (backlog.length > 0) {
      out.push({ kind: 'group', label: t('group.backlog') });
      for (const task of backlog) out.push({ kind: 'row', task });
    }
    return out;
  }, [routineGroups, backlog, t]);

  const virtualize = items.length > VIRTUALIZE_THRESHOLD;
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (items[i]?.kind === 'group' ? 32 : 40),
    overscan: 10,
  });

  const rows = virtualize
    ? virtualizer.getVirtualItems().map((vi) => ({ item: items[vi.index] as Item, vi }))
    : items.map((item, index) => ({ item, vi: { index, start: index * 40, size: 40 } }));

  return (
    <div className="sb-vlist" style={virtualize ? { height: virtualizer.getTotalSize(), position: 'relative' } : undefined}>
      {rows.map(({ item, vi }) => {
        if (item.kind === 'group') {
          return (
            <div
              key={`g-${vi.index}`}
              className="side-group"
              style={virtualize ? { position: 'absolute', top: 0, transform: `translateY(${vi.start}px)`, left: 0, right: 0 } : undefined}
            >
              {item.label}
            </div>
          );
        }
        if (item.kind === 'routine') {
          return (
            <div
              key={`r-${item.group.routineId}`}
              style={virtualize ? { position: 'absolute', top: 0, transform: `translateY(${vi.start}px)`, left: 0, right: 0 } : undefined}
            >
              <RoutineRow group={item.group} spaces={spaces} />
            </div>
          );
        }
        return (
          <div
            key={item.task.id}
            style={virtualize ? { position: 'absolute', top: 0, transform: `translateY(${vi.start}px)`, left: 0, right: 0 } : undefined}
          >
            <TaskRow task={item.task} spaces={spaces} tz={tz} weekStart={weekStart} now={now} />
          </div>
        );
      })}
    </div>
  );
}

function RoutineRow({ group, spaces }: { group: RoutineGroup; spaces: SpaceDTO[] | undefined }) {
  const { t } = useTranslation('sidebar');
  const { color, projectColor } = colorsFor(spaces, group.spaceId, group.projectId);
  const cp = blockColorProps(color, projectColor);
  const first = group.tasks[0] as TaskDTO;
  const { onPointerDown } = useDragSource({ kind: 'task', task: first, color, projectColor });
  const select = useSelection((s) => s.select);

  const total = group.total ?? group.remaining;
  const done = group.total != null ? Math.max(0, group.total - group.remaining) : 0;
  const dots = Array.from({ length: total }, (_, i) => {
    if (i < done) return { style: { background: 'var(--p, var(--c))' } };
    if (i < done + group.remaining) return { style: { background: 'var(--p, var(--c))', opacity: 0.35 } };
    return { style: { background: 'var(--surface-3)', border: '1px solid var(--border)' } };
  });

  return (
    <div
      role="button"
      tabIndex={0}
      className={['side-row', cp.className].filter(Boolean).join(' ')}
      style={cp.style}
      onPointerDown={onPointerDown}
      onClick={() => {
        if (dragController.shouldSuppressClick()) return;
        select({ kind: 'task', id: first.id });
        void openTaskDrawerGuarded(first.id);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select({ kind: 'task', id: first.id });
          void openTaskDrawerGuarded(first.id);
        }
      }}
    >
      <span className="side-row__handle">
        <Icon name="grip-vertical" />
      </span>
      <span className="side-row__dot">
        <span className={['dot', projectColor ? 'dot--project' : ''].filter(Boolean).join(' ')} />
      </span>
      <span className="side-row__content">
        <span className="side-row__title">{group.title}</span>
        <span className="side-row__meta">
          {group.total != null ? t('routinesLeft', { remaining: group.remaining, total: group.total }) : t('routinesLeftShort', { remaining: group.remaining })}
          <span className="routine-row__dots">
            {dots.map((d, i) => (
              <span key={i} className="dot" style={d.style} />
            ))}
          </span>
        </span>
      </span>
      <Tooltip label={t('suggest')}>
        <button
          type="button"
          className="side-row__suggest"
          aria-label={t('suggest')}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            void openSuggestGuarded(first.id, e.currentTarget);
          }}
        >
          <Icon name="sparkles" />
        </button>
      </Tooltip>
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
  const { t } = useTranslation('sidebar');
  const { color, projectColor } = colorsFor(spaces, task.spaceId, task.projectId);
  const cp = blockColorProps(color, projectColor);
  const { onPointerDown } = useDragSource({ kind: 'task', task, color, projectColor });
  const select = useSelection((s) => s.select);
  const selected = useSelection((s) => s.selection);
  const isSelected = selected?.kind === 'task' && selected.id === task.id;

  const deadline = task.deadlineAt != null ? deadlineInfo(task.deadlineAt, now, tz, weekStart, t) : null;

  return (
    <div
      role="button"
      tabIndex={0}
      className={['side-row', cp.className, isSelected && 'is-selected'].filter(Boolean).join(' ')}
      style={cp.style}
      onPointerDown={onPointerDown}
      onClick={() => {
        if (dragController.shouldSuppressClick()) return;
        select({ kind: 'task', id: task.id });
        void openTaskDrawerGuarded(task.id);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select({ kind: 'task', id: task.id });
          void openTaskDrawerGuarded(task.id);
        }
      }}
    >
      <span className="side-row__handle">
        <Icon name="grip-vertical" />
      </span>
      <span className="side-row__dot">
        <span className={['dot', projectColor ? 'dot--project' : ''].filter(Boolean).join(' ')} />
      </span>
      <span className="side-row__content">
        <span className="side-row__title">{task.title}</span>
        <span className="side-row__meta">
          <span>{formatDuration(task.estimateMin)}</span>
          {deadline && <DeadlineBadge label={t('due', { day: deadline.label })} tone={deadline.tone} />}
          <PriorityFlag priority={task.priority} />
        </span>
      </span>
      <Tooltip label={t('overdue.done')}>
        <button
          type="button"
          className="side-row__complete"
          aria-label={t('overdue.done')}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            void openCompletionGuarded(task.id, e.currentTarget);
          }}
        >
          <Icon name="check-circle" />
        </button>
      </Tooltip>
      <Tooltip label={t('suggest')}>
        <button
          type="button"
          className="side-row__suggest"
          aria-label={t('suggest')}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            void openSuggestGuarded(task.id, e.currentTarget);
          }}
        >
          <Icon name="sparkles" />
        </button>
      </Tooltip>
    </div>
  );
}

function UnscheduledSkeleton() {
  return (
    <div className="sb-skel-list" aria-hidden="true">
      <span className="skeleton sb-skel__group" />
      <div className="sb-skel">
        <span className="skeleton sb-skel__dot" />
        <span className="sb-skel__lines">
          <span className="skeleton sb-skel__title" />
          <span className="skeleton sb-skel__meta" />
        </span>
        <span className="skeleton sb-skel__btn" />
      </div>
      <div className="sb-skel">
        <span className="skeleton sb-skel__dot" />
        <span className="sb-skel__lines">
          <span className="skeleton sb-skel__title" />
          <span className="skeleton sb-skel__meta" />
        </span>
        <span className="skeleton sb-skel__btn" />
      </div>
      <span className="skeleton sb-skel__group" />
      <div className="sb-skel">
        <span className="skeleton sb-skel__dot" />
        <span className="sb-skel__lines">
          <span className="skeleton sb-skel__title" />
          <span className="skeleton sb-skel__meta" />
        </span>
        <span className="skeleton sb-skel__btn" />
      </div>
    </div>
  );
}

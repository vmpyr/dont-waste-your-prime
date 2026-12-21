// Plan day/week review: mode bar replaces the top bar, ghosts on the
// grid (client-only until accept), and the proposals panel groups rows by day.
// URL `plan=day|week` starts the review; Esc cancels, Enter accepts selected.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { acceptPlan, rejectSuggestion, type LocalDate } from '@prime/contracts';
import { addDays, formatDayLabel, formatRange, toInstant } from '@prime/core';
import { formatDateRange } from '../../lib/format.ts';
import { blockColorProps } from '../../lib/color.ts';
import { api } from '../../api/client.ts';
import { queryClient } from '../../app/queryClient.ts';
import { router } from '../../app/router.tsx';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { usePlan } from '../../state/plan.ts';
import { useToasts } from '../../state/toasts.ts';
import { useUndo, undoLast } from '../../state/undo.ts';
import { Button, Checkbox, DateInput, Dialog, Icon, Menu, Popover, TimeInput } from '../../ui/index.ts';
import { colorsFor, weekStartDate } from '../calendar/data.ts';
import { runAction } from '../completion/runAction.ts';
import { clearPlanParam } from './commands.ts';
import { ReasonChips } from './ReasonChips.tsx';
import { fixturePlanAccept, patchTaskUnplaced } from './fixture.ts';
import { acceptAllPlacements, acceptPlacements, usePlanSession, type PlanRow, type UnfitRow } from './planSession.ts';
import { usePlanProposals, usePlanTasks } from './useQueries.ts';
import i18n from '../../i18n/index.ts';

const FIXTURES = import.meta.env.VITE_FIXTURES === '1';

interface PlanFiltersState {
  onlyHighPriority: boolean;
  onlyDeadlines: boolean;
}

export function PlanReviewHost() {
  const reviewMode = usePlan((s) => s.reviewMode);
  const scope = usePlan((s) => s.scope);
  const [filters, setFilters] = useState<PlanFiltersState>({ onlyHighPriority: false, onlyDeadlines: false });
  const seededRef = useRef(false);
  const { data: spaces } = useSpaces();

  const proposalsQuery = usePlanProposals(scope, filters);
  const { data: tasks } = usePlanTasks();

  // URL plan=<scope> is the source of truth for review mode.
  useEffect(() => {
    const sync = () => {
      const plan = (router.state.location.search as { plan?: string }).plan;
      const st = usePlan.getState();
      if (plan === 'day' || plan === 'week') {
        if (!st.reviewMode || st.scope !== plan) {
          st.startReview(plan);
          seededRef.current = false;
        }
      } else if (st.reviewMode) {
        st.endReview();
        usePlanSession.getState().reset();
        seededRef.current = false;
      }
    };
    sync();
    return router.subscribe('onResolved', sync);
  }, []);

  // Join proposals with task metadata → rows; set ghosts + seed selection.
  useEffect(() => {
    if (!reviewMode) return;
    const data = proposalsQuery.data;
    if (!data || !tasks) return;
    const rows: PlanRow[] = data.proposals.map((p) => {
      const task = tasks.find((x) => x.id === p.taskId);
      const { color, projectColor } = colorsFor(spaces, task?.spaceId ?? '', task?.projectId ?? null);
      return {
        taskId: p.taskId,
        startAt: p.startAt,
        endAt: p.endAt,
        quality: p.quality,
        reasons: p.reasons,
        title: task?.title ?? p.taskId,
        color,
        projectColor,
        durationMin: task?.estimateMin ?? Math.max(1, Math.round((p.endAt - p.startAt) / 60000)),
        routine: task?.routineId != null,
      };
    });
    const unfit: UnfitRow[] = data.unfit.map((u) => {
      const task = tasks.find((x) => x.id === u.taskId);
      return { taskId: u.taskId, title: task?.title ?? u.taskId, reason: u.reason };
    });
    usePlanSession.getState().setResult(rows, unfit);
    usePlan.getState().setGhosts(rows.map((r) => ({ taskId: r.taskId, startAt: r.startAt, endAt: r.endAt })));
    if (!seededRef.current) {
      const st = usePlan.getState();
      for (const r of rows) {
        if (!st.selected.has(r.taskId) && !st.rejected.has(r.taskId)) st.toggleSelected(r.taskId);
      }
      seededRef.current = true;
    }
  }, [reviewMode, proposalsQuery.data, spaces, tasks]);

  const rows = usePlanSession((s) => s.rows);
  const unfit = usePlanSession((s) => s.unfit);
  const selected = usePlan((s) => s.selected);
  const rejected = usePlan((s) => s.rejected);
  const selectedCount = useMemo(
    () => rows.filter((r) => selected.has(r.taskId) && !rejected.has(r.taskId)).length,
    [rows, selected, rejected],
  );

  async function doAccept(placements: Array<{ taskId: string; startAt: number; endAt: number }>): Promise<void> {
    if (placements.length === 0) return;
    if (FIXTURES) {
      fixturePlanAccept(queryClient, placements);
    } else {
      await api(acceptPlan, { body: { placements } });
    }
    const message = i18n.t('plan.accepted', { ns: 'suggest', count: placements.length });
    const undoLabel = i18n.t('popover.undo', { ns: 'suggest' });
    useUndo.getState().push({ label: message, inverse: () => undoAccept(placements) });
    useToasts.getState().show({
      variant: 'success',
      message,
      duration: 8000,
      actions: [{ label: undoLabel, onClick: () => void undoLast() }],
    });
    usePlan.getState().endReview();
    usePlanSession.getState().reset();
    seededRef.current = false;
    if (!FIXTURES) {
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    }
    clearPlanParam();
  }

  function undoAccept(placements: Array<{ taskId: string; startAt: number; endAt: number }>): void {
    for (const p of placements) {
      if (FIXTURES) patchTaskUnplaced(queryClient, p.taskId);
      else runAction('unscheduleTask', { params: { id: p.taskId } });
    }
  }

  function cancel(): void {
    usePlan.getState().endReview();
    usePlanSession.getState().reset();
    seededRef.current = false;
    clearPlanParam();
  }

  // Review-mode keys take precedence over the grid (capture phase).
  useEffect(() => {
    if (!reviewMode) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      if (target instanceof Element && target.matches('input, textarea, [contenteditable="true"]')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        void doAccept(acceptPlacements(rows, selected, rejected));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  if (!reviewMode) return null;
  const count = rows.length;
  return (
    <>
      <ModeBar
        scope={scope ?? 'week'}
        count={count}
        selectedCount={selectedCount}
        isLoading={proposalsQuery.isLoading}
        filters={filters}
        onToggleFilter={(key) => setFilters((f) => ({ ...f, [key]: !f[key] }))}
        onCancel={cancel}
        onAcceptSelected={() => void doAccept(acceptPlacements(rows, selected, rejected))}
        onAcceptAll={() => void doAccept(acceptAllPlacements(rows, rejected))}
      />
      <ProposalsPanel
        rows={rows}
        unfit={unfit}
        isLoading={proposalsQuery.isLoading}
        empty={count === 0 && unfit.length === 0}
      />
    </>
  );
}

// ---- Mode bar (replaces the top bar) ----

function ModeBar({
  scope,
  count,
  selectedCount,
  isLoading,
  filters,
  onToggleFilter,
  onCancel,
  onAcceptSelected,
  onAcceptAll,
}: {
  scope: 'day' | 'week';
  count: number;
  selectedCount: number;
  isLoading: boolean;
  filters: PlanFiltersState;
  onToggleFilter: (key: 'onlyHighPriority' | 'onlyDeadlines') => void;
  onCancel: () => void;
  onAcceptSelected: () => void;
  onAcceptAll: () => void;
}) {
  const { t } = useTranslation('suggest');
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';
  const weekStart = settings?.weekStart ?? 1;
  // The server always plans from "now", so the title must describe the
  // current day/week (not the calendar URL date).
  const today = Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
  const range = useMemo(() => {
    if (scope === 'day') return formatDayLabel(today);
    const ws = weekStartDate(today, weekStart);
    return formatRangeLabel(ws, addDays(ws, 6));
  }, [scope, today, weekStart]);

  return (
    <header className="sg-modebar">
      <span className="sg-modebar__title">{t('plan.title', { range })}</span>
      <span className="sg-modebar__count">
        {isLoading && <span className="spinner" aria-hidden="true" />}
        {t('plan.count', { count })}
      </span>
      <Popover
        placement="bottom-start"
        trigger={
          <button type="button" className="btn btn--ghost btn--icon" aria-label={t('plan.options')}>
            <Icon name="settings" />
          </button>
        }
        content={
          <Menu
            items={[
              {
                id: 'p12',
                label: t('plan.onlyHighPriority'),
                icon: filters.onlyHighPriority ? ('check' as const) : undefined,
                onSelect: () => onToggleFilter('onlyHighPriority'),
              },
              {
                id: 'deadlines',
                label: t('plan.onlyDeadlines'),
                icon: filters.onlyDeadlines ? ('check' as const) : undefined,
                onSelect: () => onToggleFilter('onlyDeadlines'),
              },
            ]}
          />
        }
      />
      <div className="topbar__spacer" />
      <Button variant="ghost" onClick={onCancel}>
        {t('plan.cancel')}
      </Button>
      <Button variant="secondary" disabled={selectedCount === 0} onClick={onAcceptSelected}>
        {t('plan.acceptSelected', { count: selectedCount })}
      </Button>
      <Button variant="primary" disabled={count === 0} onClick={onAcceptAll}>
        {t('plan.acceptAll')}
      </Button>
    </header>
  );
}

// ---- Proposals panel (replaces the drawer) ----

function ProposalsPanel({
  rows,
  unfit,
  isLoading,
  empty,
}: {
  rows: PlanRow[];
  unfit: UnfitRow[];
  isLoading: boolean;
  empty: boolean;
}) {
  const { t } = useTranslation('suggest');
  const { data: settings } = useSettings();
  const tz = settings?.timezone ?? 'UTC';
  const hour12 = settings?.hour12 ?? settings?.resolvedLocale.hour12 ?? false;
  const [segment, setSegment] = useState<'all' | 'backlog' | 'routines'>('all');
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [moving, setMoving] = useState<PlanRow | null>(null);

  const visible = segment === 'all' ? rows : rows.filter((r) => (segment === 'routines' ? r.routine : !r.routine));
  const groups = useMemo(() => groupByDay(visible, tz), [visible, tz]);

  return (
    <aside className="sg-proposals">
      <div className="sg-proposals__head">
        <span className="sg-proposals__title">{t('plan.proposals')}</span>
        <div className="segmented">
          <button
            type="button"
            className={['segmented__item', segment === 'all' && 'is-active'].filter(Boolean).join(' ')}
            onClick={() => setSegment('all')}
          >
            {t('plan.proposals')}
          </button>
          <button
            type="button"
            className={['segmented__item', segment === 'backlog' && 'is-active'].filter(Boolean).join(' ')}
            onClick={() => setSegment('backlog')}
          >
            {t('plan.backlog')}
          </button>
          <button
            type="button"
            className={['segmented__item', segment === 'routines' && 'is-active'].filter(Boolean).join(' ')}
            onClick={() => setSegment('routines')}
          >
            {t('plan.routines')}
          </button>
        </div>
      </div>
      <div className="sg-proposals__body">
        {isLoading && (
          <div className="sg-prop__empty">
            <span className="spinner" aria-hidden="true" />
            <div>{t('plan.computing')}</div>
          </div>
        )}
        {!isLoading && empty && <div className="sg-prop__empty">{t('plan.empty')}</div>}
        {!isLoading && !empty && (
          <>
            {unfit.length > 0 && <UnfitNotice unfit={unfit} />}
            {groups.map(({ day, rows: dayRows }) => (
              <div key={day}>
                <div className="sg-proposals__day">
                  <span>{formatDayLabel(day)}</span>
                </div>
                {dayRows.map((row) => (
                  <div key={row.taskId}>
                    <ProposalRow
                      row={row}
                      tz={tz}
                      hour12={hour12}
                      menuOpen={openMenu === row.taskId}
                      onMenuToggle={() => setOpenMenu(openMenu === row.taskId ? null : row.taskId)}
                      onMove={() => setMoving(row)}
                    />
                    {openMenu === row.taskId && (
                      <div className="sg-prop__menu">
                        <button type="button" className="sg-prop__menu-item" onClick={() => notThisTime(row, () => setOpenMenu(null))}>
                          {t('plan.notThisTime')}
                        </button>
                        <button type="button" className="sg-prop__menu-item" onClick={() => neverHere(row, () => setOpenMenu(null))}>
                          <Icon name="coffee" />
                          {t('plan.neverHere')}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </>
        )}
      </div>
      {moving && <MoveDialog row={moving} tz={tz} onClose={() => setMoving(null)} />}
    </aside>
  );
}

function ProposalRow({
  row,
  tz,
  hour12,
  menuOpen,
  onMenuToggle,
  onMove,
}: {
  row: PlanRow;
  tz: string;
  hour12: boolean;
  menuOpen: boolean;
  onMenuToggle: () => void;
  onMove: () => void;
}) {
  const { t } = useTranslation('suggest');
  const rejected = usePlan((s) => s.rejected.has(row.taskId));
  const selected = usePlan((s) => s.selected.has(row.taskId));
  const dotColor = blockColorProps(row.color, row.projectColor);
  const dotClass = ['dot', dotColor.className].filter(Boolean).join(' ');

  if (rejected) {
    return (
      <div className="sg-prop sg-prop--rejected">
        <span className="sg-prop__dot">
          <span className={dotClass} style={dotColor.style} />
        </span>
        <div className="sg-prop__main">
          <div className="sg-prop__title">{row.title}</div>
          <div className="sg-prop__time">
            {formatRange(row.startAt, row.endAt, tz, hour12)} · {t('plan.rejected')}
          </div>
        </div>
        <button type="button" className="btn btn--ghost btn--sm sg-prop__undo" onClick={() => undoReject(row)}>
          <Icon name="undo" />
          {t('plan.undo')}
        </button>
      </div>
    );
  }

  return (
    <div className="sg-prop">
      <Checkbox checked={selected} label={row.title} onChange={() => usePlan.getState().toggleSelected(row.taskId)} />
      <span className="sg-prop__dot">
        <span className={dotClass} style={dotColor.style} />
      </span>
      <div className="sg-prop__main">
        <div className="sg-prop__title">{row.title}</div>
        <button type="button" className="sg-prop__time" onClick={onMove}>
          {formatRange(row.startAt, row.endAt, tz, hour12)}
        </button>
        <div className="sg-prop__chips">
          <ReasonChips chips={row.reasons} />
        </div>
      </div>
      <div className="sg-prop__actions">
        <button
          type="button"
          className="sg-prop__btn sg-prop__btn--yes"
          aria-label={t('plan.accept')}
          onClick={() => usePlan.getState().toggleSelected(row.taskId)}
        >
          <Icon name="check" />
        </button>
        <button
          type="button"
          className={['sg-prop__btn', 'sg-prop__btn--no', menuOpen && 'is-open'].filter(Boolean).join(' ')}
          aria-label={t('plan.reject')}
          onClick={onMenuToggle}
        >
          <Icon name="x" />
        </button>
      </div>
    </div>
  );
}

function notThisTime(row: PlanRow, done: () => void): void {
  const st = usePlan.getState();
  if (st.selected.has(row.taskId)) st.toggleSelected(row.taskId);
  st.reject(row.taskId);
  st.addExclusion(row.taskId, row.startAt, row.endAt);
  done();
}

function neverHere(row: PlanRow, done: () => void): void {
  notThisTime(row, done);
  if (!FIXTURES) {
    void api(rejectSuggestion, { body: { taskId: row.taskId, startAt: row.startAt, endAt: row.endAt } });
  }
}

function undoReject(row: PlanRow): void {
  const st = usePlan.getState();
  st.unReject(row.taskId);
  if (!st.selected.has(row.taskId)) st.toggleSelected(row.taskId);
}

function UnfitNotice({ unfit }: { unfit: UnfitRow[] }) {
  const { t } = useTranslation('suggest');
  return (
    <details className="sg-notice">
      <summary>
        <Icon name="alert-triangle" />
        {t('plan.unfitCount', { count: unfit.length })}
        <Icon name="chevron-down" className="i sg-notice__chev" />
      </summary>
      <div className="sg-notice__body">
        {unfit.map((u) => (
          <div key={u.taskId} className="sg-notice__row">
            <span className="trunc">{u.title}</span>
            <span className="sg-notice__reason">{t(`unfit.${u.reason}`)}</span>
          </div>
        ))}
      </div>
    </details>
  );
}

function MoveDialog({ row, tz, onClose }: { row: PlanRow; tz: string; onClose: () => void }) {
  const { t } = useTranslation('suggest');
  const initial = Temporal.Instant.fromEpochMilliseconds(row.startAt).toZonedDateTimeISO(tz);
  const [date, setDate] = useState<LocalDate>(initial.toPlainDate().toString() as LocalDate);
  const [time, setTime] = useState(`${String(initial.hour).padStart(2, '0')}:${String(initial.minute).padStart(2, '0')}`);

  function apply(): void {
    if (!/^\d{2}:\d{2}$/.test(time)) return;
    const from = toInstant(date, time, tz);
    const to = from + row.durationMin * 60000;
    const plan = usePlan.getState();
    plan.setGhosts(plan.ghosts.map((g) => (g.taskId === row.taskId ? { taskId: g.taskId, startAt: from, endAt: to } : g)));
    const session = usePlanSession.getState();
    session.setResult(
      session.rows.map((r) => (r.taskId === row.taskId ? { ...r, startAt: from, endAt: to } : r)),
      session.unfit,
    );
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t('plan.moveTitle', { title: row.title })}>
      <div className="sg-timepick">
        <div className="sg-timepick__row">
          <span className="sg-timepick__label">{t('plan.date')}</span>
          <DateInput value={date} onChange={setDate} />
        </div>
        <div className="sg-timepick__row">
          <span className="sg-timepick__label">{t('plan.start')}</span>
          <TimeInput value={time} onChange={setTime} />
        </div>
        <Button variant="primary" onClick={apply}>
          {t('plan.apply')}
        </Button>
      </div>
    </Dialog>
  );
}

/** Group rows by their local calendar date, in chronological day order. */
export function groupByDay(rows: PlanRow[], tz: string): Array<{ day: LocalDate; rows: PlanRow[] }> {
  const byDay = new Map<LocalDate, PlanRow[]>();
  for (const row of rows) {
    const day = Temporal.Instant.fromEpochMilliseconds(row.startAt).toZonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
    const list = byDay.get(day);
    if (list) list.push(row);
    else byDay.set(day, [row]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, dayRows]) => ({ day, rows: dayRows }));
}

/** "Dec 14 – 20" without the year (mode-bar title). */
function formatRangeLabel(from: LocalDate, to: LocalDate): string {
  return formatDateRange(from, to).replace(/, \d{4}$/, '');
}

// Pre-flight wizard: triage counted items (Done / Skipped + reason),
// "Skip all remaining" (POST skip-remaining) and Generate.
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  completeTask,
  skipTask,
  type EpochMs,
  type LocalDate,
  type LocalTime,
  type SkipReason,
  type SpaceDTO,
  type TaskDTO,
  type TimeZone,
  type WeeklyReportDTO,
} from '@prime/contracts';
import { formatDayLabel, formatDuration, formatTime } from '@prime/core/format';
import { useNow } from '../../hooks/useNow.ts';
import { useResolvedLocale } from '../../hooks/useResolvedLocale.ts';
import { useSettings, useSpaces } from '../../hooks/useQueries.ts';
import { api } from '../../api/client.ts';
import { blockColorProps } from '../../lib/color.ts';
import { Badge, Button, Dialog, DurationInput, Icon, TimeInput } from '../../ui/index.ts';
import { useGenerateReport, usePreflight, useSkipRemaining } from './useReports.ts';
import { weekEndOf, weekRangeLabel, weekStartOf } from './week.ts';

type Res =
  | { kind: 'done'; finishedAt: EpochMs; durationMin: number }
  | { kind: 'skipped'; reason: SkipReason };

interface Row {
  id: string;
  title: string;
  spaceLabel: string;
  spaceColor: string;
  projectColor: string | null;
  when: string;
  plannedMin: number;
  missed: boolean;
  overdue: boolean;
  afterNow: boolean;
  isFlexible: boolean;
  taskIds: string[];
  plannedStartAt: EpochMs | null;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const SKIP_REASONS: readonly SkipReason[] = ['no_time', 'deprioritized', 'forgot', 'not_needed', 'no_reason'];

function weekdayTime(t: EpochMs, tz: TimeZone, hour12: boolean): string {
  const zdt = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
  return `${WEEKDAYS[zdt.dayOfWeek - 1]} ${formatTime(t, tz, hour12)}`;
}

function shortDate(t: EpochMs, tz: TimeZone): string {
  const zdt = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
  return `${WEEKDAYS[zdt.dayOfWeek - 1]} ${zdt.day}`;
}

function timeToEpoch(hhmm: LocalTime, date: LocalDate, tz: TimeZone): EpochMs {
  const [hh, mm] = hhmm.split(':').map(Number) as [number, number];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Temporal.ZonedDateTime.from({ timeZone: tz, year: y, month: m, day: d, hour: hh, minute: mm }).epochMilliseconds;
}

function taskPlannedMin(t: TaskDTO): number {
  if (t.startAt != null && t.endAt != null) return Math.round((t.endAt - t.startAt) / 60000);
  return t.estimateMin;
}

interface RowCtx {
  now: EpochMs;
  tz: TimeZone;
  hour12: boolean;
  partial: boolean;
  due: (when: string) => string;
  unplaced: (count: number) => string;
}

function toRow(t: TaskDTO, spaces: SpaceDTO[], ctx: RowCtx): Row {
  const space = spaces.find((s) => s.id === t.spaceId);
  const project = space?.projects.find((p) => p.id === t.projectId) ?? null;
  const spaceLabel = project ? `${space?.name ?? ''} / ${project.name}` : (space?.name ?? '');
  let when = '';
  if (t.startAt != null) when = weekdayTime(t.startAt, ctx.tz, ctx.hour12);
  else if (t.deadlineAt != null) when = ctx.due(shortDate(t.deadlineAt, ctx.tz));
  return {
    id: t.id,
    title: t.title,
    spaceLabel,
    spaceColor: space?.color ?? 'graphite',
    projectColor: project?.color ?? null,
    when,
    plannedMin: taskPlannedMin(t),
    missed: t.missed,
    overdue: t.deadlineAt != null && t.deadlineAt < ctx.now,
    afterNow: ctx.partial && t.startAt != null && t.startAt > ctx.now,
    isFlexible: false,
    taskIds: [t.id],
    plannedStartAt: t.startAt,
  };
}

function buildRows(tasks: TaskDTO[], spaces: SpaceDTO[], ctx: RowCtx): Row[] {
  const rows: Row[] = [];
  const flexByRoutine = new Map<string, TaskDTO[]>();
  for (const t of tasks) {
    if (t.routineId != null && t.startAt == null) {
      const arr = flexByRoutine.get(t.routineId) ?? [];
      arr.push(t);
      flexByRoutine.set(t.routineId, arr);
    } else {
      rows.push(toRow(t, spaces, ctx));
    }
  }
  for (const [routineId, group] of flexByRoutine) {
    const first = group[0];
    if (!first) continue;
    const space = spaces.find((s) => s.id === first.spaceId);
    const project = space?.projects.find((p) => p.id === first.projectId) ?? null;
    rows.push({
      id: `flex-${routineId}`,
      title: first.title,
      spaceLabel: project ? `${space?.name ?? ''} / ${project.name}` : (space?.name ?? ''),
      spaceColor: space?.color ?? 'graphite',
      projectColor: project?.color ?? null,
      when: ctx.unplaced(group.length),
      plannedMin: group.reduce((s, g) => s + taskPlannedMin(g), 0),
      missed: false,
      overdue: false,
      afterNow: false,
      isFlexible: true,
      taskIds: group.map((g) => g.id),
      plannedStartAt: null,
    });
  }
  return rows;
}

function doneDefaults(row: Row, now: EpochMs): { finishedAt: EpochMs; durationMin: number } {
  const plannedEnd = row.plannedStartAt != null ? row.plannedStartAt + row.plannedMin * 60000 : now;
  return { finishedAt: Math.min(now, plannedEnd), durationMin: row.plannedMin };
}

export function PreflightWizard({
  weekStart,
  onClose,
  onGenerated,
}: {
  weekStart: LocalDate;
  onClose: () => void;
  onGenerated: (report: WeeklyReportDTO) => void;
}) {
  const { t } = useTranslation('reports');
  const now = useNow();
  const { data: settings } = useSettings();
  const { data: spaces } = useSpaces();
  const { hour12 } = useResolvedLocale(settings);
  const preflight = usePreflight(weekStart);
  const generate = useGenerateReport(weekStart);
  const skipRemaining = useSkipRemaining(weekStart);
  const [resolutions, setResolutions] = useState<Record<string, Res>>({});
  const [error, setError] = useState(false);
  const committed = useRef<Set<string>>(new Set());

  const tz = settings?.timezone ?? 'UTC';
  const weekStartDay = settings?.weekStart ?? 1;
  const today = Temporal.Now.zonedDateTimeISO(tz).toPlainDate().toString() as LocalDate;
  const partial = weekStartOf(today, weekStartDay) === weekStart && now < weekEndInstant(weekStart, tz);
  const rows = buildRows(preflight.data?.tasks ?? [], spaces ?? [], {
    now,
    tz,
    hour12,
    partial,
    due: (w) => t('wizard.due', { when: w }),
    unplaced: (n) => t('wizard.occUnplaced', { count: n }),
  });
  const resolvedCount = rows.filter((r) => resolutions[r.id] != null).length;

  const body =
    preflight.isLoading ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '16px 4px', alignItems: 'center' }}>
        <span className="spinner" aria-hidden="true" />
      </div>
    ) : preflight.isError ? (
      <div className="banner banner--error">
        <Icon name="alert-circle" />
        <div className="banner__body">
          {t('errorTitle')}
          <div className="banner__actions">
            <Button size="sm" onClick={() => void preflight.refetch()}>
              {t('retry')}
            </Button>
          </div>
        </div>
      </div>
    ) : (
      <>
        {partial && (
          <div className="banner banner--accent" style={{ marginBottom: 12 }}>
            <Icon name="info" />
            <div className="banner__body">
              <span className="banner__title">{t('partialWeek')}</span> —{' '}
              {t('partialBannerBody', { time: formatNow(now, tz, hour12) })}
            </div>
          </div>
        )}
        <div className="rp-wiz-week">
          <Badge variant="partial">{t('partialWeek')}</Badge>
          <span>{t('wizard.weekOf', { range: weekRangeLabel(weekStart) })}</span>
        </div>
        <div className="rp-progress">
          <div className="rp-progress__row">
            <span>
              <b>{t('wizard.resolved', { done: resolvedCount, total: rows.length })}</b>
            </span>
            <span className="tnum">{Math.round((resolvedCount / Math.max(1, rows.length)) * 100)}%</span>
          </div>
          <div className="rp-progress__bar">
            <span className="rp-progress__fill" style={{ width: `${(resolvedCount / Math.max(1, rows.length)) * 100}%` }} />
          </div>
        </div>

        {error && (
          <div className="banner banner--error" style={{ marginTop: 10 }}>
            <Icon name="alert-circle" />
            <div className="banner__body">{t('wizard.generateError')}</div>
          </div>
        )}

        {rows.map((row) => {
          const res = resolutions[row.id];
          const dotColor = blockColorProps(row.spaceColor, row.projectColor);
          const dotClass = ['rp-wiz-item__dot', dotColor.className].filter(Boolean).join(' ');
          const metaParts = [row.spaceLabel, row.when, formatDuration(row.plannedMin)];
          if (row.missed) metaParts.push(t('wizard.missed'));

          if (row.afterNow) {
            return (
              <div className="rp-wiz-item is-excluded" key={row.id}>
                <span className={dotClass} style={dotColor.style}>
                  <span className={row.projectColor ? 'dot dot--project' : 'dot'} />
                </span>
                <div className="rp-wiz-item__main">
                  <span className="rp-wiz-item__title">{row.title}</span>
                  <span className="rp-wiz-item__meta">{metaParts.join(' · ')}</span>
                </div>
                <div className="rp-wiz-item__actions">
                  <span className="chip chip--reason">{t('wizard.excludedAfterNow')}</span>
                </div>
              </div>
            );
          }

          const setRes = (next: Res) => setResolutions((p) => ({ ...p, [row.id]: next }));

          return (
            <div className="rp-wiz-item" key={row.id}>
              <span className={dotClass} style={dotColor.style}>
                <span className={row.projectColor ? 'dot dot--project' : 'dot'} />
              </span>
              <div className="rp-wiz-item__main">
                <span className="rp-wiz-item__title">{row.title}</span>
                <span className="rp-wiz-item__meta">
                  {metaParts.join(' · ')}
                  {row.overdue && (
                    <>
                      {' · '}
                      <span className="chip chip--s chip--deadline--overdue">{t('wizard.overdue')}</span>
                    </>
                  )}
                </span>
              </div>
              <div className="rp-wiz-item__actions">
                {row.isFlexible ? (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <Button size="sm" onClick={() => setRes({ kind: 'done', ...doneDefaults(row, now) })}>
                      {t('wizard.markDone')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setRes({ kind: 'skipped', reason: 'no_reason' })}
                    >
                      {t('wizard.skipAll')}
                    </Button>
                  </div>
                ) : (
                  <div className="segmented rp-seg-sm" role="tablist" aria-label={row.title}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={res?.kind === 'done'}
                      className={['segmented__item', res?.kind === 'done' && 'is-active'].filter(Boolean).join(' ')}
                      onClick={() => setRes({ kind: 'done', ...doneDefaults(row, now) })}
                    >
                      {t('wizard.done')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={res?.kind === 'skipped'}
                      className={['segmented__item', res?.kind === 'skipped' && 'is-active'].filter(Boolean).join(' ')}
                      onClick={() => setRes({ kind: 'skipped', reason: 'no_reason' })}
                    >
                      {t('wizard.skipped')}
                    </button>
                  </div>
                )}
                {res?.kind === 'done' && (
                  <div className="rp-wiz-item__expand">
                    <label className="rp-wiz-field">
                      <span>{t('wizard.finished')}</span>
                      <TimeInput
                        value={formatTime(res.finishedAt, tz, false)}
                        onChange={(v) => {
                          const date =
                            row.plannedStartAt != null
                              ? (Temporal.Instant.fromEpochMilliseconds(row.plannedStartAt)
                                  .toZonedDateTimeISO(tz)
                                  .toPlainDate()
                                  .toString() as LocalDate)
                              : today;
                          setRes({ ...res, finishedAt: timeToEpoch(v, date, tz) });
                        }}
                        aria-label={t('wizard.finished')}
                      />
                    </label>
                    <label className="rp-wiz-field">
                      <span>{t('wizard.duration')}</span>
                      <DurationInput
                        value={res.durationMin}
                        onChange={(minutes) => setRes({ ...res, durationMin: minutes })}
                        style={{ width: 96 }}
                        aria-label={t('wizard.duration')}
                      />
                    </label>
                  </div>
                )}
                {res?.kind === 'skipped' && (
                  <div className="rp-wiz-item__expand">
                    {SKIP_REASONS.map((r) => (
                      <button
                        type="button"
                        key={r}
                        className={['chip', 'chip--reason', res.reason === r && 'rp-reason--sel'].filter(Boolean).join(' ')}
                        onClick={() => setRes({ kind: 'skipped', reason: r })}
                      >
                        {t(`reasons.${r}`)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </>
    );

  const footer =
    preflight.isLoading || preflight.isError ? undefined : (
      <div className="rp-wiz-footer" style={{ width: '100%' }}>
        <div className="rp-wiz-footer__left">
          <Button
            variant="ghost"
            onClick={() => void handleSkipAll(rows, resolutions, committed.current, skipRemaining, setResolutions, setError)}
            disabled={resolvedCount === rows.length}
          >
            {t('wizard.skipAllRemaining')}
          </Button>
          <span className="rp-wiz-footer__helper">{t('wizard.skipAllHelper')}</span>
        </div>
        <div className="rp-wiz-footer__right">
          <span className="rp-wiz-hint" style={{ marginTop: 0 }}>
            {t('wizard.untouchedHint')}
          </span>
          <Button
            variant="primary"
            onClick={() => void handleGenerate(rows, resolutions, committed.current, generate, onGenerated, setError)}
          >
            {t('wizard.generate')}
          </Button>
        </div>
      </div>
    );

  return (
    <Dialog open title={t('wizard.title', { count: rows.length })} onOpenChange={() => onClose()} footer={footer} width={640}>
      {body}
    </Dialog>
  );
}

async function commitRow(row: Row, res: Res, committed: Set<string>): Promise<void> {
  for (const id of row.taskIds) {
    if (committed.has(id)) continue;
    if (res.kind === 'done') {
      await api(completeTask, {
        params: { id },
        body: { finishedAt: res.finishedAt, startedAt: row.plannedStartAt ?? res.finishedAt - res.durationMin * 60000 },
      });
    } else {
      await api(skipTask, { params: { id }, body: { reason: res.reason } });
    }
    committed.add(id);
  }
}

async function handleGenerate(
  rows: Row[],
  resolutions: Record<string, Res>,
  committed: Set<string>,
  generate: ReturnType<typeof useGenerateReport>,
  onGenerated: (report: WeeklyReportDTO) => void,
  setError: (v: boolean) => void,
): Promise<void> {
  setError(false);
  try {
    for (const row of rows) {
      const res = resolutions[row.id];
      if (res) await commitRow(row, res, committed);
    }
    generate.mutate(undefined, { onSuccess: onGenerated, onError: () => setError(true) });
  } catch {
    setError(true);
  }
}

async function handleSkipAll(
  rows: Row[],
  resolutions: Record<string, Res>,
  committed: Set<string>,
  skipRemaining: ReturnType<typeof useSkipRemaining>,
  setResolutions: (updater: (prev: Record<string, Res>) => Record<string, Res>) => void,
  setError: (v: boolean) => void,
): Promise<void> {
  setError(false);
  try {
    for (const row of rows) {
      const res = resolutions[row.id];
      if (res) await commitRow(row, res, committed);
    }
    await skipRemaining.mutateAsync();
    const pendingIds = rows.filter((r) => resolutions[r.id] == null).flatMap((r) => r.taskIds);
    pendingIds.forEach((id) => committed.add(id));
    setResolutions((prev) => {
      const next = { ...prev };
      for (const row of rows) {
        if (next[row.id] == null) next[row.id] = { kind: 'skipped', reason: 'no_reason' };
      }
      return next;
    });
  } catch {
    setError(true);
  }
}

function weekEndInstant(weekStart: LocalDate, tz: TimeZone): EpochMs {
  const endDate = Temporal.PlainDate.from(weekEndOf(weekStart)).add({ days: 1 });
  return endDate.toZonedDateTime({ timeZone: tz }).epochMilliseconds;
}

function formatNow(now: EpochMs, tz: TimeZone, hour12: boolean): string {
  const zdt = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(tz);
  const date = zdt.toPlainDate().toString() as LocalDate;
  return `${formatDayLabel(date)} ${formatTime(now, tz, hour12)}`;
}

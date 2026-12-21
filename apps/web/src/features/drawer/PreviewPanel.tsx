// Routine live preview: next 10 occurrences + 6-week mini month.
// Server endpoint `POST /routines/preview` is authoritative; fixture mode
// falls back to the same core expansion used by the server.
import { useMemo, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  previewRoutine,
  type FlexibleRule,
  type LocalDate,
  type RoutineMode,
  type RoutinePreviewResponse,
  type RecurrenceRule,
  type Slot,
  type Weekday,
} from '@prime/contracts';
import { expandDates } from '@prime/core/recurrence';
import { formatDayLabel, formatLocalTime } from '@prime/core/format';
import { api } from '../../api/client.ts';
import { isHexColor, isPresetColor, resolveHex } from '../../lib/color.ts';
import { queryKeys } from '../../api/queryKeys.ts';

export interface PreviewPanelProps {
  mode: RoutineMode;
  rule: RecurrenceRule | FlexibleRule;
  /** Sample-space color for occurrence dots. */
  color?: string;
  /** Current flexible-period progress (flexible mode). */
  flexProgress?: { count: number; done: number } | null;
  weekStart: Weekday;
  disabled?: boolean;
}

export function PreviewPanel({ mode, rule, color, flexProgress, weekStart, disabled = false }: PreviewPanelProps) {
  const { t } = useTranslation('drawer');
  const { data } = useQuery({
    queryKey: [...queryKeys.routines(), 'preview', mode, rule],
    queryFn: () => api(previewRoutine, { body: { mode, rule } }).then((r) => r.data),
    enabled: !disabled && isPreviewable(rule),
    staleTime: 30_000,
  });
  const local = useMemo(() => (isPreviewable(rule) ? localPreview(mode, rule, weekStart) : null), [mode, rule, weekStart]);
  const preview: RoutinePreviewResponse | null = validPreview(data) ? data : local;
  const colorHex = paletteHex(color);

  return (
    <div>
      {mode === 'flexible' ? (
        flexProgress ? (
          <div className="dr-flex-prog">
            <span className="fs-13 text-2">{t('routine.timesThisWeek', { count: flexProgress.count })}</span>
            <div
              className="tprog"
              style={
                {
                  '--done': `${Math.min(100, (flexProgress.done / Math.max(1, flexProgress.count)) * 100)}%`,
                  '--c': colorHex ?? 'var(--accent)',
                } as CSSProperties
              }
            >
              <span className="tprog__done" />
            </div>
            <span className="fs-11 text-3">
              {t('routine.doneLeft', { done: flexProgress.done, left: Math.max(0, flexProgress.count - flexProgress.done) })}
            </span>
          </div>
        ) : (
          <div className="dr-flex-prog">
            <span className="fs-13 text-2">
              {t('routine.timesThisWeek', { count: 'count' in rule ? rule.count : 0 })}
            </span>
          </div>
        )
      ) : (
        <div className="dr-rp__head">
          <span className="dr-rp__title">{t('routine.nextOccurrences')}</span>
        </div>
      )}
      {mode === 'fixed' && preview && (
        <div className="dr-rp__list">
          {preview.occurrences.slice(0, 10).map((occ, i) => (
            <div key={i} className={['dr-rp__occ', isException((rule as RecurrenceRule).exceptions, occ.date) && 'is-exc'].filter(Boolean).join(' ')}>
              <span className="dr-rp__date">{dayLabelWithYear(occ.date)}</span>
              <span className="dr-rp__time">
                {formatLocalTime(occ.start)}–{formatLocalTime(occ.end)}
              </span>
            </div>
          ))}
        </div>
      )}
      {preview && <MiniMonth dates={preview.monthDates} exceptions={(rule as RecurrenceRule).exceptions ?? []} color={color} />}
      {isExceptionList(rule) && (rule as RecurrenceRule).exceptions.length > 0 && (
        <div className="dr-mini__legend">
          <span className="dr-legend-item">
            <span className="dr-legend-dot" />
            {t('routine.occurrence')}
          </span>
          <span className="dr-legend-item">
            <span className="dr-legend-ring" />
            {t('routine.exception')}
          </span>
        </div>
      )}
    </div>
  );
}

function isPreviewable(rule: RecurrenceRule | FlexibleRule): boolean {
  return 'freq' in rule || 'period' in rule;
}

function validPreview(data: RoutinePreviewResponse | undefined): data is RoutinePreviewResponse {
  return !!data && Array.isArray(data.occurrences) && Array.isArray(data.monthDates);
}

function isExceptionList(rule: RecurrenceRule | FlexibleRule): boolean {
  return 'freq' in rule;
}

function isException(exceptions: LocalDate[] | undefined, date: LocalDate): boolean {
  return !!exceptions?.includes(date);
}

/** 'Wed 16 Dec' plus the year when it differs from the current year. */
function dayLabelWithYear(date: LocalDate): string {
  const d = Temporal.PlainDate.from(date);
  const label = formatDayLabel(date);
  return d.year === Temporal.Now.plainDateISO().year ? label : `${label} ${d.year}`;
}

function paletteHex(color?: string): string | undefined {
  if (!color) return undefined;
  if (isPresetColor(color) || isHexColor(color)) return resolveHex(color);
  return undefined;
}

function localPreview(mode: RoutineMode, rule: RecurrenceRule | FlexibleRule, weekStart: Weekday): RoutinePreviewResponse {
  const from = Temporal.Now.plainDateISO().toString() as LocalDate;
  const to = Temporal.PlainDate.from(from).add({ days: 400 }).toString() as LocalDate;
  if (mode === 'flexible' && 'period' in rule) {
    return { occurrences: [], monthDates: miniMonthDates(rule.startsOn, weekStart) };
  }
  const fixed = rule as RecurrenceRule;
  const expanded = expandDates(fixed, from, to);
  const occurrences: RoutinePreviewResponse['occurrences'] = [];
  for (const day of expanded) {
    const slots: Slot[] = (day.slots.length ? day.slots : fixed.slots ?? []).map((s) => ({ ...s }));
    for (const slot of slots) {
      occurrences.push({ date: day.date, start: slot.start, end: slot.end });
      if (occurrences.length >= 10) break;
    }
    if (occurrences.length >= 10) break;
  }
  return { occurrences, monthDates: miniMonthDates(fixed.startsOn, weekStart) };
}

/** Six consecutive weeks starting at the week-start on/before `from`. */
function miniMonthDates(from: LocalDate, weekStart: Weekday): LocalDate[] {
  const d = Temporal.PlainDate.from(from);
  const offset = (d.dayOfWeek - weekStart + 7) % 7;
  const first = d.subtract({ days: offset });
  const out: LocalDate[] = [];
  for (let i = 0; i < 42; i++) out.push(first.add({ days: i }).toString() as LocalDate);
  return out;
}

export function MiniMonth({ dates, exceptions, color }: { dates: LocalDate[]; exceptions: LocalDate[]; color?: string }) {
  const today = Temporal.Now.plainDateISO().toString() as LocalDate;
  const colorHex = paletteHex(color);
  const monthLabel = useMemo(() => {
    const firstDate = dates[0];
    if (!firstDate) return '';
    const first = Temporal.PlainDate.from(firstDate);
    return `${first.toLocaleString('en-US', { month: 'long' })} ${first.year}`;
  }, [dates]);
  return (
    <div className="dr-mini">
      <div className="dr-mini__head">
        <span>{monthLabel}</span>
      </div>
      <div className="dr-mini__grid">
        {dates.map((date, i) => (
          <span
            key={i}
            className={['dr-mini__day', date === today && 'is-today', exceptions.includes(date) && 'is-exc']
              .filter(Boolean)
              .join(' ')}
            style={colorHex ? ({ '--c': colorHex } as CSSProperties) : undefined}
          >
            {Temporal.PlainDate.from(date).day}
          </span>
        ))}
      </div>
    </div>
  );
}

import type { InsightCode, WeeklyReportData } from '@prime/contracts';
import { formatDuration } from '../format/index.ts';

export type ReportMarkdownOptions = {
  weekLabel: string;
  /** Resolve a space/project id to its display name (falls back to snapshot names). */
  spaceNames?: (id: string) => string | null;
  /** Localization for section labels; falls back to English. */
  t?: (key: string, opts?: { defaultValue?: string }) => string;
  /** Localize an insight sentence; falls back to English. */
  insightText?: (code: InsightCode, params: Record<string, string | number>) => string;
};

function tr(opts: ReportMarkdownOptions | undefined, key: string, fallback: string): string {
  return opts?.t ? opts.t(key, { defaultValue: fallback }) ?? fallback : fallback;
}

function pct(x: number | null): string {
  if (x == null) return '—';
  return `${Math.round(x * 100)}%`;
}

const ENGLISH_INSIGHT: Record<InsightCode, string> = {
  underestimate: 'You tend to underestimate "{space}" tasks (median {pct}% over).',
  overestimate: 'You tend to overestimate "{space}" tasks (median {pct}% over).',
  top_skip_reason: 'You often skip tasks because of "{reason}".',
  target_gap: 'You spent {pct}% of your "{space}" target ({actual}h vs {target}h).',
  routine_drop: 'Adherence to "{routine}" dropped sharply this week.',
  best_hours: 'Your most productive 2-hour window is around {hourStart}:00.',
  completion_change: 'Your completion rate moved by {delta} points vs last week.',
};

function insightSentence(code: InsightCode, params: Record<string, string | number>, opts?: ReportMarkdownOptions): string {
  const render = opts?.insightText ?? ((c: InsightCode, p: Record<string, string | number>): string => {
    let s = ENGLISH_INSIGHT[c] ?? c;
    for (const [k, v] of Object.entries(p)) s = s.replace(`{${k}}`, String(v));
    return s;
  });
  return render(code, params);
}

/** Render a WeeklyReportData snapshot as exportable Markdown. */
export function renderReportMarkdown(data: WeeklyReportData, opts: ReportMarkdownOptions): string {
  const lines: string[] = [];
  lines.push(`# Weekly report — ${opts.weekLabel}`);
  lines.push('');

  lines.push(`## ${tr(opts, 'reports.headline', 'Headline')}`);
  lines.push(`- ${tr(opts, 'reports.completion', 'Completion')}: ${pct(data.headline.completionTime)} ${tr(opts, 'reports.timeWeighted', 'time-weighted')} · ${pct(data.headline.completionCount)} ${tr(opts, 'reports.byCount', 'by count')}`);
  lines.push(`- ${tr(opts, 'reports.planned', 'Planned')}: ${formatDuration(data.headline.plannedMin)} · ${tr(opts, 'reports.actual', 'Actual')}: ${formatDuration(data.headline.actualMin)}`);
  if (data.headline.deltaPts != null) {
    const delta = Math.round(data.headline.deltaPts * 100);
    lines.push(`- Δ vs ${tr(opts, 'reports.previousWeek', 'previous week')}: ${delta >= 0 ? '+' : ''}${delta} ${tr(opts, 'reports.points', 'pts')}`);
  }
  const c = data.headline.counts;
  lines.push(`- ${tr(opts, 'reports.done', 'Done')} ${c.done} · ${tr(opts, 'reports.skipped', 'Skipped')} ${c.skipped} · ${tr(opts, 'reports.notNeeded', 'Not needed')} ${c.notNeeded} · ${tr(opts, 'reports.missed', 'Missed')} ${c.missed}`);
  lines.push('');

  lines.push(`## ${tr(opts, 'reports.bySpace', 'By space')}`);
  lines.push(`| ${tr(opts, 'reports.space', 'Space')} | ${tr(opts, 'reports.planned', 'Planned')} | ${tr(opts, 'reports.actual', 'Actual')} | ${tr(opts, 'reports.target', 'Target')} | ${tr(opts, 'reports.completion', 'Completion')} |`);
  lines.push('|---|---|---|---|---|');
  for (const space of data.bySpace) {
    lines.push(spaceRow(space.name, space));
    for (const proj of space.projects) {
      // The UI hides project completion (bars only) — keep the export consistent.
      lines.push(`|   ${proj.name} | ${formatDuration(proj.planned)} | ${formatDuration(proj.actual)} | ${proj.target != null ? formatDuration(proj.target) : '—'} | — |`);
    }
  }
  lines.push('');

  lines.push(`## ${tr(opts, 'reports.estimation', 'Estimation accuracy')}`);
  lines.push(`| ${tr(opts, 'reports.bucket', 'Bucket')} | ${tr(opts, 'reports.count', 'Count')} |`);
  lines.push('|---|---|');
  for (const b of data.estimation.buckets) lines.push(`| ${b.label} | ${b.count} |`);
  if (data.estimation.topUnder.length > 0) {
    lines.push('');
    lines.push(`**${tr(opts, 'reports.mostUnderestimated', 'Most underestimated')}**`);
    for (const i of data.estimation.topUnder) {
      lines.push(`- ${i.title}: ${formatDuration(i.plannedMin)} → ${formatDuration(i.actualMin)} (${Math.round(i.ratio * 100)}%)`);
    }
  }
  if (data.estimation.topOver.length > 0) {
    lines.push('');
    lines.push(`**${tr(opts, 'reports.mostOverestimated', 'Most overestimated')}**`);
    for (const i of data.estimation.topOver) {
      lines.push(`- ${i.title}: ${formatDuration(i.plannedMin)} → ${formatDuration(i.actualMin)} (${Math.round(i.ratio * 100)}%)`);
    }
  }
  lines.push('');

  lines.push(`## ${tr(opts, 'reports.reflections', 'Reflections')}`);
  lines.push(`- ${tr(opts, 'reports.early', 'Early')}: ${formatReflections(data.reflections.early)}`);
  lines.push(`- ${tr(opts, 'reports.late', 'Late')}: ${formatReflections(data.reflections.late)}`);
  lines.push(`- ${tr(opts, 'reports.skipped', 'Skipped')}: ${formatReflections(data.reflections.skipped)}`);
  lines.push('');

  if (data.routines.length > 0) {
    lines.push(`## ${tr(opts, 'reports.routines', 'Routine adherence')}`);
    lines.push(`| ${tr(opts, 'reports.routine', 'Routine')} | ${tr(opts, 'reports.adherence', 'Adherence')} | ${tr(opts, 'reports.currentStreak', 'Current')} | ${tr(opts, 'reports.bestStreak', 'Best')} |`);
    lines.push('|---|---|---|---|');
    for (const rt of data.routines) {
      lines.push(`| ${rt.title} | ${pct(rt.adherence)} | ${rt.currentStreak} | ${rt.bestStreak} |`);
    }
    lines.push('');
  }

  if (data.templates.length > 0) {
    lines.push(`## ${tr(opts, 'reports.templates', 'Note-template aggregates')}`);
    for (const agg of data.templates) lines.push(`- ${formatTemplate(agg)}`);
    lines.push('');
  }

  if (data.heatmap.length > 0) {
    lines.push(`## ${tr(opts, 'reports.heatmap', 'Time-of-day heatmap')}`);
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    lines.push(`| ${tr(opts, 'reports.day', 'Day')} | 07 | 12 | 17 | 22 |`);
    lines.push('|---|---|---|---|---|');
    for (let row = 0; row < 7; row++) {
      const slice = data.heatmap.slice(row * 24, row * 24 + 24);
      const sample = [slice[7], slice[12], slice[17], slice[22]].map((v) => String(v));
      lines.push(`| ${days[row]} | ${sample.join(' | ')} |`);
    }
    lines.push('');
  }

  lines.push(`## ${tr(opts, 'reports.missed', 'Missed / rescheduled')}`);
  lines.push(`- ${tr(opts, 'reports.missedCount', 'Missed')}: ${data.missedList.length} · ${tr(opts, 'reports.rescheduled', 'Rescheduled')}: ${data.rescheduledCount}`);
  for (const m of data.missedList) lines.push(`- ${m.title}`);
  lines.push('');

  if (data.insights.length > 0) {
    lines.push(`## ${tr(opts, 'reports.insights', 'Insights')}`);
    for (const ins of data.insights) {
      lines.push(`- ${insightSentence(ins.code, ins.params, opts)} (${tr(opts, 'reports.basedOn', 'based on')} ${ins.basedOn})`);
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

function spaceRow(name: string, s: WeeklyReportData['bySpace'][number]): string {
  return `| ${name} | ${formatDuration(s.planned)} | ${formatDuration(s.actual)} | ${s.target != null ? formatDuration(s.target) : '—'} | ${pct(s.completion)} |`;
}

function formatReflections(rec: Record<string, number>): string {
  const entries = Object.entries(rec);
  return entries.length === 0 ? '—' : entries.map(([k, v]) => `${k} ${v}`).join(', ');
}

function formatTemplate(agg: WeeklyReportData['templates'][number]): string {
  switch (agg.type) {
    case 'text':
      return `${agg.label}: ${agg.values.join(', ') || '—'}`;
    case 'long_text':
      return `${agg.label}: ${agg.count} note${agg.count === 1 ? '' : 's'}`;
    case 'number':
      return `${agg.label}: Σ${agg.sum}${agg.unit ? ` ${agg.unit}` : ''}, avg ${agg.avg}`;
    case 'select':
    case 'multi_select':
      return `${agg.label}: ${agg.counts.map((x) => `${x.value} (${x.count})`).join(', ') || '—'}`;
    case 'checkbox':
      return `${agg.label}: ${agg.trueCount}/${agg.total}`;
    case 'rating':
      return `${agg.label}: avg ${agg.avg}`;
    case 'duration':
      return `${agg.label}: ${formatDuration(agg.sumMin)}`;
  }
}
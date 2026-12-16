// Data hooks for the reports feature. Reads go through TanStack
// Query with the shared keys; writes use the registered task actions
// (complete/skip) or direct api mutations (generate / skip-remaining).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  exportReport,
  generateReport,
  getReport,
  listReports,
  preflightReport,
  skipRemainingReport,
  type LocalDate,
  type PreflightResponse,
  type WeeklyReportDTO,
} from '@prime/contracts';
import { renderReportMarkdown } from '@prime/core/reports';
import i18n from '../../i18n/index.ts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';
import { fixturePreflightFor, fixtureReportFor } from './__fixtures__/report.ts';
import { weekTitleLabel } from './week.ts';

const FIXTURES = import.meta.env.VITE_FIXTURES === '1';

export function useReportList() {
  return useQuery({
    queryKey: queryKeys.reports(),
    queryFn: () => api(listReports, {}).then((r) => r.data),
  });
}

export function useReport(weekStart: LocalDate) {
  return useQuery({
    queryKey: queryKeys.report(weekStart),
    queryFn: async (): Promise<WeeklyReportDTO> =>
      FIXTURES ? fixtureReportFor(weekStart) : (await api(getReport, { params: { weekStart } })).data,
  });
}

export function usePreflight(weekStart: LocalDate) {
  return useQuery({
    queryKey: ['reports', 'preflight', weekStart],
    queryFn: async (): Promise<PreflightResponse> =>
      FIXTURES ? fixturePreflightFor() : (await api(preflightReport, { params: { weekStart } })).data,
  });
}

export function useGenerateReport(weekStart: LocalDate) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<WeeklyReportDTO> =>
      FIXTURES ? fixtureReportFor(weekStart) : (await api(generateReport, { params: { weekStart }, body: {} })).data,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.report(weekStart), data);
      void queryClient.invalidateQueries({ queryKey: queryKeys.reports() });
    },
  });
}

export function useSkipRemaining(weekStart: LocalDate) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api(skipRemainingReport, { params: { weekStart }, body: {} }).then((r) => r.data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.report(weekStart) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.reports() });
    },
  });
}

/** Map the core markdown keys onto the reports namespace (fixture previews). */
function mdT(key: string): string | undefined {
  const rest = key.replace(/^reports\./, '');
  const value = i18n.t(rest, { ns: 'reports', defaultValue: undefined });
  return value === rest ? undefined : value;
}

/** Build the export payload (md text or json data) for a week. */
export async function reportExportPayload(
  weekStart: LocalDate,
  format: 'md' | 'json',
): Promise<{ blob: Blob; filename: string }> {
  const base = `weekly-report-${weekStart}`;
  if (FIXTURES) {
    const report = fixtureReportFor(weekStart);
    if (format === 'json') {
      return { blob: new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), filename: `${base}.json` };
    }
    const md = renderReportMarkdown(report.data, {
      weekLabel: weekTitleLabel(weekStart),
      t: (key, opts) => mdT(key) ?? opts?.defaultValue ?? key,
      insightText: (code, params) => i18n.t(`insights.${code}`, { ns: 'reports', ...params }),
    });
    return { blob: new Blob([md], { type: 'text/markdown' }), filename: `${base}.md` };
  }
  const res = await api(exportReport, { params: { weekStart }, query: { format } });
  if (format === 'json') {
    return { blob: new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' }), filename: `${base}.json` };
  }
  return { blob: new Blob([res.data as string], { type: 'text/markdown' }), filename: `${base}.md` };
}

/** Trigger a browser download of the report export. */
export async function downloadReportExport(weekStart: LocalDate, format: 'md' | 'json'): Promise<void> {
  const { blob, filename } = await reportExportPayload(weekStart, format);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

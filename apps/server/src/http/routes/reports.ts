import type { Hono } from 'hono';
import {
  exportReport as exportReportEp,
  generateReport as generateReportEp,
  getReport as getReportEp,
  listReports as listReportsEp,
  preflightReport as preflightReportEp,
  skipRemainingReport as skipRemainingReportEp,
} from '@prime/contracts';
import type { Deps } from '../../services/context.ts';
import { exportJson } from '../../services/dataio/exportJson.ts';
import * as reports from '../../services/reports/reportService.ts';
import { registerEndpoint } from '../registerEndpoint.ts';

export function registerReports(api: Hono, deps: Deps): void {
  registerEndpoint(api, deps, listReportsEp, async (ctx) => reports.listReports(ctx), {
    invalidate: ['reports'],
  });

  registerEndpoint(api, deps, getReportEp, async (ctx, _c, input) =>
    reports.getReport(ctx, input.params.weekStart),
  );

  registerEndpoint(api, deps, preflightReportEp, async (ctx, _c, input) => ({
    tasks: await reports.preflightReport(ctx, input.params.weekStart),
  }));

  registerEndpoint(api, deps, skipRemainingReportEp, async (ctx, _c, input) => {
    await reports.skipRemainingReport(ctx, input.params.weekStart);
    return { ok: true as const };
  }, {
    invalidate: ['reports', 'report', 'tasks'],
  });

  registerEndpoint(api, deps, generateReportEp, async (ctx, _c, input) =>
    reports.generateReport(ctx, input.params.weekStart),
  {
    invalidate: ['reports', 'report'],
  });

  registerEndpoint(api, deps, exportReportEp, async (ctx, _c, input) => {
    if (input.query.format === 'json') return exportJson(ctx);
    return reports.exportReportMarkdown(ctx, input.params.weekStart);
  });
}

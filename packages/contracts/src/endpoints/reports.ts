import { z } from 'zod';
import { defineEndpoint, OkResponseSchema } from '../endpoint.ts';
import { baseVersionField } from './shared.ts';
import { LocalDateSchema } from '../primitives.ts';
import {
  PreflightResponseSchema,
  ReportListItemSchema,
  WeeklyReportDTOSchema,
} from '../dto/report.ts';
import { ExportDataSchema } from '../dto/export.ts';

export const listReports = defineEndpoint({
  method: 'GET',
  path: '/reports',
  response: z.array(ReportListItemSchema),
  scope: 'read',
});

export const getReport = defineEndpoint({
  method: 'GET',
  path: '/reports/:weekStart',
  params: z.object({ weekStart: LocalDateSchema }),
  response: WeeklyReportDTOSchema,
  scope: 'read',
});

export const preflightReport = defineEndpoint({
  method: 'GET',
  path: '/reports/:weekStart/preflight',
  params: z.object({ weekStart: LocalDateSchema }),
  response: PreflightResponseSchema,
  scope: 'read',
});

export const skipRemainingReport = defineEndpoint({
  method: 'POST',
  path: '/reports/:weekStart/skip-remaining',
  params: z.object({ weekStart: LocalDateSchema }),
  body: z.object({ ...baseVersionField }),
  response: OkResponseSchema,
  scope: 'rw',
  description: 'Skips all preflight leftovers with reason no_reason.',
});

export const generateReport = defineEndpoint({
  method: 'POST',
  path: '/reports/:weekStart/generate',
  params: z.object({ weekStart: LocalDateSchema }),
  body: z.object({ ...baseVersionField }),
  response: WeeklyReportDTOSchema,
  scope: 'rw',
});

export const exportReport = defineEndpoint({
  method: 'GET',
  path: '/reports/:weekStart/export',
  params: z.object({ weekStart: LocalDateSchema }),
  query: z.object({ format: z.enum(['md', 'json']).default('md') }),
  response: z.union([z.string(), ExportDataSchema]),
  scope: 'read',
  description: 'format=md returns markdown text; format=json returns the report data.',
});

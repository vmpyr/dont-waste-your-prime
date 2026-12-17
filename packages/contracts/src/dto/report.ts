import { z } from 'zod';
import {
  DtoStringSchema,
  DtoTitleSchema,
  EpochMsSchema,
  IdSchema,
  LocalDateSchema,
  MinutesSchema,
  PaletteColorSchema,
} from '../primitives.ts';
import { InsightCodeSchema } from '../enums.ts';
import { TaskDTOSchema } from './task.ts';

export const ESTIMATION_BUCKETS = ['<0.5', '0.5-0.8', '0.8-1.2', '1.2-1.5', '>1.5'] as const;
export type EstimationBucketLabel = (typeof ESTIMATION_BUCKETS)[number];

export const EstimationBucketSchema = z.object({
  label: z.enum(ESTIMATION_BUCKETS),
  count: z.number().int().min(0),
});
export type EstimationBucket = z.infer<typeof EstimationBucketSchema>;

export const EstimationItemSchema = z.object({
  taskId: IdSchema,
  title: DtoTitleSchema,
  ratio: z.number(),
  plannedMin: MinutesSchema,
  actualMin: MinutesSchema,
});
export type EstimationItem = z.infer<typeof EstimationItemSchema>;

// Headline; ratios are 0..1 fractions.
export const ReportHeadlineSchema = z.object({
  completionTime: z.number().min(0).max(1),
  completionCount: z.number().min(0).max(1),
  plannedMin: MinutesSchema,
  actualMin: MinutesSchema,
  deltaPts: z.number().nullable(),
  counts: z.object({
    done: z.number().int().min(0),
    skipped: z.number().int().min(0),
    notNeeded: z.number().int().min(0),
    missed: z.number().int().min(0),
  }),
});
export type ReportHeadline = z.infer<typeof ReportHeadlineSchema>;

export const ReportProjectSchema = z.object({
  projectId: IdSchema,
  name: DtoTitleSchema,
  color: PaletteColorSchema,
  planned: MinutesSchema,
  actual: MinutesSchema,
  target: MinutesSchema.nullable(),
  completion: z.number().min(0).max(1).nullable(),
});
export type ReportProject = z.infer<typeof ReportProjectSchema>;

// Snapshot keeps names/colors so reports survive renames.
export const ReportSpaceSchema = z.object({
  spaceId: IdSchema,
  name: DtoTitleSchema,
  color: PaletteColorSchema,
  planned: MinutesSchema,
  actual: MinutesSchema,
  target: MinutesSchema.nullable(),
  completion: z.number().min(0).max(1).nullable(),
  projects: z.array(ReportProjectSchema),
});
export type ReportSpace = z.infer<typeof ReportSpaceSchema>;

export const ReportReflectionsSchema = z.object({
  early: z.record(z.string(), z.number().int().min(0)),
  late: z.record(z.string(), z.number().int().min(0)),
  skipped: z.record(z.string(), z.number().int().min(0)),
});
export type ReportReflections = z.infer<typeof ReportReflectionsSchema>;

export const ReportRoutineSchema = z.object({
  routineId: IdSchema,
  title: DtoTitleSchema,
  adherence: z.number().min(0).max(1).nullable(),
  currentStreak: z.number().int().min(0),
  bestStreak: z.number().int().min(0),
});
export type ReportRoutine = z.infer<typeof ReportRoutineSchema>;

// Note-template aggregates, discriminated by field type.
export const TemplateAggregateSchema = z.discriminatedUnion('type', [
  z.object({
    fieldId: DtoStringSchema,
    label: DtoTitleSchema,
    type: z.literal('text'),
    values: z.array(z.string().max(10_000)).max(20),
  }),
  z.object({
    fieldId: DtoStringSchema,
    label: DtoTitleSchema,
    type: z.literal('long_text'),
    count: z.number().int().min(0),
  }),
  z.object({
    fieldId: DtoStringSchema,
    label: DtoTitleSchema,
    type: z.literal('number'),
    sum: z.number(),
    avg: z.number(),
    unit: DtoStringSchema.nullable(),
  }),
  z.object({
    fieldId: DtoStringSchema,
    label: DtoTitleSchema,
    type: z.literal('select'),
    counts: z.array(z.object({ value: DtoStringSchema, count: z.number().int().min(0) })),
  }),
  z.object({
    fieldId: DtoStringSchema,
    label: DtoTitleSchema,
    type: z.literal('multi_select'),
    counts: z.array(z.object({ value: DtoStringSchema, count: z.number().int().min(0) })),
  }),
  z.object({
    fieldId: DtoStringSchema,
    label: DtoTitleSchema,
    type: z.literal('checkbox'),
    trueCount: z.number().int().min(0),
    total: z.number().int().min(0),
  }),
  z.object({
    fieldId: DtoStringSchema,
    label: DtoTitleSchema,
    type: z.literal('rating'),
    avg: z.number(),
  }),
  z.object({
    fieldId: DtoStringSchema,
    label: DtoTitleSchema,
    type: z.literal('duration'),
    sumMin: MinutesSchema,
  }),
]);
export type TemplateAggregate = z.infer<typeof TemplateAggregateSchema>;

export const MissedItemSchema = z.object({
  taskId: IdSchema,
  title: DtoTitleSchema,
  missedAt: EpochMsSchema,
  routineId: IdSchema.nullable(),
});
export type MissedItem = z.infer<typeof MissedItemSchema>;

export const InsightSchema = z.object({
  code: InsightCodeSchema,
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  basedOn: z.union([z.string(), z.number()]),
});
export type Insight = z.infer<typeof InsightSchema>;

// Full snapshot blob stored in weekly_reports.data.
export const WeeklyReportDataSchema = z.object({
  headline: ReportHeadlineSchema,
  bySpace: z.array(ReportSpaceSchema),
  estimation: z.object({
    buckets: z.array(EstimationBucketSchema),
    topUnder: z.array(EstimationItemSchema),
    topOver: z.array(EstimationItemSchema),
  }),
  reflections: ReportReflectionsSchema,
  routines: z.array(ReportRoutineSchema),
  templates: z.array(TemplateAggregateSchema),
  heatmap: z.array(z.number().int().min(0)).length(168),
  missedList: z.array(MissedItemSchema),
  rescheduledCount: z.number().int().min(0),
  insights: z.array(InsightSchema),
});
export type WeeklyReportData = z.infer<typeof WeeklyReportDataSchema>;

export const WeeklyReportDTOSchema = z.object({
  id: IdSchema,
  weekStart: LocalDateSchema,
  fromAt: EpochMsSchema,
  toAt: EpochMsSchema,
  partial: z.boolean(),
  generatedAt: EpochMsSchema,
  stale: z.boolean(),
  data: WeeklyReportDataSchema,
});
export type WeeklyReportDTO = z.infer<typeof WeeklyReportDTOSchema>;

// `GET /reports` list row — also the sparkline series.
export const ReportListItemSchema = z.object({
  weekStart: LocalDateSchema,
  completionTime: z.number().min(0).max(1),
  completionCount: z.number().min(0).max(1),
  plannedMin: MinutesSchema,
  actualMin: MinutesSchema,
  stale: z.boolean(),
  partial: z.boolean(),
  generatedAt: EpochMsSchema,
});
export type ReportListItem = z.infer<typeof ReportListItemSchema>;

export const PreflightResponseSchema = z.object({ tasks: z.array(TaskDTOSchema) });
export type PreflightResponse = z.infer<typeof PreflightResponseSchema>;

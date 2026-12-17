import { z } from 'zod';
import { DtoStringSchema, EpochMsSchema, IdSchema, IntervalSchema } from '../primitives.ts';
import { QualitySchema, ReasonCodeSchema, UnfitReasonSchema } from '../enums.ts';
import { BoundarySettingsSchema, GranularitySchema } from '../settings.ts';
import { TimeZoneSchema } from '../primitives.ts';

export const ReasonChipSchema = z.object({
  code: ReasonCodeSchema,
  params: z.record(z.string(), z.union([z.string(), z.number()])),
});
export type ReasonChip = z.infer<typeof ReasonChipSchema>;

// Top-3 suggest output; rank 1 is 'best' when quality would be 'good'.
export const SuggestedSlotSchema = z.object({
  startAt: EpochMsSchema,
  endAt: EpochMsSchema,
  quality: QualitySchema,
  rank: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  reasons: z.array(ReasonChipSchema),
});
export type SuggestedSlot = z.infer<typeof SuggestedSlotSchema>;

export const PlanProposalSchema = z.object({
  taskId: IdSchema,
  startAt: EpochMsSchema,
  endAt: EpochMsSchema,
  quality: QualitySchema,
  reasons: z.array(ReasonChipSchema),
});
export type PlanProposal = z.infer<typeof PlanProposalSchema>;

export const PlanUnfitSchema = z.object({
  taskId: IdSchema,
  reason: UnfitReasonSchema,
});
export type PlanUnfit = z.infer<typeof PlanUnfitSchema>;

export const SoftBlockSchema = z.object({
  interval: IntervalSchema,
  confidence: z.number().min(0).max(1),
  name: DtoStringSchema,
});
export type SoftBlock = z.infer<typeof SoftBlockSchema>;

// SuggestInput settings-derived subset needed by the client worker.
export const SchedulingSettingsSchema = z.object({
  timezone: TimeZoneSchema,
  dayBoundaries: BoundarySettingsSchema,
  granularityMin: GranularitySchema,
  bufferMin: z.number().int().min(0),
  hiddenAsBusy: z.boolean(),
});
export type SchedulingSettings = z.infer<typeof SchedulingSettingsSchema>;

// `GET /scheduling/context` — input for the drag-hint worker.
export const SchedulingContextSchema = z.object({
  from: EpochMsSchema,
  to: EpochMsSchema,
  busy: z.array(IntervalSchema),
  hardBlocks: z.array(IntervalSchema),
  softBlocks: z.array(SoftBlockSchema),
  productivity: z.array(z.number().min(0).max(1)).length(672),
  rejections: z.array(IntervalSchema),
  settings: SchedulingSettingsSchema,
});
export type SchedulingContext = z.infer<typeof SchedulingContextSchema>;

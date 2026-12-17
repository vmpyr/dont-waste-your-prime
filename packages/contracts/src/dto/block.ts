import { z } from 'zod';
import {
  DtoStringSchema,
  DtoTitleSchema,
  EpochMsSchema,
  IdSchema,
  LocalTimeSchema,
  WeekdaySchema,
} from '../primitives.ts';
import { BlockKindSchema, BlockSourceSchema } from '../enums.ts';

export const BlockDTOSchema = z.object({
  id: IdSchema,
  kind: BlockKindSchema,
  name: DtoTitleSchema,
  weekdays: z.array(WeekdaySchema),
  start: LocalTimeSchema,
  end: LocalTimeSchema,
  confidence: z.number().min(0).max(1).nullable(),
  source: BlockSourceSchema,
  suppressed: z.boolean(),
  createdAt: EpochMsSchema,
  updatedAt: EpochMsSchema,
  version: z.number().int().min(0),
});
export type BlockDTO = z.infer<typeof BlockDTOSchema>;

// A single expanded block occurrence in a calendar range.
export const BlockInstanceDTOSchema = z.object({
  blockId: IdSchema,
  kind: BlockKindSchema,
  name: DtoTitleSchema,
  startAt: EpochMsSchema,
  endAt: EpochMsSchema,
  confidence: z.number().min(0).max(1).nullable(),
});
export type BlockInstanceDTO = z.infer<typeof BlockInstanceDTOSchema>;

// Drag-hint band: merged contiguous quality ranges + direct break/blocked bands.
export const QUALITY_BAND_KINDS = ['good', 'ok', 'poor', 'break', 'blocked'] as const;
export type QualityBandKind = (typeof QUALITY_BAND_KINDS)[number];

export const QualityBandSchema = z.object({
  from: EpochMsSchema,
  to: EpochMsSchema,
  quality: z.enum(QUALITY_BAND_KINDS),
  label: DtoStringSchema.optional(),
});
export type QualityBand = z.infer<typeof QualityBandSchema>;

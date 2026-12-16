import { z } from 'zod';
import { EpochMsSchema } from '../primitives.ts';
import { UserSettingsSchema } from '../settings.ts';
import { SpaceDTOSchema, ProjectDTOSchema } from './space.ts';
import { TaskDTOSchema, TaskActivityDTOSchema, TimeEntryDTOSchema } from './task.ts';
import { EventDTOSchema, EventOverrideSchema } from './event.ts';
import { RoutineDTOSchema } from './routine.ts';
import { BlockDTOSchema } from './block.ts';
import { WeeklyReportDTOSchema } from './report.ts';

// JSON export/import envelope (no channels/tokens/sessions).
export const ExportDataSchema = z.object({
  format: z.literal('prime-export'),
  version: z.literal(1),
  exportedAt: EpochMsSchema,
  settings: UserSettingsSchema,
  spaces: z.array(SpaceDTOSchema),
  projects: z.array(ProjectDTOSchema),
  tasks: z.array(TaskDTOSchema),
  taskActivity: z.array(TaskActivityDTOSchema),
  timeEntries: z.array(TimeEntryDTOSchema),
  events: z.array(EventDTOSchema),
  eventOverrides: z.array(EventOverrideSchema),
  routines: z.array(RoutineDTOSchema),
  blocks: z.array(BlockDTOSchema),
  weeklyReports: z.array(WeeklyReportDTOSchema),
});
export type ExportData = z.infer<typeof ExportDataSchema>;

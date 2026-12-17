import { z } from 'zod';
import { EpochMsSchema } from '../primitives.ts';
import { UserSettingsSchema } from '../settings.ts';
import { SpaceDTOSchema, ProjectDTOSchema } from './space.ts';
import { TaskDTOSchema, TaskActivityDTOSchema, TimeEntryDTOSchema } from './task.ts';
import { EventDTOSchema, EventOverrideSchema } from './event.ts';
import { RoutineDTOSchema } from './routine.ts';
import { BlockDTOSchema } from './block.ts';
import { WeeklyReportDTOSchema } from './report.ts';

export const MAX_JSON_IMPORT_ROWS = 50_000;

// JSON export/import envelope (no channels/tokens/sessions) — feed secrets
// (icsAllToken, per-space ics tokens) never leave the server.
export const ExportSettingsSchema = UserSettingsSchema.omit({ icsAllToken: true });
export const ExportSpaceSchema = SpaceDTOSchema.omit({ icsToken: true });

// JSON export/import envelope (no channels/tokens/sessions).
export const ExportDataSchema = z
  .object({
    format: z.literal('prime-export'),
    version: z.literal(1),
    exportedAt: EpochMsSchema,
    settings: ExportSettingsSchema,
    spaces: z.array(ExportSpaceSchema),
    projects: z.array(ProjectDTOSchema),
    tasks: z.array(TaskDTOSchema),
    taskActivity: z.array(TaskActivityDTOSchema),
    timeEntries: z.array(TimeEntryDTOSchema),
    events: z.array(EventDTOSchema),
    eventOverrides: z.array(EventOverrideSchema),
    routines: z.array(RoutineDTOSchema),
    blocks: z.array(BlockDTOSchema),
    weeklyReports: z.array(WeeklyReportDTOSchema),
  })
  .superRefine((data, ctx) => {
    const total =
      data.spaces.length +
      data.projects.length +
      data.tasks.length +
      data.taskActivity.length +
      data.timeEntries.length +
      data.events.length +
      data.eventOverrides.length +
      data.routines.length +
      data.blocks.length +
      data.weeklyReports.length;
    if (total > MAX_JSON_IMPORT_ROWS) {
      ctx.addIssue({
        code: 'custom',
        message: `import exceeds the ${MAX_JSON_IMPORT_ROWS} row limit`,
      });
    }
  });
export type ExportData = z.infer<typeof ExportDataSchema>;

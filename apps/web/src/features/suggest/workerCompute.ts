// Drag-hint computation: runs the shared core `qualityBands` over the visible
// range for the dragged task's duration, plus the top reason chips from a
// single suggest pass. Pure — runs inside `workers/scheduling.worker.ts` and
// directly in tests.
import type {
  EpochMs,
  Priority,
  QualityBand,
  ReasonChip,
  SchedulingContext,
  TimeZone,
  UserSettings,
} from '@prime/contracts';
import { DEFAULT_SETTINGS } from '@prime/contracts';
import { qualityBands, suggest, type BandsInput, type SuggestInput } from '@prime/core';

export interface DragTask {
  durationMin: number;
  priority: Priority;
  deadlineAt?: EpochMs;
}

export interface DragComputeInput {
  context: SchedulingContext;
  task: DragTask;
  now: EpochMs;
  range: { from: EpochMs; to: EpochMs };
}

export interface DragComputeResult {
  bands: QualityBand[];
  reasons: ReasonChip[];
}

/** Settings for the client-side run: context subset over the full defaults. */
function settingsFor(context: SchedulingContext): UserSettings {
  return { ...DEFAULT_SETTINGS, ...context.settings };
}

export function computeDragBands(input: DragComputeInput): DragComputeResult {
  const { context, task, now, range } = input;
  const settings = settingsFor(context);
  const tz: TimeZone = context.settings.timezone;

  const common = {
    now,
    tz,
    settings,
    busy: context.busy,
    hardBlocks: context.hardBlocks,
    softBlocks: context.softBlocks,
    exclusions: context.rejections,
    productivity: context.productivity,
    targetDeficit: null,
  };

  const bandsInput: BandsInput = {
    ...common,
    task: {
      durationMin: task.durationMin,
      priority: task.priority,
      deadlineAt: task.deadlineAt,
    },
    hardBlocks: context.hardBlocks.map((iv) => ({ interval: iv })),
  };
  const bands = qualityBands(bandsInput, range);

  const sugInput: SuggestInput = {
    ...common,
    task: {
      id: '',
      spaceId: '',
      durationMin: task.durationMin,
      priority: task.priority,
      deadlineAt: task.deadlineAt,
    },
    range,
    siblingOccurrences: [],
  };
  const { slots } = suggest(sugInput);
  return { bands, reasons: slots[0]?.reasons ?? [] };
}

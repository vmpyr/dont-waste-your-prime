import type { EpochMs, Interval, Priority, QualityBand, QualityBandKind, SoftBlock, TimeZone, UserSettings } from '@prime/contracts';
import { nightIntervals } from '../time/boundaries.ts';
import { expandInterval, overlaps } from './intervals.ts';
import { scoreCandidate, type PreferredWindow, type SuggestInput, type TargetDeficit } from './suggest.ts';

/** Input for drag-hint quality bands — same fields as suggestion, with named hard blocks. */
export type BandsInput = {
  now: EpochMs;
  tz: TimeZone;
  settings: UserSettings;
  task: {
    durationMin: number;
    priority: Priority;
    deadlineAt?: EpochMs;
    preferredWindows?: PreferredWindow[];
  };
  busy: Interval[];
  hardBlocks: { interval: Interval; name?: string }[];
  softBlocks: SoftBlock[];
  exclusions?: Interval[];
  productivity: number[];
  targetDeficit: TargetDeficit | null;
  allowAfterDeadline?: boolean;
};

function bandKind(input: BandsInput, s: EpochMs, end: EpochMs): { kind: QualityBandKind; label?: string } {
  const s2 = input.settings.dayBoundaries;
  if (nightIntervals(s, end, s2, input.tz).length > 0) return { kind: 'blocked', label: 'Night' };
  const iv: Interval = { from: s, to: end };
  for (const hb of input.hardBlocks) {
    if (overlaps(iv, hb.interval)) return { kind: 'blocked', label: hb.name };
  }
  const buffer = input.settings.bufferMin;
  for (const bu of input.busy) {
    if (overlaps(iv, expandInterval(bu, buffer))) return { kind: 'blocked', label: 'Busy' };
  }
  for (const e of input.exclusions ?? []) {
    if (overlaps(iv, e)) return { kind: 'blocked', label: 'Busy' };
  }
  for (const sb of input.softBlocks) {
    if (overlaps(iv, sb.interval)) {
      return { kind: 'break', label: `${sb.name} \u00b7 learned ${Math.round(sb.confidence * 100)}%` };
    }
  }
  const c = scoreCandidate(toSuggestInput(input), s);
  return { kind: c.quality as QualityBandKind, label: undefined };
}

function toSuggestInput(input: BandsInput): SuggestInput {
  return {
    now: input.now,
    tz: input.tz,
    settings: input.settings,
    task: {
      id: '',
      spaceId: '',
      durationMin: input.task.durationMin,
      priority: input.task.priority,
      deadlineAt: input.task.deadlineAt,
      preferredWindows: input.task.preferredWindows,
    },
    range: { from: input.now, to: input.now },
    busy: input.busy,
    hardBlocks: input.hardBlocks.map((h) => h.interval),
    softBlocks: input.softBlocks,
    exclusions: input.exclusions ?? [],
    productivity: input.productivity,
    siblingOccurrences: [],
    allowAfterDeadline: input.allowAfterDeadline,
    targetDeficit: input.targetDeficit,
  };
}

/** Quality bands for every granularity start in `visibleRange`, merged into contiguous runs. */
export function qualityBands(input: BandsInput, visibleRange: Interval): QualityBand[] {
  const gran = input.settings.granularityMin * 60000;
  const dur = input.task.durationMin * 60000;
  const from = Math.ceil(visibleRange.from / gran) * gran;
  const bands: QualityBand[] = [];
  let cur: { from: EpochMs; to: EpochMs; kind: QualityBandKind; label?: string } | null = null;

  for (let s = from; s + dur <= visibleRange.to; s += gran) {
    const end = s + dur;
    const { kind, label } = bandKind(input, s, end);
    if (cur && cur.kind === kind && cur.label === label) {
      cur.to = end;
    } else {
      if (cur) bands.push({ from: cur.from, to: cur.to, quality: cur.kind, ...(cur.label !== undefined ? { label: cur.label } : {}) });
      cur = { from: s, to: end, kind, label };
    }
  }
  if (cur) bands.push({ from: cur.from, to: cur.to, quality: cur.kind, ...(cur.label !== undefined ? { label: cur.label } : {}) });
  return bands;
}
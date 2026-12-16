import type { EpochMs, Interval, LocalTime, TimeZone, Weekday } from '@prime/contracts';
import { addDays, toInstant, toLocal, weekdayOf } from '../time/helpers.ts';
import { clipInterval } from './intervals.ts';

/** A block definition (explicit or learned) before expansion. */
export type BlockLike = {
  weekdays: Weekday[];
  start: LocalTime;
  end: LocalTime; // end <= start ⇒ ends on the next calendar day
  name?: string;
  confidence?: number | null;
};

/** One expanded block occurrence within a range. */
export type ExpandedBlock = {
  interval: Interval;
  name?: string;
  confidence?: number | null;
};

/** Expand blocks into instant intervals within `[from, to)` in `tz`, clipping overlaps at the edges. */
export function expandBlocks(blocks: BlockLike[], from: EpochMs, to: EpochMs, tz: TimeZone): ExpandedBlock[] {
  const out: ExpandedBlock[] = [];
  for (const b of blocks) {
    const fromLocal = toLocal(from, tz);
    const toLocalDate = toLocal(to - 1, tz).date;
    let d = fromLocal.date;
    const lastDate = toLocalDate;
    while (d <= lastDate) {
      if (b.weekdays.includes(weekdayOf(d))) {
        const start = toInstant(d, b.start, tz);
        const end = b.end <= b.start ? toInstant(addDays(d, 1), b.end, tz) : toInstant(d, b.end, tz);
        const clipped = clipInterval({ from: start, to: end }, from, to);
        if (clipped) {
          const item: ExpandedBlock = { interval: clipped };
          if (b.name !== undefined) item.name = b.name;
          if (b.confidence !== undefined) item.confidence = b.confidence;
          out.push(item);
        }
      }
      d = addDays(d, 1);
    }
  }
  return out;
}

/** The instant intervals of a block, without metadata. */
export function expandBlockIntervals(blocks: BlockLike[], from: EpochMs, to: EpochMs, tz: TimeZone): Interval[] {
  return expandBlocks(blocks, from, to, tz).map((e) => e.interval);
}
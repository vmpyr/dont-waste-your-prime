import type { Executor } from '../../repos/mappers.ts';
import { repos } from '../../repos/index.ts';
import type { ServiceCtx } from '../context.ts';

/**
 * Timezone change: recompute future non-detached scheduled routine
 * occurrences from their local anchors (occurrenceDate + slotStart/slotEnd, or
 * the previous wall-clock placement for flexible) in the new TZ. Returns the
 * ids of changed tasks.
 */
export async function rematerializeFutureOccurrences(
  ctx: ServiceCtx,
  exec: Executor,
  oldTz: string,
  newTz: string,
): Promise<string[]> {
  const r = repos({ db: exec, userId: ctx.userId });
  const now = ctx.clock.now();
  const tasks = await r.tasks.list();
  const changed: string[] = [];
  for (const t of tasks) {
    if (t.status !== 'scheduled' || t.detached || t.startAt == null || t.startAt <= now) continue;
    let newStart: number;
    let newEnd: number;
    if (t.occurrenceDate != null && t.slotStart != null) {
      newStart = toInstantAt(t.occurrenceDate, t.slotStart, newTz);
      const end = t.slotEnd ?? t.slotStart;
      newEnd = end <= t.slotStart ? toInstantAt(addDaysL(t.occurrenceDate, 1), end, newTz) : toInstantAt(t.occurrenceDate, end, newTz);
    } else if (t.startAt != null && t.endAt != null) {
      // Flexible placement: keep the same wall clock in the new TZ.
      const wall = toLocalAt(t.startAt, oldTz);
      newStart = toInstantAt(wall.date, wall.time, newTz);
      newEnd = newStart + (t.endAt - t.startAt);
    } else {
      continue;
    }
    await r.tasks.update(t.id, { startAt: newStart, endAt: newEnd });
    changed.push(t.id);
  }
  return changed;
}

function toInstantAt(date: string, time: string, tz: string): number {
  return Temporal.PlainDateTime.from(`${date}T${time}`)
    .toZonedDateTime(tz, { disambiguation: 'compatible' })
    .epochMilliseconds;
}

function addDaysL(date: string, n: number): string {
  return Temporal.PlainDate.from(date).add({ days: n }).toString();
}

function toLocalAt(t: number, tz: string): { date: string; time: string } {
  const zdt = Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz);
  return { date: zdt.toPlainDate().toString(), time: zdt.toPlainTime().toString().slice(0, 5) };
}

import type { LocalDate } from '@prime/contracts';
import { addDays, expandDates, expandFlexiblePeriods, logicalDayOf, toInstant } from '@prime/core';
import type { Executor } from '../../repos/mappers.ts';
import { repos } from '../../repos/index.ts';
import type { RoutineDomain } from '../../repos/routines.ts';
import type { TaskDomain } from '../../repos/tasks.ts';
import type { ServiceCtx } from '../context.ts';

export interface MaterializeOpts {
  /** Transaction executor when materializing inside a larger mutation. */
  trx?: Executor;
  /** Extend materialization at least to this date (calendar fetch). */
  to?: LocalDate;
}

/** Per-routine, per-call occurrence budget (fixed rows + flexible slots). */
export const MAX_MATERIALIZED_ROWS = 2000;

/**
 * Ensure occurrence rows exist for a routine. Fixed: dates in
 * [today, min(max(today+56d, requested), today+400d)]. Flexible: current and
 * next period. Inserts are ON CONFLICT DO NOTHING; returns rows actually
 * created (for after-commit hooks). At most `MAX_MATERIALIZED_ROWS` rows are
 * created per call so a huge schedule cannot stall the event loop.
 */
export async function materializeRoutine(
  ctx: ServiceCtx,
  routine: RoutineDomain,
  opts: MaterializeOpts = {},
): Promise<TaskDomain[]> {
  const r = repos({ db: opts.trx ?? ctx.db, userId: ctx.userId });
  const settings = await r.settings.get();
  const tz = settings.timezone;
  const weekStart = settings.resolvedLocale.weekStart;
  const today = logicalDayOf(ctx.clock.now(), settings.dayBoundaries, tz);
  const maxTo = addDays(today, 400);
  const requested = opts.to ?? addDays(today, 56);
  const to: LocalDate = requested > maxTo ? maxTo : requested;

  const created: TaskDomain[] = [];
  let budget = MAX_MATERIALIZED_ROWS;
  // Segments form a timeline: each governs [effectiveFrom, next effectiveFrom).
  const segments = [...routine.schedule].sort((a, b) =>
    a.effectiveFrom < b.effectiveFrom ? -1 : 1,
  );
  for (let i = 0; i < segments.length && budget > 0; i++) {
    const seg = segments[i];
    if (seg == null || seg.effectiveFrom > to) continue;
    const next = segments[i + 1];
    const segTo = next != null && next.effectiveFrom <= to ? addDays(next.effectiveFrom, -1) : to;
    const from = seg.effectiveFrom > today ? seg.effectiveFrom : today;
    if (from > segTo) continue;
    if (seg.mode === 'fixed') {
      const dates = expandDates(seg.rule, from, segTo, weekStart);
      for (const { date, slots } of dates) {
        for (let slot = 0; slot < slots.length; slot++) {
          const s = slots[slot];
          if (s == null) continue;
          const existing = await r.tasks.findOccurrence(routine.id, date, slot);
          if (existing) continue;
          const start = toInstant(date, s.start, tz);
          const end =
            s.end <= s.start ? toInstant(addDays(date, 1), s.end, tz) : toInstant(date, s.end, tz);
          // Never create an occurrence whose slot has already elapsed (e.g. a
          // quick-add after the slot time) — it would show up as missed at once.
          if (end <= ctx.clock.now()) continue;
          const row = await r.tasks.insertOccurrence({
            routineId: routine.id,
            title: routine.title,
            spaceId: routine.spaceId,
            projectId: routine.projectId,
            estimateMin: slotMinutes(s),
            priority: routine.priority,
            remindersMode: routine.remindersMode,
            reminders: routine.reminders,
            notesMd: routine.defaultNotesMd,
            status: 'scheduled',
            occurrenceDate: date,
            occurrenceSlot: slot,
            slotStart: s.start,
            slotEnd: s.end,
            startAt: start,
            endAt: end,
          });
          if (row) {
            created.push(row);
            if (--budget <= 0) break;
          }
        }
        if (budget <= 0) break;
      }
    } else {
      const periods = expandFlexiblePeriods(seg.rule, from, addDays(from, 400), weekStart).slice(
        0,
        2,
      );
      for (const p of periods) {
        if (p.from > segTo) continue;
        for (let slot = 0; slot < seg.rule.count; slot++) {
          const existing = await r.tasks.findFlexible(routine.id, p.periodKey, slot);
          if (existing) continue;
          const row = await r.tasks.insertOccurrence({
            routineId: routine.id,
            title: routine.title,
            spaceId: routine.spaceId,
            projectId: routine.projectId,
            estimateMin: seg.rule.durationMin,
            priority: routine.priority,
            remindersMode: routine.remindersMode,
            reminders: routine.reminders,
            notesMd: routine.defaultNotesMd,
            status: 'unscheduled',
            periodKey: p.periodKey,
            occurrenceSlot: slot,
          });
          if (row) {
            created.push(row);
            if (--budget <= 0) break;
          }
        }
        if (budget <= 0) break;
      }
    }
  }
  if (to > (routine.materializedThrough ?? '')) {
    await r.routines.update(routine.id, { materializedThrough: to });
  }
  return created;
}

/** Materialize every active (non-archived) routine; returns all created rows. */
export async function materializeAll(
  ctx: ServiceCtx,
  opts: MaterializeOpts = {},
): Promise<TaskDomain[]> {
  const r = repos({ db: opts.trx ?? ctx.db, userId: ctx.userId });
  const routines = await r.routines.list();
  const created: TaskDomain[] = [];
  for (const routine of routines) {
    if (routine.archivedAt != null) continue;
    created.push(...(await materializeRoutine(ctx, routine, opts)));
  }
  return created;
}

/** Synchronous guarantee for calendar fetches: extend every routine through `to`. */
export async function ensureMaterializedThrough(ctx: ServiceCtx, to: LocalDate): Promise<void> {
  const routines = await ctx.repos.routines.list();
  const needs = routines.some((r) => r.archivedAt == null && (r.materializedThrough ?? '') < to);
  if (!needs) return;
  await materializeAll(ctx, { to });
}

/** Duration of a slot in minutes (end <= start ⇒ crosses midnight). */
export function slotMinutes(s: { start: string; end: string }): number {
  const start = parseLocalMinutes(s.start);
  let end = parseLocalMinutes(s.end);
  if (end <= start) end += 24 * 60;
  return Math.max(1, end - start);
}

function parseLocalMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

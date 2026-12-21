// Pure drag-snapping math. No DOM — unit-tested in isolation.
// All times are minutes since midnight of the target day (wall-clock).

/** Snap minutes-of-day to the top of the given slot (floor, default 15). */
export function snapMinute(min: number, step = 15): number {
  if (step <= 0) return Math.floor(min);
  return Math.floor(min / step) * step;
}

/** Clamp minutes-of-day into [0, 1440). */
export function clampDayMinutes(min: number): number {
  return Math.min(1440, Math.max(0, min));
}

/**
 * Pointer Y → minutes-of-day on the grid axis.
 * `rect` is the day column's bounding rect; `axisOriginMin` is the axis
 * origin as minutes-of-day (e.g. 07:00 → 420); `hourPx` is the hour height.
 */
export function yToDayMinutes(
  clientY: number,
  rect: { top: number; height: number },
  axisOriginMin: number,
  hourPx: number,
): number {
  const axisMin = ((clientY - rect.top) / hourPx) * 60;
  return axisOriginMin + axisMin;
}

/**
 * Snap a [start,end] minute range to the grid step, preserving duration
 * when `keepDuration` (Alt not held → keep the item's duration).
 */
export function snapRange(
  startMin: number,
  endMin: number,
  step = 15,
  keepDuration = true,
): { start: number; end: number } {
  const start = clampDayMinutes(snapMinute(startMin, step));
  if (!keepDuration) {
    const end = clampDayMinutes(snapMinute(endMin, step));
    return { start, end: Math.max(end, start + step) };
  }
  const duration = Math.max(step, Math.round(endMin - startMin));
  return { start, end: Math.min(1440, start + duration) };
}

/** Minutes-of-day → 'HH:MM'. */
export function minutesToTime(min: number): string {
  const m = Math.round(min) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

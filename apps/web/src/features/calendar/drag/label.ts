// Shared drag-label formatter ("Thu 09:00–11:00 · 2h" — dragging).
// Features can register an annotator (e.g. drag-hint quality) that appends
// " · Good · Before deadline Fri" to the label.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { TimeZone } from '@prime/contracts';
import { formatDuration, formatTime } from '@prime/core';

type DragLabelAnnotator = (from: number, to: number) => string | null;

let annotator: DragLabelAnnotator | null = null;

/** Register the drag-label suffix provider (call with null to clear). */
export function registerDragLabelAnnotator(fn: DragLabelAnnotator | null): void {
  annotator = fn;
}

export function useDragLabelFormatter(
  tz: TimeZone,
  hour12: boolean,
): (from: number, to: number) => string {
  const { t } = useTranslation('calendar');
  return useCallback(
    (from: number, to: number) => {
      const base = t('block.dragLabel', {
        day: t(
          `weekday.${Temporal.Instant.fromEpochMilliseconds(from).toZonedDateTimeISO(tz).dayOfWeek}`,
        ),
        from: formatTime(from, tz, hour12),
        to: formatTime(to, tz, hour12),
        duration: formatDuration(Math.max(1, Math.round((to - from) / 60000))),
      });
      const suffix = annotator?.(from, to);
      return suffix ? `${base} · ${suffix}` : base;
    },
    [t, tz, hour12],
  );
}

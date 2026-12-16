// Shared drag-label formatter ("Thu 09:00–11:00 · 2h" — dragging).
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { TimeZone } from '@prime/contracts';
import { formatDuration, formatTime } from '@prime/core';

export function useDragLabelFormatter(
  tz: TimeZone,
  hour12: boolean,
): (from: number, to: number) => string {
  const { t } = useTranslation('calendar');
  return useCallback(
    (from: number, to: number) =>
      t('block.dragLabel', {
        day: t(
          `weekday.${Temporal.Instant.fromEpochMilliseconds(from).toZonedDateTimeISO(tz).dayOfWeek}`,
        ),
        from: formatTime(from, tz, hour12),
        to: formatTime(to, tz, hour12),
        duration: formatDuration(Math.max(1, Math.round((to - from) / 60000))),
      }),
    [t, tz, hour12],
  );
}

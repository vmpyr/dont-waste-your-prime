// Activity tab: append-only timeline of state changes.
import { useTranslation } from 'react-i18next';
import type { ActivityKind, EpochMs, TaskActivityDTO, TimeZone } from '@prime/contracts';
import { formatDayLabel, formatTime, formatDuration } from '@prime/core/format';

export interface ActivityTimelineProps {
  activity: TaskActivityDTO[];
  tz: TimeZone;
  now: EpochMs;
}

export function ActivityTimeline({ activity, tz, now }: ActivityTimelineProps) {
  const { t } = useTranslation('drawer');
  if (activity.length === 0) {
    return <p className="fs-12 text-3">—</p>;
  }
  return (
    <div className="dr-activity">
      {activity.map((item) => (
        <div key={item.id} className="dr-activity__item">
          <span className="dr-activity__dot" />
          <div>
            <span className="dr-activity__text">{activityLabel(item, (k, o) => String(t(k, o as Record<string, unknown>)), tz)}</span>
            <span className="dr-activity__time">{formatWhen(item.at, now, tz)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

type Translate = (key: string, opts?: object) => string;

function activityLabel(item: TaskActivityDTO, t: Translate, tz: TimeZone): string {
  const data = item.data as Record<string, unknown> | null;
  switch (item.kind) {
    case 'created': {
      const space = data?.space != null && String(data.space) !== '' ? String(data.space) : null;
      return space != null ? t('activity.created', { space }) : t('activity.createdPlain');
    }
    case 'scheduled':
      return t('activity.scheduled', { range: String(data?.range ?? '') });
    case 'rescheduled':
      return t('activity.rescheduled', { from: String(data?.from ?? ''), to: String(data?.to ?? '') });
    case 'unscheduled':
      return t('activity.unscheduled');
    case 'started':
      return t('activity.started');
    case 'completed':
      return t('activity.completed', { time: data?.finishedAt ? formatTime(Number(data.finishedAt), tz) : '' });
    case 'skipped':
      return t('activity.skipped', { reason: String(data?.reason ?? '') });
    case 'reopened':
      return t('activity.reopened');
    case 'reflection_edited':
      return t('activity.reflectionEdited');
    case 'auto_skipped':
      return t('activity.autoSkipped', { reason: String(data?.reason ?? '') });
    case 'edited':
      return t('activity.edited');
    default:
      return item.kind as ActivityKind;
  }
}

function formatWhen(at: EpochMs, now: EpochMs, tz: TimeZone): string {
  const sameDay =
    Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(tz).toPlainDate().toString() ===
    Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(tz).toPlainDate().toString();
  if (sameDay) return formatTime(at, tz);
  return `${formatDayLabel(localDate(at, tz))} ${formatTime(at, tz)}`;
}

function localDate(t: EpochMs, tz: TimeZone): string {
  return Temporal.Instant.fromEpochMilliseconds(t).toZonedDateTimeISO(tz).toPlainDate().toString();
}

export { formatDuration };

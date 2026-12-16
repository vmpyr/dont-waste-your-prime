// Now line: thin accent line across the grid + label in the gutter;
// today's column gets a solid 2px line + dot.
import type { CSSProperties } from 'react';
import type { TimeZone } from '@prime/contracts';
import { formatTime } from '@prime/core';

export function nowHour(now: number, tz: TimeZone): number {
  const z = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(tz);
  return z.hour + z.minute / 60 + z.second / 3600;
}

export function NowLine({ now, tz, hour12 }: { now: number; tz: TimeZone; hour12: boolean }) {
  return (
    <span
      className="now-line"
      style={{ '--now': nowHour(now, tz) } as CSSProperties}
      aria-hidden="true"
    >
      <span className="now-line__label">{formatTime(now, tz, hour12)}</span>
    </span>
  );
}

export function NowLineToday({ now, tz }: { now: number; tz: TimeZone }) {
  return (
    <span
      className="now-line__today"
      style={{ '--now': nowHour(now, tz) } as CSSProperties}
      aria-hidden="true"
    />
  );
}

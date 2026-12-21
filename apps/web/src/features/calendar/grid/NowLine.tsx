// Now line: thin accent line across the grid + label in the gutter;
// today's column gets a solid 2px line + dot. Positions arrive pre-projected
// onto the segmented axis (`nowV` = axis hours using the virtual grid start).
import type { CSSProperties } from 'react';
import type { TimeZone } from '@prime/contracts';
import { formatTime } from '@prime/core';

export function NowLine({
  now,
  tz,
  hour12,
  nowV,
}: {
  now: number;
  tz: TimeZone;
  hour12: boolean;
  nowV: number;
}) {
  return (
    <span
      className="now-line"
      style={{ '--now': nowV } as CSSProperties}
      aria-hidden="true"
    >
      <span className="now-line__label">{formatTime(now, tz, hour12)}</span>
    </span>
  );
}

export function NowLineToday({ nowV }: { nowV: number }) {
  return (
    <span
      className="now-line__today"
      style={{ '--now': nowV } as CSSProperties}
      aria-hidden="true"
    />
  );
}

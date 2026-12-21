// 4px actual bar — a sibling of the block so it stays full opacity.
import type { CSSProperties } from 'react';
import type { TimeZone } from '@prime/contracts';
import { formatDuration, formatRange } from '@prime/core';
import { colorProps } from '../../../lib/color.ts';

interface Props {
  startH: number;
  durH: number;
  color: string;
  actualStart: number;
  actualEnd: number;
  tz: TimeZone;
  hour12: boolean;
}

export function ActualBar({ startH, durH, color, actualStart, actualEnd, tz, hour12 }: Props) {
  const cp = colorProps(color);
  const style = {
    '--a-start': startH,
    '--a-dur': Math.max(durH, 0.08),
    ...cp.style,
  } as CSSProperties;
  const duration = Math.max(1, Math.round((actualEnd - actualStart) / 60000));
  return (
    <span
      className={['actual-bar', cp.className].filter(Boolean).join(' ')}
      style={style}
      title={`${formatRange(actualStart, actualEnd, tz, hour12)} · ${formatDuration(duration)}`}
    />
  );
}

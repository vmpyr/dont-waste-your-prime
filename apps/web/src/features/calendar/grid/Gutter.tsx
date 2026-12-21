// Time gutter hour labels placed on the segmented calendar axis.
import type { CSSProperties, ReactNode } from 'react';
import type { CalendarAxis } from '@prime/core';

interface Props {
  axis: CalendarAxis;
  /** Wall-clock minutes of now — hides the colliding label. */
  nowMin?: number | null;
  /** Labels are a function of hour → text (i18n + hour12 formatting). */
  formatHour: (hour: number) => string;
}

export function Gutter({ axis, nowMin, formatHour }: Props) {
  const nowHour = nowMin != null ? Math.floor(nowMin / 60) : null;
  const labels: ReactNode[] = [];

  axis.segments.forEach((seg, si) => {
    if (seg.kind !== 'hours') return;
    const prev = axis.segments[si - 1];
    const next = axis.segments[si + 1];
    const first = Math.ceil(seg.startMin / 60);
    const last = Math.floor(seg.endMin / 60);
    for (let h = first; h <= last; h++) {
      if (h >= 24) continue;
      const min = h * 60;
      // The sleep strip at the seam already displays that boundary time.
      if (prev?.kind === 'sleep' && min === seg.startMin) continue;
      if (next?.kind === 'sleep' && min === seg.endMin) continue;
      const topPx = seg.topPx + ((min - seg.startMin) / 60) * axis.hourPx;
      const hidden = nowHour === h;
      labels.push(
        <span
          key={`${seg.startMin}-${h}`}
          className={['g-label', topPx === 0 && 'g-label--first', hidden && 'g-label--hidden']
            .filter(Boolean)
            .join(' ')}
          style={{ '--h': topPx / axis.hourPx } as CSSProperties}
        >
          {formatHour(h)}
        </span>,
      );
    }
  });

  return <>{labels}</>;
}

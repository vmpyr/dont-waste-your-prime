// Time gutter hour labels (axis origin → axis end, integer hours).
import type { CSSProperties } from 'react';

interface Props {
  axisStartH: number;
  axisEndH: number;
  /** Decimal hours-since-midnight of now — hides the colliding label. */
  nowH?: number | null;
  /** Labels are a function of hour → text (i18n + hour12 formatting). */
  formatHour: (hour: number) => string;
}

export function Gutter({ axisStartH, axisEndH, nowH, formatHour }: Props) {
  const hours: number[] = [];
  const first = Math.ceil(axisStartH);
  const last = Math.floor(axisEndH);
  for (let h = first; h <= last; h++) hours.push(h);
  const nowHour = nowH != null ? Math.floor(nowH) : null;

  return (
    <>
      {hours.map((h, i) => {
        const hidden = nowHour === h;
        return (
          <span
            key={h}
            className={['g-label', i === 0 && 'g-label--first', hidden && 'g-label--hidden']
              .filter(Boolean)
              .join(' ')}
            style={{ '--h': h } as CSSProperties}
          >
            {formatHour(h)}
          </span>
        );
      })}
    </>
  );
}

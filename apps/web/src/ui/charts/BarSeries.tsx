interface BarSeriesProps {
  data: Array<{ label: string; value: number; color?: string }>;
  width?: number;
  height?: number;
}

/** Simple vertical bar series (e.g. 12-week adherence). */
export function BarSeries({ data, width = 240, height = 80 }: BarSeriesProps) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const barW = width / data.length;
  return (
    <svg className="barseries" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img">
      {data.map((d, i) => {
        const h = (d.value / max) * (height - 4);
        return (
          <rect
            key={i}
            x={i * barW + barW * 0.15}
            y={height - h}
            width={barW * 0.7}
            height={h}
            fill={d.color ?? 'var(--accent)'}
            rx={2}
          />
        );
      })}
    </svg>
  );
}
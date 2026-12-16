interface HistogramProps {
  data: Array<{ label: string; count: number; color?: string }>;
  width?: number;
  height?: number;
}

/** Estimation-accuracy buckets histogram. */
export function Histogram({ data, width = 320, height = 120 }: HistogramProps) {
  const max = Math.max(...data.map((d) => d.count), 1);
  const barW = width / data.length;
  return (
    <svg className="histogram" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img">
      {data.map((d, i) => {
        const h = (d.count / max) * (height - 20);
        return (
          <g key={i}>
            <rect
              x={i * barW + 4}
              y={height - h}
              width={barW - 8}
              height={h}
              fill={d.color ?? 'var(--accent-soft)'}
              rx={2}
            />
            <text x={i * barW + barW / 2} y={height - h - 4} textAnchor="middle" fontSize={10} fill="var(--text-3)">
              {d.count}
            </text>
            <text x={i * barW + barW / 2} y={height - 4} textAnchor="middle" fontSize={9} fill="var(--text-3)">
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
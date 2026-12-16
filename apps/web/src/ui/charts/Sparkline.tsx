interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  className?: string;
}

/** 12-week completion sparkline: polyline + dots. */
export function Sparkline({ data, width = 240, height = 48, className = '' }: SparklineProps) {
  const max = Math.max(...data, 1);
  const stepX = data.length > 1 ? width / (data.length - 1) : width;
  const points = data.map((v, i) => `${i * stepX},${height - (v / max) * height}`).join(' ');
  return (
    <svg className={`spark ${className}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img">
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth={1.75} />
      {data.map((v, i) => (
        <circle key={i} cx={i * stepX} cy={height - (v / max) * height} r={2.5} fill="var(--accent)" />
      ))}
    </svg>
  );
}
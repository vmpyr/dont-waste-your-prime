interface Segment {
  value: number;
  color: string;
  label?: string;
}

interface StackedBarProps {
  segments: Segment[];
  width?: number;
  height?: number;
}

/** Horizontal stacked bar (reflections Early/Late/Skipped). */
export function StackedBar({ segments, width = 240, height = 16 }: StackedBarProps) {
  const total = segments.reduce((sum, s) => sum + s.value, 0) || 1;
  return (
    <svg className="stackedbar" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img">
      {segments.map((seg, i) => {
        const x = (segments.slice(0, i).reduce((sum, s) => sum + s.value, 0) / total) * width;
        const w = (seg.value / total) * width;
        return (
          <rect key={i} x={x} y={0} width={w} height={height} fill={seg.color} rx={2}>
            <title>{seg.label ?? ''}</title>
          </rect>
        );
      })}
    </svg>
  );
}
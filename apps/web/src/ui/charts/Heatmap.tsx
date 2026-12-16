const STEPS = 5;

/** 7×24 time-of-day heatmap; columns limited to day-zone hours by the caller. */
export function Heatmap({
  data,
  columns = 24,
  color = 'var(--accent)',
}: {
  /** 7×N matrix (rows = weekdays), each cell a minute count. */
  data: number[][];
  columns?: number;
  color?: string;
}) {
  const max = Math.max(1, ...data.flat());
  return (
    <div className="heatmap" style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
      {data.slice(0, 7).map((row, r) =>
        row.slice(0, columns).map((value, c) => {
          const level = value === 0 ? 0 : Math.max(1, Math.ceil((value / max) * STEPS));
          return (
            <span
              key={`${r}-${c}`}
              className={`hm-cell hm-${level}`}
              style={level > 0 ? { background: color } : undefined}
              title={`${value} min`}
            />
          );
        }),
      )}
    </div>
  );
}
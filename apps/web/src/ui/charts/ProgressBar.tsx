import type { CSSProperties } from 'react';

interface ProgressBarProps {
  /** 0..1 fraction done. */
  done: number;
  /** 0..1 fraction planned (may exceed done). */
  planned?: number;
  /** 0..1 target tick position. */
  target?: number;
  label?: string;
}

/** Target progress bar with done (solid), planned (tint) and target tick. */
export function ProgressBar({ done, planned, target, label }: ProgressBarProps) {
  const style = {
    '--done': `${Math.min(1, done) * 100}%`,
    '--planned': planned != null ? `${Math.min(1, planned) * 100}%` : undefined,
    '--tick': target != null ? `${Math.min(1, target) * 100}%` : undefined,
  } as CSSProperties;
  return (
    <span className="tprog" style={style} aria-label={label}>
      {target != null && <span className="tprog__tick" />}
      {planned != null && <span className="tprog__planned" />}
      <span className="tprog__done" />
    </span>
  );
}
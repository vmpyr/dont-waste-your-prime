import type { CSSProperties } from 'react';

/** `.skeleton` shimmer block (static when prefers-reduced-motion, via CSS). */
export function Skeleton({ style, className = '' }: { style?: CSSProperties; className?: string }) {
  return <span className={['skeleton', className].filter(Boolean).join(' ')} style={style} aria-hidden="true" />;
}
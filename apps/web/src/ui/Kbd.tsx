import type { ReactNode } from 'react';

/** Keyboard hint chip: `<kbd class="kbd">`. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}
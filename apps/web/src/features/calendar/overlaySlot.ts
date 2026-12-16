// Overlay-layer slot for the drag-hint bands: a render function per day
// column, registered once by the scheduling feature; the calendar renders it
// inside every day column (overlayLayer prop is threaded to TimeGrid).
import type { ReactNode } from 'react';
import type { DayModel } from './data.ts';

let layer: ((day: DayModel) => ReactNode) | null = null;

/** Register the per-day overlay renderer ( calls this at module load). */
export function registerOverlayLayer(fn: (day: DayModel) => ReactNode): void {
  layer = fn;
}

/** Current overlay renderer, or null when unregistered. */
export function getOverlayLayer(): ((day: DayModel) => ReactNode) | null {
  return layer;
}

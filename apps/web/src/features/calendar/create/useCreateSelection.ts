// Click-drag selection on empty grid: pointer Y → minutes-of-day range in
// one column; on release (with a real drag) opens the create popover beside it.
import { useCallback } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { LocalDate } from '@prime/contracts';
import { snapMinute } from '../drag/snapping.ts';
import { useGridSelection } from './selection.ts';
import type { AnchorRect } from './InlineCreatePopover.tsx';

export interface CreateComplete {
  date: LocalDate;
  fromMin: number;
  toMin: number;
  anchor: AnchorRect;
}

interface Options {
  axisStartH: number;
  hourPx: number;
  granularityMin: number;
  onComplete: (target: CreateComplete) => void;
}

export function useCreateSelection({ axisStartH, hourPx, granularityMin, onComplete }: Options) {
  return useCallback(
    (date: LocalDate, e: ReactPointerEvent, el: HTMLElement) => {
      if (e.pointerType === 'touch') return;
      e.preventDefault();
      const startMin = minutesFromClientY(e.clientY, el, axisStartH, hourPx);
      useGridSelection.getState().set({ date, fromMin: startMin, toMin: startMin });
      el.setPointerCapture(e.pointerId);
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const cur = minutesFromClientY(ev.clientY, el, axisStartH, hourPx);
        if (Math.abs(ev.clientY - e.clientY) > 6) moved = true;
        useGridSelection.getState().set({
          date,
          fromMin: Math.min(startMin, cur),
          toMin: Math.max(startMin, cur),
        });
      };

      const onUp = (ev: PointerEvent) => {
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
        try {
          el.releasePointerCapture(e.pointerId);
        } catch {
          /* already released */
        }
        const sel = useGridSelection.getState().sel;
        const duration = sel ? sel.toMin - sel.fromMin : 0;
        useGridSelection.getState().clear();
        if (!moved || !sel || duration < granularityMin) return;
        ev.preventDefault();
        const fromAxis = sel.fromMin / 60 - axisStartH;
        const toAxis = sel.toMin / 60 - axisStartH;
        const rect = el.getBoundingClientRect();
        onComplete({
          date,
          fromMin: snapMinute(sel.fromMin, granularityMin),
          toMin: snapMinute(sel.toMin, granularityMin),
          anchor: {
            left: rect.left,
            right: rect.right,
            top: rect.top + fromAxis * hourPx,
            bottom: rect.top + toAxis * hourPx,
          },
        });
      };

      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
    },
    [axisStartH, hourPx, granularityMin, onComplete],
  );
}

function minutesFromClientY(
  clientY: number,
  el: HTMLElement,
  axisStartH: number,
  hourPx: number,
): number {
  const rect = el.getBoundingClientRect();
  return axisStartH * 60 + ((clientY - rect.top) / hourPx) * 60;
}

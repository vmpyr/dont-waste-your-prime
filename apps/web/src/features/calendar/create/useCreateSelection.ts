// Click-drag selection on empty grid: pointer Y → minutes-of-day range in
// one column, snapped to slot tops while dragging; on release (with a real
// drag) opens the create popover beside it.
import { useCallback } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { LocalDate } from '@prime/contracts';
import { axisMinToY, axisYToMin, type CalendarAxis } from '@prime/core';
import { clampDayMinutes, snapMinute } from '../drag/snapping.ts';
import { useGridSelection, type GridSelection } from './selection.ts';
import type { AnchorRect } from './InlineCreatePopover.tsx';

export interface CreateComplete {
  date: LocalDate;
  fromMin: number;
  toMin: number;
  anchor: AnchorRect;
}

interface Options {
  axis: CalendarAxis;
  granularityMin: number;
  onComplete: (target: CreateComplete) => void;
}

/** Snap a raw pointer minute to the top of its slot, clamped to the day. */
export function snapSelectionSlot(minutes: number, granularityMin: number): number {
  return clampDayMinutes(snapMinute(minutes, granularityMin));
}

/** Build the snapped [from, to] selection range with a minimum span of one slot. */
export function selectionRange(
  date: LocalDate,
  anchorSlot: number,
  curSlot: number,
  granularityMin: number,
): GridSelection {
  const anchor = clampDayMinutes(anchorSlot);
  const cur = clampDayMinutes(curSlot);
  const fromMin = Math.min(anchor, cur);
  let toMin = Math.max(anchor, cur);
  if (toMin === fromMin) {
    const step = granularityMin > 0 ? granularityMin : 15;
    toMin = Math.min(24 * 60, fromMin + step);
  }
  return { date, fromMin, toMin };
}

export function useCreateSelection({ axis, granularityMin, onComplete }: Options) {
  return useCallback(
    (date: LocalDate, e: ReactPointerEvent, el: HTMLElement) => {
      if (e.pointerType === 'touch') return;
      e.preventDefault();
      const snap = (clientY: number) =>
        snapSelectionSlot(minutesFromClientY(clientY, el, axis), granularityMin);
      const anchorSlot = snap(e.clientY);
      useGridSelection.getState().set({ date, fromMin: anchorSlot, toMin: anchorSlot });
      el.setPointerCapture(e.pointerId);
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        if (Math.abs(ev.clientY - e.clientY) > 6) moved = true;
        if (!moved) return;
        const curSlot = snap(ev.clientY);
        useGridSelection.getState().set(selectionRange(date, anchorSlot, curSlot, granularityMin));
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
        const rect = el.getBoundingClientRect();
        onComplete({
          date,
          fromMin: sel.fromMin,
          toMin: sel.toMin,
          anchor: {
            left: rect.left,
            right: rect.right,
            top: rect.top + axisMinToY(axis, sel.fromMin),
            bottom: rect.top + axisMinToY(axis, sel.toMin),
          },
        });
      };

      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
    },
    [axis, granularityMin, onComplete],
  );
}

function minutesFromClientY(clientY: number, el: HTMLElement, axis: CalendarAxis): number {
  const rect = el.getBoundingClientRect();
  return axisYToMin(axis, clientY - rect.top);
}

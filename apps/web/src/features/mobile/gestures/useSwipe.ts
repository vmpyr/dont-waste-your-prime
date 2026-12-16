// useSwipe: pointer-based horizontal swipe detection for the week strip and
// block reveal. Tracks a gesture from pointerdown; the element should carry
// `touch-action: pan-y` (CSS) so horizontal moves reach us while vertical
// scrolling stays native (vertical-scroll lock).
import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { resolveSwipe, type SwipeDirection } from './resolve.ts';

export interface UseSwipeOptions {
  /** Fired on release when a horizontal swipe cleared the threshold. */
  onSwipe: (direction: SwipeDirection, dx: number) => void;
  /** Live horizontal offset while a gesture is horizontal-dominant. */
  onMove?: (dx: number) => void;
  /** Reset callbacks (snap back / close reveals) when a gesture aborts. */
  onCancel?: () => void;
  threshold?: number;
  /** Horizontal dominance factor before the gesture counts as horizontal. */
  axisFactor?: number;
}

export interface SwipeHandlers {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
}

export function useSwipe({
  onSwipe,
  onMove,
  onCancel,
  threshold = 48,
  axisFactor = 1.5,
}: UseSwipeOptions): SwipeHandlers {
  // Keep the latest callbacks reachable from the gesture listeners.
  const opts = useRef({ onSwipe, onMove, onCancel, threshold, axisFactor });
  useEffect(() => {
    opts.current = { onSwipe, onMove, onCancel, threshold, axisFactor };
  });
  const gesture = useRef<{ pointerId: number; startX: number; startY: number } | null>(null);

  function cleanup(): void {
    gesture.current = null;
    window.removeEventListener('pointermove', onMoveWindow);
    window.removeEventListener('pointerup', onUpWindow);
    window.removeEventListener('pointercancel', onCancelWindow);
  }

  function onMoveWindow(e: PointerEvent): void {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    // Horizontal dominance flips the gesture on; anything else lets scroll win.
    if (Math.abs(dx) >= Math.abs(dy) * opts.current.axisFactor && Math.abs(dx) > 12) {
      opts.current.onMove?.(dx);
    }
  }

  function onUpWindow(e: PointerEvent): void {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    const o = opts.current;
    const result = resolveSwipe(g.startX, g.startY, e.clientX, e.clientY, {
      threshold: o.threshold,
      axisFactor: o.axisFactor,
    });
    cleanup();
    if (result.direction === 'left' || result.direction === 'right') {
      o.onSwipe(result.direction, result.dx);
    } else {
      o.onCancel?.();
    }
  }

  function onCancelWindow(e: PointerEvent): void {
    if (!gesture.current || e.pointerId !== gesture.current.pointerId) return;
    cleanup();
    opts.current.onCancel?.();
  }

  function onPointerDown(e: ReactPointerEvent<HTMLElement>): void {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    gesture.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY };
    window.addEventListener('pointermove', onMoveWindow);
    window.addEventListener('pointerup', onUpWindow);
    window.addEventListener('pointercancel', onCancelWindow);
  }

  return { onPointerDown };
}

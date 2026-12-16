// useLongPress: pointer-based press-and-hold (300ms + haptic tick). Movement
// beyond `moveCancelPx` before the delay fires cancels the long-press, so
// scroll/drag gestures are never hijacked. Callers check `didLongPress()` in
// their onClick to suppress the tap that follows a fired long-press.
import { useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

export interface UseLongPressOptions {
  onLongPress: () => void;
  delay?: number;
  moveCancelPx?: number;
  vibrateMs?: number;
}

export interface LongPressHandlers {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
}

export function useLongPress({
  onLongPress,
  delay = 300,
  moveCancelPx = 8,
  vibrateMs = 10,
}: UseLongPressOptions): LongPressHandlers & { didLongPress: () => boolean } {
  const opts = useRef({ onLongPress, delay, moveCancelPx, vibrateMs });
  useEffect(() => {
    opts.current = { onLongPress, delay, moveCancelPx, vibrateMs };
  });
  const timer = useRef(0);
  const origin = useRef({ x: 0, y: 0 });
  const fired = useRef(false);

  function clear(): void {
    window.clearTimeout(timer.current);
    timer.current = 0;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLElement>): void {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    fired.current = false;
    origin.current = { x: e.clientX, y: e.clientY };
    clear();
    timer.current = window.setTimeout(() => {
      fired.current = true;
      if (opts.current.vibrateMs > 0) navigator.vibrate?.(opts.current.vibrateMs);
      opts.current.onLongPress();
    }, opts.current.delay);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLElement>): void {
    if (!timer.current) return;
    const dx = e.clientX - origin.current.x;
    const dy = e.clientY - origin.current.y;
    if (Math.hypot(dx, dy) > opts.current.moveCancelPx) clear();
  }

  function cancel(): void {
    clear();
    fired.current = false;
  }

  function didLongPress(): boolean {
    const value = fired.current;
    fired.current = false;
    return value;
  }

  return {
    onPointerDown,
    onPointerUp: cancel,
    onPointerMove,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    didLongPress,
  };
}

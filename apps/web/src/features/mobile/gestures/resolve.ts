// Pure swipe geometry: classify a pointer movement as a horizontal/vertical
// swipe (or none) once it clears the threshold and dominates the other axis.
export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

export interface SwipeGesture {
  direction: SwipeDirection | null;
  dx: number;
  dy: number;
}

export interface SwipeResolveOptions {
  threshold?: number;
  /** Dominance factor: |dx| must exceed |dy| × this to count as horizontal. */
  axisFactor?: number;
}

/** Classify a drag from its start point. Below threshold → direction null. */
export function resolveSwipe(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  opts: SwipeResolveOptions = {},
): SwipeGesture {
  const { threshold = 48, axisFactor = 1.5 } = opts;
  const dx = endX - startX;
  const dy = endY - startY;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (absX < threshold && absY < threshold) return { direction: null, dx, dy };

  if (absX >= absY * axisFactor && absX >= threshold) {
    return { direction: dx < 0 ? 'left' : 'right', dx, dy };
  }
  if (absY >= absX * axisFactor && absY >= threshold) {
    return { direction: dy < 0 ? 'up' : 'down', dx, dy };
  }
  return { direction: null, dx, dy };
}

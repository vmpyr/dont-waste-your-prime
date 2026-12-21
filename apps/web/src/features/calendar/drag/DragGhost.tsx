// Portal drag ghost. Rendered only at drag start/end;
// during a move the controller updates its transform + label via rAF.
import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDrag } from '../../../state/drag.ts';
import { blockColorProps } from '../../../lib/color.ts';
import { dragController } from './controller.ts';

export function DragGhost() {
  const session = useDrag((s) => s.session);
  const ghostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  // createPortal mounts synchronously on the first render, so the ref is
  // already populated when this layout effect runs (FloatingPortal deferred
  // to a second render, leaving the controller without a ghost element).
  useLayoutEffect(() => {
    if (session) {
      dragController.attachGhost(ghostRef.current, labelRef.current);
    } else {
      dragController.attachGhost(null, null);
    }
    return () => dragController.attachGhost(null, null);
  }, [session]);

  const item = dragController.activeItem;
  if (!session || !item) return null;

  const cp = blockColorProps(item.color, item.projectColor);
  const classes = ['blk', 'cal-drag-ghost', item.size, 'is-dragging', cp.className]
    .filter(Boolean)
    .join(' ');

  // Frame-0 position: width 180, height cap 18 — the controller repositions
  // the moment attachGhost runs, so this only paints for one frame.
  const { x, y } = dragController.pointerPos;

  return createPortal(
    <div
      ref={ghostRef}
      className={classes}
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        width: 180,
        transform: `translate3d(${Math.round(x - 90)}px, ${Math.round(y - 18)}px, 0)`,
        willChange: 'transform',
        ...cp.style,
      }}
      aria-hidden="true"
    >
      <span ref={labelRef} className="blk__drag-label" />
      <span className="blk__title">{item.title}</span>
      <span className="blk__time" />
    </div>,
    document.body,
  );
}

// Portal drag ghost. Rendered only at drag start/end;
// during a move the controller updates its transform + label via rAF.
import { useEffect, useRef } from 'react';
import { FloatingPortal } from '@floating-ui/react';
import { useDrag } from '../../../state/drag.ts';
import { dragController } from './controller.ts';

export function DragGhost() {
  const session = useDrag((s) => s.session);
  const ghostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (session && ghostRef.current) {
      dragController.attachGhost(ghostRef.current, labelRef.current);
    } else {
      dragController.attachGhost(null, null);
    }
  }, [session]);

  const item = dragController.activeItem;
  if (!session || !item) return null;

  const classes = [
    'blk',
    item.size,
    'is-dragging',
    `c-${item.color}`,
    item.projectColor && `p-${item.projectColor}`,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <FloatingPortal>
      <div
        ref={ghostRef}
        className={classes}
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          willChange: 'transform',
          zIndex: 60,
          pointerEvents: 'none',
        }}
        aria-hidden="true"
      >
        <span ref={labelRef} className="blk__drag-label" />
        <span className="blk__title">{item.title}</span>
        <span className="blk__time" />
      </div>
    </FloatingPortal>
  );
}

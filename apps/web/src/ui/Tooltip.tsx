import { useState, type ReactNode } from 'react';
import {
  FloatingPortal,
  autoUpdate,
  offset,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
} from '@floating-ui/react';
import type { Placement } from '@floating-ui/react';

export interface TooltipProps {
  label: ReactNode;
  children: ReactNode;
  placement?: Placement;
}

/** Tooltip on hover/focus with 500ms delay. */
export function Tooltip({ label, children, placement = 'top' }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    middleware: [offset(6)],
    whileElementsMounted: autoUpdate,
  });
  const hover = useHover(context, {
    delay: { open: 500, close: 100 },
    move: false,
  });
  const focus = useFocus(context);
  const dismiss = useDismiss(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss]);

  return (
    <>
      <span ref={refs.setReference} {...getReferenceProps()} style={{ display: 'inline-flex' }}>
        {children}
      </span>
      {open && (
        <FloatingPortal>
          <div
            // eslint-disable-next-line react-hooks/refs
            ref={refs.setFloating}
            style={floatingStyles}
            className="tip"
            role="tooltip"
            {...getFloatingProps()}
          >
            {label}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
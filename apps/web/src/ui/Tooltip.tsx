import { useState, type ReactNode } from 'react';
import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
} from '@floating-ui/react';
import type { Placement } from '@floating-ui/react';
import './tooltip.css';

export interface TooltipProps {
  label: ReactNode;
  children: ReactNode;
  placement?: Placement;
  /** Open delay in ms (default 500). */
  delay?: number;
  /** Also toggle on click/tap (for touch devices without hover). */
  openOnClick?: boolean;
}

/** Tooltip on hover/focus with 500ms default delay; flips/shifts to stay on-screen. */
export function Tooltip({ label, children, placement = 'top', delay = 500, openOnClick = false }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const hover = useHover(context, {
    delay: { open: delay, close: 100 },
    move: false,
  });
  const focus = useFocus(context);
  const click = useClick(context, { enabled: openOnClick });
  const dismiss = useDismiss(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, click, dismiss]);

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
            className="ui-tooltip"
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

import { createContext, useRef, useState, type ReactNode } from 'react';
import {
  FloatingPortal,
  arrow,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import type { Placement } from '@floating-ui/react';

/** Lets content inside a popover close it (e.g. after navigation). */
export const PopoverCloseContext = createContext<(() => void) | null>(null);

export interface PopoverProps {
  trigger: ReactNode;
  content: ReactNode;
  placement?: Placement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

/** Anchored popover with arrow, flip/shift, Esc + outside-click close. */
export function Popover({
  trigger,
  content,
  placement = 'bottom',
  open: controlledOpen,
  onOpenChange,
  className = '',
}: PopoverProps) {
  const [uncontrolled, setUncontrolled] = useState(false);
  const open = controlledOpen ?? uncontrolled;
  const setOpen = (v: boolean) => {
    if (controlledOpen === undefined) setUncontrolled(v);
    onOpenChange?.(v);
  };

  const arrowRef = useRef<HTMLSpanElement>(null);
  const { refs, floatingStyles, context, middlewareData, placement: finalPlacement } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    middleware: [offset(8), flip(), shift({ padding: 8 }), arrow({ element: arrowRef })], // eslint-disable-line react-hooks/refs
    whileElementsMounted: autoUpdate,
  });

  const click = useClick(context, { toggle: true });
  const dismiss = useDismiss(context, {
    outsidePress: true,
    escapeKey: true,
  });
  const role = useRole(context, { role: 'dialog' });
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss, role]);

  return (
    <>
      <span ref={refs.setReference} {...getReferenceProps()}>
        {trigger}
      </span>
      {open && (
        <FloatingPortal>
          <div
            // eslint-disable-next-line react-hooks/refs
            ref={refs.setFloating}
            style={floatingStyles}
            className={`popover popover--${finalPlacement.split('-')[0]} ${className}`}
            {...getFloatingProps()}
          >
            <span
              ref={arrowRef}
              className="popover__arrow"
              style={{
                left: middlewareData.arrow?.x,
                top: middlewareData.arrow?.y,
              }}
            />
            <PopoverCloseContext.Provider value={() => setOpen(false)}>
              {content}
            </PopoverCloseContext.Provider>
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
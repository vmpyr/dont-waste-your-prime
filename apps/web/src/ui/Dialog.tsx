import { useEffect, type ReactNode } from 'react';
import {
  FloatingFocusManager,
  FloatingOverlay,
  FloatingPortal,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { IconButton } from './IconButton.tsx';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

/** Modal dialog over a scrim with focus trap + Esc. */
export function Dialog({ open, onOpenChange, title, children, footer, width = 480 }: DialogProps) {
  const { refs, context } = useFloating({ open, onOpenChange });
  const dismiss = useDismiss(context, {
    outsidePress: (event) => !(event.target as Element | null)?.closest('.popover'),
    escapeKey: false,
  });
  const role = useRole(context, { role: 'dialog' });
  const { getFloatingProps } = useInteractions([dismiss, role]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.popover')) onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <FloatingPortal>
      <FloatingOverlay lockScroll className="scrim">
        <FloatingFocusManager
          context={context}
          modal={false}
          initialFocus={refs.floating} /* eslint-disable-line react-hooks/refs */
        >
          <div
            // eslint-disable-next-line react-hooks/refs
            ref={refs.setFloating}
            className="dialog"
            style={{ width }}
            aria-modal="true"
            {...getFloatingProps()}
          >
            <div className="dialog__header">
              <span className="dialog__title">{title}</span>
              <IconButton icon="x" size="sm" label="Close" onClick={() => onOpenChange(false)} />
            </div>
            <div className="dialog__body">{children}</div>
            {footer && <div className="dialog__footer">{footer}</div>}
          </div>
        </FloatingFocusManager>
      </FloatingOverlay>
    </FloatingPortal>
  );
}
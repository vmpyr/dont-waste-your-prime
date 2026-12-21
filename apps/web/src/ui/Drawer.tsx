import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './IconButton.tsx';

const OUTSIDE_IGNORE =
  '[data-floating-ui-portal], .popover, .scrim, .dialog, .menu, .toasts, .toast, ' +
  '.cp-surface, .cp-center, .sg-center';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  header?: ReactNode;
  tabs?: ReactNode;
  footer?: ReactNode;
  width?: number;
  children: ReactNode;
}

/** Right-side drawer (420px; routine 680px) overlaying the canvas. */
export function Drawer({ open, onClose, header, tabs, footer, width = 420, children }: DrawerProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (ref.current?.contains(target)) return;
      if (target.closest(OUTSIDE_IGNORE)) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div ref={ref} className="drawer" style={{ width }} role="dialog" aria-modal="true">
      <div className="drawer__header">
        {header}
        <IconButton icon="x" size="sm" label="Close" onClick={onClose} style={{ flex: 'none' }} />
      </div>
      {tabs && <div className="drawer__tabs">{tabs}</div>}
      <div className="drawer__body">{children}</div>
      {footer && <div className="drawer__footer">{footer}</div>}
    </div>,
    document.body,
  );
}
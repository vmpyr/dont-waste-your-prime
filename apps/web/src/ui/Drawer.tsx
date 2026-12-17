import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './IconButton.tsx';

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
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="drawer" style={{ width }} role="dialog" aria-modal="true">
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
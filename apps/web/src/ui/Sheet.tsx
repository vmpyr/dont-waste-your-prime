import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './IconButton.tsx';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  detent?: 50 | 92;
  hideHeader?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}

/** Mobile bottom sheet with grab handle, detents 50/92%. */
export function Sheet({ open, onClose, title, detent = 92, hideHeader = false, children, footer }: SheetProps) {
  if (!open) return null;
  return createPortal(
    <div className="sheet" style={{ height: `${detent}%` }} role="dialog" aria-modal="true">
      <div className="sheet__handle" />
      {!hideHeader && (
        <div className="sheet__header">
          <span className="sheet__title">{title}</span>
          <IconButton icon="x" label="Close" onClick={onClose} />
        </div>
      )}
      <div className="sheet__body">{children}</div>
      {footer && <div className="sheet__footer">{footer}</div>}
    </div>,
    document.body,
  );
}
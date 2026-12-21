import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './IconButton.tsx';

const OUTSIDE_IGNORE =
  '[data-floating-ui-portal], .popover, .scrim, .dialog, .menu, .toasts, .toast, ' +
  '.cp-surface, .cp-center, .sg-center';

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
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      onClose();
    };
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
    <div ref={ref} className="sheet" style={{ height: `${detent}%` }} role="dialog" aria-modal="true">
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
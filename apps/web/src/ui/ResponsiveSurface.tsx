import type { ReactNode } from 'react';
import { useBreakpoint } from '../hooks/useBreakpoint.ts';
import { Popover, type PopoverProps } from './Popover.tsx';
import { Sheet, type SheetProps } from './Sheet.tsx';

export interface ResponsiveSurfaceProps {
  trigger: ReactNode;
  content: ReactNode;
  mobile?: 'sheet';
  detent?: 50 | 92;
  placement?: PopoverProps['placement'];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** Popover on desktop/tablet, Sheet on mobile. */
export function ResponsiveSurface({
  trigger,
  content,
  detent = 92,
  placement,
  open,
  onOpenChange,
}: ResponsiveSurfaceProps) {
  const breakpoint = useBreakpoint();
  if (breakpoint === 'mobile') {
    const sheetProps: SheetProps = {
      open: open ?? false,
      onClose: () => onOpenChange?.(false),
      detent,
      children: content,
    };
    return (
      <>
        {trigger}
        <Sheet {...sheetProps} />
      </>
    );
  }
  return (
    <Popover trigger={trigger} content={content} placement={placement} open={open} onOpenChange={onOpenChange} />
  );
}
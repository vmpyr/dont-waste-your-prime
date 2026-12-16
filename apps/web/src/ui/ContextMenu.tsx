import { useState, type ReactNode } from 'react';
import { FloatingPortal, autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { Menu, type MenuItem } from './Menu.tsx';

interface ContextMenuProps {
  items: MenuItem[];
  children: ReactNode;
}

/** Right-click context menu anchored at the pointer. */
export function ContextMenu({ items, children }: ContextMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const { refs, floatingStyles } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'bottom-start',
    middleware: [offset(4), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={(e) => {
          setPos({ x: e.clientX, y: e.clientY });
          setOpen(true);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          setPos({ x: e.clientX, y: e.clientY });
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setOpen(true);
        }}
        ref={refs.setReference}
      >
        {children}
      </div>
      {open && (
        <FloatingPortal>
          <div
            style={{ ...floatingStyles, top: pos.y, left: pos.x }}
            className="menu"
            role="menu"
            tabIndex={-1}
            // eslint-disable-next-line react-hooks/refs
            ref={refs.setFloating}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          >
            <Menu
              items={items.map((i) => ({
                ...i,
                onSelect: () => {
                  setOpen(false);
                  i.onSelect();
                },
              }))}
            />
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
import { useEffect, useState, type ReactNode } from 'react';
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

  // Close on outside click, right-click elsewhere, Escape, scroll or blur.
  useEffect(() => {
    if (!open) return;
    const closeMenu = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      if (refs.floating.current && !refs.floating.current.contains(e.target as Node)) {
        closeMenu();
      }
    };
    const onContextMenu = (e: MouseEvent) => {
      if (refs.floating.current && !refs.floating.current.contains(e.target as Node)) {
        closeMenu();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
      }
    };
    const onScroll = (e: Event) => {
      if (
        refs.floating.current &&
        e.target instanceof Node &&
        refs.floating.current.contains(e.target)
      ) {
        return;
      }
      closeMenu();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', closeMenu);
      window.removeEventListener('resize', closeMenu);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open, refs]);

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
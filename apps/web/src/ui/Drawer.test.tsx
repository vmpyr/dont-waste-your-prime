import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Drawer } from './Drawer.tsx';

afterEach(cleanup);

describe('Drawer outside click', () => {
  it('calls onClose when clicking outside the drawer', () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose}>
        <div data-testid="drawer-content" />
      </Drawer>,
    );
    fireEvent.pointerDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not close when clicking inside the drawer', () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose}>
        <button type="button" aria-label="inside" data-testid="inside-button" />
      </Drawer>,
    );
    fireEvent.pointerDown(screen.getByTestId('inside-button'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not close when clicking a portaled overlay on top of the drawer', () => {
    const onClose = vi.fn();
    render(
      <>
        <Drawer open onClose={onClose}>
          <div data-testid="drawer-content" />
        </Drawer>
        <div data-floating-ui-portal>
          <div className="popover" data-testid="portal-popover" />
        </div>
        <div className="toast" data-testid="toast" />
      </>,
    );
    fireEvent.pointerDown(screen.getByTestId('portal-popover'));
    fireEvent.pointerDown(screen.getByTestId('toast'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ignores non-primary mouse buttons', () => {
    const onClose = vi.fn();
    render(
      <Drawer open onClose={onClose}>
        <div data-testid="drawer-content" />
      </Drawer>,
    );
    fireEvent.pointerDown(document.body, { pointerType: 'mouse', button: 2 });
    expect(onClose).not.toHaveBeenCalled();
  });
});

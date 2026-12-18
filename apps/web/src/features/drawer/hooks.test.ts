// useDebouncedAutosave must flush pending changes on unmount so closing a drawer
// within the 600ms debounce window never loses edits.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedAutosave } from './hooks.ts';

describe('useDebouncedAutosave', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('flushes pending changes synchronously on unmount before the debounce fires', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const { result, unmount } = renderHook(() => useDebouncedAutosave(true, run));

    act(() => result.current.markDirty({ title: 'Edited' }));
    // Unmount before 600ms elapses.
    unmount();

    // The pending patch is flushed immediately, not waiting for the timer.
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith({ title: 'Edited' });
  });

  it('does not flush on unmount when nothing is pending', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const { unmount } = renderHook(() => useDebouncedAutosave(true, run));
    unmount();
    expect(run).not.toHaveBeenCalled();
  });

  it('debounces 600ms after the last keystroke via revision bump', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const { result } = renderHook(() => useDebouncedAutosave(true, run));

    act(() => result.current.markDirty({ title: 'A' }));
    act(() => vi.advanceTimersByTime(300));
    act(() => result.current.markDirty({ title: 'AB' }));
    act(() => vi.advanceTimersByTime(300));
    // Only 300ms after the second edit → not fired yet.
    expect(run).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith({ title: 'AB' });
  });
});
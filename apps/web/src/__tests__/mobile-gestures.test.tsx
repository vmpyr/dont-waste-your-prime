// Gesture tests: pure swipe resolver, pointer-simulated useSwipe/useLongPress
// and the BlockSwipe reveal component (right → complete, left → skip).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveSwipe, type SwipeDirection } from '../features/mobile/gestures/resolve.ts';
import { useLongPress } from '../features/mobile/gestures/useLongPress.ts';
import { useSwipe } from '../features/mobile/gestures/useSwipe.ts';
import { BlockSwipe } from '../features/mobile/gestures/BlockSwipe.tsx';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? key.replace(/\{\{(\w+)\}\}/g, (_, k) => String(opts[k] ?? '')) : key,
  }),
}));

vi.mock('../features/completion/index.ts', () => ({
  openCompletion: vi.fn(),
  openSkip: vi.fn(),
}));
vi.mock('../features/suggest/index.ts', () => ({
  openSuggest: vi.fn(),
}));

import { openCompletion, openSkip } from '../features/completion/index.ts';
import { openSuggest } from '../features/suggest/index.ts';

const mockedOpenCompletion = vi.mocked(openCompletion);
const mockedOpenSkip = vi.mocked(openSkip);
const mockedOpenSuggest = vi.mocked(openSuggest);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('resolveSwipe', () => {
  it('classifies horizontal swipes past the threshold', () => {
    expect(resolveSwipe(0, 0, 80, 5).direction).toBe('right');
    expect(resolveSwipe(0, 0, -80, 5).direction).toBe('left');
  });

  it('classifies vertical swipes past the threshold', () => {
    expect(resolveSwipe(0, 0, 5, 80).direction).toBe('down');
    expect(resolveSwipe(0, 0, 5, -80).direction).toBe('up');
  });

  it('returns null below the threshold or for diagonal movement', () => {
    expect(resolveSwipe(0, 0, 20, 10).direction).toBeNull();
    expect(resolveSwipe(0, 0, 60, 55).direction).toBeNull();
  });
});

describe('useSwipe', () => {
  function SwipeHarness({ onSwipe }: { onSwipe: (direction: SwipeDirection, dx: number) => void }) {
    const { onPointerDown } = useSwipe({ onSwipe });
    return (
      <div data-testid="strip" onPointerDown={onPointerDown}>
        strip
      </div>
    );
  }

  function drag(fromX: number, toX: number): void {
    const el = screen.getByTestId('strip');
    fireEvent.pointerDown(el, { pointerId: 1, clientX: fromX, clientY: 10, pointerType: 'touch' });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: toX, clientY: 12 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: toX, clientY: 12 });
  }

  it('fires onSwipe left/right for horizontal drags', () => {
    const onSwipe = vi.fn();
    render(<SwipeHarness onSwipe={onSwipe} />);
    act(() => drag(100, 20));
    expect(onSwipe).toHaveBeenCalledWith('left', -80);
    act(() => drag(20, 120));
    expect(onSwipe).toHaveBeenCalledWith('right', 100);
  });

  it('ignores vertical drags (scroll lock)', () => {
    const onSwipe = vi.fn();
    render(<SwipeHarness onSwipe={onSwipe} />);
    act(() => drag(100, 105)); // horizontal distance below threshold
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it('ignores mouse pointers', () => {
    const onSwipe = vi.fn();
    render(<SwipeHarness onSwipe={onSwipe} />);
    const el = screen.getByTestId('strip');
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 10, pointerType: 'mouse' });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 10, clientY: 10 });
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

describe('useLongPress', () => {
  beforeEach(() => vi.useFakeTimers());

  function PressHarness({ onLongPress }: { onLongPress: () => void }) {
    const handlers = useLongPress({ onLongPress, delay: 300, vibrateMs: 0 });
    return (
      <button type="button" data-testid="fab" onPointerDown={handlers.onPointerDown} onPointerMove={handlers.onPointerMove} onPointerUp={handlers.onPointerUp}>
        fab
      </button>
    );
  }

  it('fires after the delay when the pointer stays put', () => {
    const onLongPress = vi.fn();
    render(<PressHarness onLongPress={onLongPress} />);
    fireEvent.pointerDown(screen.getByTestId('fab'), { pointerId: 1, clientX: 10, clientY: 10, pointerType: 'touch' });
    act(() => vi.advanceTimersByTime(300));
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it('cancels when the pointer moves beyond the cancel radius', () => {
    const onLongPress = vi.fn();
    render(<PressHarness onLongPress={onLongPress} />);
    fireEvent.pointerDown(screen.getByTestId('fab'), { pointerId: 1, clientX: 10, clientY: 10, pointerType: 'touch' });
    fireEvent.pointerMove(screen.getByTestId('fab'), { pointerId: 1, clientX: 25, clientY: 10, pointerType: 'touch' });
    act(() => vi.advanceTimersByTime(400));
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('cancels on pointer up before the delay', () => {
    const onLongPress = vi.fn();
    render(<PressHarness onLongPress={onLongPress} />);
    fireEvent.pointerDown(screen.getByTestId('fab'), { pointerId: 1, clientX: 10, clientY: 10, pointerType: 'touch' });
    fireEvent.pointerUp(screen.getByTestId('fab'), { pointerId: 1, clientX: 10, clientY: 10, pointerType: 'touch' });
    act(() => vi.advanceTimersByTime(400));
    expect(onLongPress).not.toHaveBeenCalled();
  });
});

describe('BlockSwipe', () => {
  function block() {
    return <BlockSwipe type="task" id="task-1">{<button type="button">Revise thermodynamics</button>}</BlockSwipe>;
  }

  function swipeRight(amount = 90): void {
    const el = screen.getByRole('button', { name: 'Revise thermodynamics' });
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 20, pointerType: 'touch' });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 100 + amount, clientY: 22 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 100 + amount, clientY: 22 });
  }

  function swipeLeft(amount = -90): void {
    const el = screen.getByRole('button', { name: 'Revise thermodynamics' });
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 20, pointerType: 'touch' });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 100 + amount, clientY: 22 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 100 + amount, clientY: 22 });
  }

  it('swipe right past the threshold opens the completion sheet', () => {
    render(block());
    act(() => swipeRight());
    expect(mockedOpenCompletion).toHaveBeenCalledWith('task-1');
  });

  it('swipe left reveals the actions, second swipe skips', () => {
    render(block());
    act(() => swipeLeft());
    expect(mockedOpenSkip).not.toHaveBeenCalled();
    expect(screen.getByLabelText('swipe.skip')).toBeTruthy();
    act(() => swipeLeft());
    expect(mockedOpenSkip).toHaveBeenCalledWith('task-1');
  });

  it('a small movement does nothing', () => {
    render(block());
    act(() => swipeRight(20));
    expect(mockedOpenCompletion).not.toHaveBeenCalled();
  });

  it('events pass through without swipe chrome', () => {
    render(<BlockSwipe type="event" id="evt-1">{<button type="button">Lunch</button>}</BlockSwipe>);
    expect(document.querySelector('.mw-swipe')).toBeNull();
    expect(mockedOpenSuggest).not.toHaveBeenCalled();
  });
});

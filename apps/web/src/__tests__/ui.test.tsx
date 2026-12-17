import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from '../ui/Dialog.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { DurationInput } from '../ui/DurationInput.tsx';
import { DateInput } from '../ui/DateInput.tsx';
import { TimeInput } from '../ui/TimeInput.tsx';
import { ToastHost } from '../ui/Toast.tsx';
import { useToasts } from '../state/toasts.ts';
import '../i18n/index.ts';

afterEach(cleanup);

beforeEach(() => {
  useToasts.setState({ toasts: [] });
});

describe('Dialog', () => {
  it('renders title and closes on Escape', async () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title="Delete recurring task?">
        It deletes the routine.
      </Dialog>,
    );
    expect(screen.getByText('Delete recurring task?')).toBeTruthy();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders nothing when closed', () => {
    render(
      <Dialog open={false} onOpenChange={() => {}} title="T">
        body
      </Dialog>,
    );
    expect(screen.queryByText('T')).toBeNull();
  });
});

describe('Segmented', () => {
  const options = [
    { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
  ];

  it('selects on click', async () => {
    const onChange = vi.fn();
    render(<Segmented value="day" options={options} onChange={onChange} />);
    await userEvent.click(screen.getByText('Week'));
    expect(onChange).toHaveBeenCalledWith('week');
  });

  it('navigates with arrow keys', async () => {
    const onChange = vi.fn();
    render(<Segmented value="day" options={options} onChange={onChange} />);
    const active = screen.getByRole('tab', { selected: true });
    active.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('week');
    await userEvent.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenCalledWith('month');
  });
});

describe('DurationInput', () => {
  it('parses typed duration and commits on blur', async () => {
    const onChange = vi.fn();
    render(<DurationInput value={90} onChange={onChange} />);
    const input = screen.getByRole('textbox');
    await userEvent.clear(input);
    await userEvent.type(input, '45m');
    await userEvent.tab();
    expect(onChange).toHaveBeenCalledWith(45);
  });

  it('shows the formatted value', () => {
    render(<DurationInput value={90} onChange={() => {}} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.value).toBe('1h 30m');
  });
});

describe('Toast', () => {
  it('auto-dismisses each toast after its own duration, independently of other toasts', () => {
    vi.useFakeTimers();
    try {
      const show = useToasts.getState().show;
      const first = show({ variant: 'success', message: 'one', duration: 1000 });
      vi.advanceTimersByTime(500);
      // A toast added mid-flight must not restart the first toast's countdown.
      const second = show({ variant: 'success', message: 'two', duration: 3000 });
      expect(useToasts.getState().toasts.some((t) => t.id === first)).toBe(true);
      expect(useToasts.getState().toasts.some((t) => t.id === second)).toBe(true);

      vi.advanceTimersByTime(501); // first toast's 1000ms elapses
      expect(useToasts.getState().toasts.some((t) => t.id === first)).toBe(false);
      expect(useToasts.getState().toasts.some((t) => t.id === second)).toBe(true);

      vi.advanceTimersByTime(2500); // second toast's 3000ms elapses
      expect(useToasts.getState().toasts.some((t) => t.id === second)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps sticky toasts (duration 0) and falls back to a default duration', () => {
    vi.useFakeTimers();
    try {
      const show = useToasts.getState().show;
      const sticky = show({ variant: 'success', message: 'sticky', duration: 0 });
      vi.advanceTimersByTime(100_000);
      expect(useToasts.getState().toasts.some((t) => t.id === sticky)).toBe(true);

      const plain = show({ variant: 'default', message: 'plain' });
      vi.advanceTimersByTime(4500);
      expect(useToasts.getState().toasts.some((t) => t.id === plain)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('dismisses the toast when its action button is clicked', async () => {
    const onClick = vi.fn();
    const id = useToasts.getState().show({
      variant: 'success',
      message: 'saved',
      duration: 0,
      actions: [{ label: 'Undo', onClick }],
    });
    render(<ToastHost />);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(useToasts.getState().toasts.some((t) => t.id === id)).toBe(false);
  });
});

describe('TimeInput', () => {
  it('commits a typed custom time immediately', async () => {
    const onChange = vi.fn();
    render(<TimeInput value="" onChange={onChange} />);
    await userEvent.type(screen.getByRole('combobox'), '09:07');
    expect(onChange).toHaveBeenCalledWith('09:07');
  });

  it('commits a preset slot picked from the dropdown', () => {
    const onChange = vi.fn();
    render(<TimeInput value="09:00" onChange={onChange} />);
    fireEvent.focus(screen.getByRole('combobox'));
    fireEvent.mouseDown(screen.getByRole('option', { name: '10:00' }));
    expect(onChange).toHaveBeenCalledWith('10:00');
  });
});

describe('DateInput', () => {
  it('renders a bordered .di-trigger button', () => {
    render(<DateInput value={null} onChange={() => {}} />);
    const trigger = screen.getByRole('button');
    expect(trigger.className).toContain('di-trigger');
  });
});
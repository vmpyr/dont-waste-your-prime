import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog } from '../ui/Dialog.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { DurationInput } from '../ui/DurationInput.tsx';

afterEach(cleanup);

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
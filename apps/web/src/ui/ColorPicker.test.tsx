import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ColorPicker } from './ColorPicker.tsx';
import { Dialog } from './Dialog.tsx';
import '../i18n/index.ts';

afterEach(cleanup);

describe('ColorPicker (swatches)', () => {
  it('selects a preset swatch and calls onChange', async () => {
    const onChange = vi.fn();
    render(<ColorPicker value="indigo" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'teal' }));
    expect(onChange).toHaveBeenCalledWith('teal');
  });

  it('opens the custom picker popover with SV area, hue slider and hex input', async () => {
    render(<ColorPicker value="indigo" onChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Custom color' }));
    expect(screen.getByLabelText('Saturation and brightness')).toBeTruthy();
    expect(screen.getByLabelText('Hue')).toBeTruthy();
    expect(screen.getByLabelText('Hex color')).toBeTruthy();
  });

  it('commits a valid typed hex code and calls onChange', async () => {
    const onChange = vi.fn();
    render(<ColorPicker value="indigo" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Custom color' }));
    const input = screen.getByLabelText('Hex color');
    await userEvent.clear(input);
    await userEvent.type(input, '#FF5500');
    expect(onChange).toHaveBeenLastCalledWith('#FF5500');
  });

  it('ignores invalid typed hex codes', async () => {
    const onChange = vi.fn();
    render(<ColorPicker value="indigo" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Custom color' }));
    const input = screen.getByLabelText('Hex color');
    await userEvent.clear(input);
    await userEvent.type(input, '#GGGGGG');
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.clear(input);
    await userEvent.type(input, '#12');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('expands 3-digit shorthand on Enter', async () => {
    const onChange = vi.fn();
    render(<ColorPicker value="indigo" onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: 'Custom color' }));
    const input = screen.getByLabelText('Hex color') as HTMLInputElement;
    await userEvent.clear(input);
    await userEvent.type(input, '#f50');
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('#FF5500');
    expect(input.value).toBe('#FF5500');
  });
});

describe('ColorPicker (compact)', () => {
  it('opens a popover with both presets and the custom picker', async () => {
    const onChange = vi.fn();
    render(<ColorPicker value="teal" onChange={onChange} variant="compact" />);
    await userEvent.click(screen.getByRole('button', { name: 'Choose color' }));
    expect(screen.getByRole('button', { name: 'blue' })).toBeTruthy();
    expect(screen.getByLabelText('Saturation and brightness')).toBeTruthy();
    expect(screen.getByLabelText('Hue')).toBeTruthy();
    expect(screen.getByLabelText('Hex color')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'blue' }));
    expect(onChange).toHaveBeenCalledWith('blue');
  });
});

describe('ColorPicker inside Dialog', () => {
  it('stays open while picking a hex color and closes only the popover on Escape', async () => {
    const onColorChange = vi.fn();
    const onDialogChange = vi.fn();
    render(
      <Dialog open onOpenChange={onDialogChange} title="Space">
        <ColorPicker value="indigo" onChange={onColorChange} />
      </Dialog>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Custom color' }));
    expect(screen.getByLabelText('Saturation and brightness')).toBeTruthy();
    expect(onDialogChange).not.toHaveBeenCalled();

    const input = screen.getByLabelText('Hex color');
    await userEvent.clear(input);
    await userEvent.type(input, '#E91E63');
    expect(onColorChange).toHaveBeenLastCalledWith('#E91E63');
    expect(onDialogChange).not.toHaveBeenCalled();
    expect(screen.getByText('Space')).toBeTruthy();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByLabelText('Hex color')).toBeNull();
    expect(onDialogChange).not.toHaveBeenCalled();
    expect(screen.getByText('Space')).toBeTruthy();
  });
});

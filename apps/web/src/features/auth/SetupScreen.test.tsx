import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../i18n/index.ts';
import { SetupForm } from './SetupScreen.tsx';

const apiMock = vi.fn();

vi.mock('../../api/client.ts', () => ({ api: (...args: unknown[]) => apiMock(...args) }));

afterEach(() => {
  cleanup();
  apiMock.mockReset();
});

describe('SetupForm validation', () => {
  it('shows per-field errors on empty submit and does not call the api', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(<SetupForm onDone={onDone} />);
    await user.click(screen.getByRole('button', { name: 'Create instance' }));
    expect(await screen.findByText('Enter your name.')).toBeTruthy();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(screen.getByText('Password needs at least 10 characters.')).toBeTruthy();
    expect(apiMock).not.toHaveBeenCalled();
  });

  it('validates email format and password mismatch', async () => {
    const user = userEvent.setup();
    render(<SetupForm onDone={() => {}} />);
    await user.type(screen.getByLabelText('Full name'), 'Sam Ortiz');
    await user.type(screen.getByLabelText('Email'), 'sam@example');
    await user.type(screen.getByLabelText('Password'), 'sunflower-2026');
    await user.type(screen.getByLabelText('Confirm password'), 'different-pass');
    await user.click(screen.getByRole('button', { name: 'Create instance' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
    expect(screen.getByText("Passwords don't match.")).toBeTruthy();
    expect(apiMock).not.toHaveBeenCalled();
  });
});

describe('SetupForm strength meter', () => {
  it('labels a weak password Weak and a strong one Strong', async () => {
    const user = userEvent.setup();
    render(<SetupForm onDone={() => {}} />);
    const password = screen.getByLabelText('Password');
    await user.type(password, 'abc');
    expect(await screen.findByText('Weak')).toBeTruthy();
    await user.clear(password);
    await user.type(password, 'sunflower-2026');
    await waitFor(() => expect(screen.queryByText('Weak')).toBeNull());
    await waitFor(() => expect(screen.queryByText('Strong')).toBeTruthy());
  });
});

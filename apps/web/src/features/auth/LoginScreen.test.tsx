import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@prime/contracts';
import '../../i18n/index.ts';
import { LoginForm } from './LoginScreen.tsx';

const apiMock = vi.fn();

vi.mock('../../api/client.ts', () => ({ api: (...args: unknown[]) => apiMock(...args) }));

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ to, children }: { to: string; children: React.ReactNode }) => <a href={to}>{children}</a>,
  };
});

afterEach(() => {
  cleanup();
  apiMock.mockReset();
  vi.useRealTimers();
});

describe('LoginForm', () => {
  it('shows the generic error banner on wrong credentials', async () => {
    apiMock.mockRejectedValue(new ApiError('unauthenticated', 'bad credentials'));
    const user = userEvent.setup();
    render(<LoginForm onDone={() => {}} openRegistration={false} />);
    await user.type(screen.getByLabelText('Email'), 'maya@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Email or password is incorrect')).toBeTruthy();
  });

  it('shows a Retry-After countdown on 429 and disables submit until it elapses', async () => {
    vi.useFakeTimers();
    apiMock.mockRejectedValue(new ApiError('rate_limited', 'Too many attempts', { retryAfter: 5 }));
    render(<LoginForm onDone={() => {}} openRegistration={false} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'maya@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('Too many attempts — try again in 5s')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByText('Too many attempts — try again in 3s')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.queryByText(/Too many attempts/)).toBeNull();
    expect((screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('renders the create-account link only when registration is open', () => {
    render(<LoginForm onDone={() => {}} openRegistration />);
    expect(screen.getByText('New here?')).toBeTruthy();
    expect(screen.getByText('Create account')).toBeTruthy();
    cleanup();
    render(<LoginForm onDone={() => {}} openRegistration={false} />);
    expect(screen.queryByText('New here?')).toBeNull();
  });
});

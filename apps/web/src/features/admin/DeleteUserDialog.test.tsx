import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@prime/contracts';
import '../../i18n/index.ts';
import { DeleteUserDialog } from './Users.tsx';

const apiMock = vi.fn();

vi.mock('../../api/client.ts', () => ({ api: (...args: unknown[]) => apiMock(...args) }));

const userRow = {
  id: 'usr-leo',
  email: 'leo@example.com',
  name: 'Leo Brandt',
  role: 'user' as const,
  status: 'disabled' as const,
  avatarColor: 'graphite',
  createdAt: 0,
  lastActiveAt: null,
  deletionRequestedAt: null,
};

afterEach(() => {
  cleanup();
  apiMock.mockReset();
});

describe('DeleteUserDialog', () => {
  it('keeps the delete button disabled until the email matches', async () => {
    const user = userEvent.setup();
    render(<DeleteUserDialog user={userRow} instanceName="Prime @ home" onClose={() => {}} onDeleted={() => {}} />);
    const button = screen.getByRole('button', { name: 'Delete user' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByRole('textbox'), 'someone-else@example.com');
    expect((screen.getByRole('button', { name: 'Delete user' }) as HTMLButtonElement).disabled).toBe(true);
    await user.clear(screen.getByRole('textbox'));
    await user.type(screen.getByRole('textbox'), 'leo@example.com');
    expect((screen.getByRole('button', { name: 'Delete user' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the last-admin error when the api rejects with a conflict', async () => {
    const user = userEvent.setup();
    apiMock.mockRejectedValue(new ApiError('conflict', 'last admin', undefined));
    render(<DeleteUserDialog user={userRow} instanceName="Prime @ home" onClose={() => {}} onDeleted={() => {}} />);
    await user.type(screen.getByRole('textbox'), 'leo@example.com');
    await user.click(screen.getByRole('button', { name: 'Delete user' }));
    expect(await screen.findByText("You can't delete the last active admin.")).toBeTruthy();
    expect(apiMock).toHaveBeenCalledTimes(1);
  });
});

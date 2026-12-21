import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type UserSettings } from '@prime/contracts';
import { useSettingsPatch } from './useSettingsPatch.ts';
import { useUi } from '../../state/ui.ts';

const apiMock = vi.fn();

vi.mock('../../api/client.ts', () => ({ api: (...args: unknown[]) => apiMock(...args) }));

function wrapper(client: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  apiMock.mockReset();
  vi.useRealTimers();
});

describe('useSettingsPatch', () => {
  it('applies an optimistic patch to the cached settings immediately', () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    client.setQueryData(['settings'], DEFAULT_SETTINGS);
    apiMock.mockResolvedValue({ data: { ...DEFAULT_SETTINGS, theme: 'dark' }, conflict: false, headers: new Headers() });

    const { result } = renderHook(() => useSettingsPatch(), { wrapper: wrapper(client) });
    act(() => result.current.patch({ theme: 'dark' }));

    // Optimistic: the cache already reflects the change before the flush.
    expect(client.getQueryData<UserSettings>(['settings'])?.theme).toBe('dark');

    act(() => vi.advanceTimersByTime(700));
    expect(apiMock).toHaveBeenCalledTimes(1);
    const [endpoint, input] = apiMock.mock.calls[0] as unknown[];
    expect(endpoint).toMatchObject({ path: '/settings', method: 'PATCH' });
    expect((input as { body: unknown }).body).toMatchObject({ theme: 'dark' });
  });

  it('coalesces bursts of patches into one request', () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    client.setQueryData(['settings'], DEFAULT_SETTINGS);
    apiMock.mockResolvedValue({ data: DEFAULT_SETTINGS, conflict: false, headers: new Headers() });

    const { result } = renderHook(() => useSettingsPatch(), { wrapper: wrapper(client) });
    act(() => {
      result.current.patch({ theme: 'dark' });
      result.current.patch({ weekStart: 7 });
    });
    act(() => vi.advanceTimersByTime(700));
    expect(apiMock).toHaveBeenCalledTimes(1);
    expect((apiMock.mock.calls[0]?.[1] as { body: { theme?: string; weekStart?: number } }).body).toMatchObject({
      theme: 'dark',
      weekStart: 7,
    });
  });

  it('flushes pending edits on unmount instead of dropping them', () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    client.setQueryData(['settings'], DEFAULT_SETTINGS);
    apiMock.mockResolvedValue({
      data: { ...DEFAULT_SETTINGS, theme: 'dark' },
      conflict: false,
      headers: new Headers(),
    });

    const { result, unmount } = renderHook(() => useSettingsPatch(), { wrapper: wrapper(client) });
    act(() => result.current.patch({ theme: 'dark' }));
    act(() => unmount());
    expect(apiMock).toHaveBeenCalledTimes(1);
    expect((apiMock.mock.calls[0]?.[1] as { body: { theme?: string } }).body).toMatchObject({
      theme: 'dark',
    });
  });

  it('clears the local night override when nightRender is patched', () => {
    vi.useFakeTimers();
    const client = new QueryClient();
    client.setQueryData(['settings'], DEFAULT_SETTINGS);
    apiMock.mockResolvedValue({ data: DEFAULT_SETTINGS, conflict: false, headers: new Headers() });
    useUi.setState({ nightExpandedOverride: true });

    const { result } = renderHook(() => useSettingsPatch(), { wrapper: wrapper(client) });
    act(() => result.current.patch({ nightRender: 'collapsed' }));
    expect(useUi.getState().nightExpandedOverride).toBeNull();
  });
});

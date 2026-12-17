// Regression: a query wiped from under a mounted component's observer
// never notifies it again — the observer only re-attaches when its host
// re-renders. This is the mechanism the Providers auth-resync leverages after
// a logout/user-switch wipe, and the reason authSync spares the in-memory
// cache on a first load with a dead session.
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';

interface Me {
  user: { id: string };
}

function makeClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
}

describe('query observers across cache wipes', () => {
  it('a wiped query leaves the observer frozen until its host re-renders', async () => {
    const client = makeClient();
    client.setQueryData(['me'], null);

    const hook = renderHook(() => useQuery<Me | null>({ queryKey: ['me'], queryFn: () => null }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    expect(hook.result.current.data).toBeNull();

    // Simulated logout wipe: clear() destroys the query under the observer.
    act(() => client.clear());
    act(() => client.setQueryData(['me'], { user: { id: 'u-1' } }));
    // The frozen observer still reports the pre-wipe snapshot.
    expect(hook.result.current.data).toBeNull();

    // Providers re-renders after every auth transition; the re-render's
    // setOptions re-attaches the observer to the current cache and picks up
    // the freshly written data.
    act(() => hook.rerender());
    await waitFor(() => expect(hook.result.current.data).toEqual({ user: { id: 'u-1' } }));
  });

  it('an untouched query keeps notifying its observer after data updates', async () => {
    const client = makeClient();
    client.setQueryData(['me'], null);

    const hook = renderHook(() => useQuery<Me | null>({ queryKey: ['me'], queryFn: () => null }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    act(() => client.setQueryData(['me'], { user: { id: 'u-1' } }));
    await waitFor(() => expect(hook.result.current.data).toEqual({ user: { id: 'u-1' } }));
  });
});
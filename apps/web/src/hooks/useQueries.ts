// Query hooks for shared server data (hooks/use*).
import { useQuery } from '@tanstack/react-query';
import { ApiError, getInstance, getSettings, listSpaces, me, type MeResponse } from '@prime/contracts';
import { api } from '../api/client.ts';
import { queryKeys } from '../api/queryKeys.ts';

/** Public instance; always fetched (drives setup/auth guards). */
export async function fetchInstance() {
  return (await api(getInstance, {})).data;
}

/** Current session (user + settings), or null when unauthenticated. */
export async function fetchMe(): Promise<MeResponse | null> {
  try {
    return (await api(me, {})).data;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'unauthenticated') return null;
    throw err;
  }
}

export function useInstance() {
  return useQuery({
    queryKey: ['instance'],
    queryFn: fetchInstance,
    staleTime: 5 * 60_000,
  });
}

export function useMe() {
  return useQuery<MeResponse | null>({
    queryKey: ['me'],
    queryFn: fetchMe,
    staleTime: 30_000,
  });
}

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings(),
    queryFn: () => api(getSettings, {}).then((r) => r.data),
    enabled: true,
  });
}

export function useSpaces() {
  return useQuery({
    queryKey: queryKeys.spaces(),
    queryFn: () => api(listSpaces, { query: {} }).then((r) => r.data),
  });
}
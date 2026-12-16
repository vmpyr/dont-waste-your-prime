// `GET /timer` query (single running timer per user, ).
import { useQuery } from '@tanstack/react-query';
import { getTimer } from '@prime/contracts';
import { api } from '../../api/client.ts';
import { queryKeys } from '../../api/queryKeys.ts';

export function useTimerState() {
  return useQuery({
    queryKey: queryKeys.timer(),
    queryFn: () => api(getTimer, {}).then((r) => r.data),
    staleTime: 10_000,
  });
}

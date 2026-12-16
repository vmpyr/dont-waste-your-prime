// Post-auth cache seeding: store the session into the query cache so the
// router guards see the user immediately on the next navigation.
import type { MeResponse } from '@prime/contracts';
import { queryClient } from '../../app/queryClient.ts';
import { queryKeys } from '../../api/queryKeys.ts';

export function storeSession(data: MeResponse): void {
  queryClient.setQueryData(['me'], data);
  queryClient.setQueryData(queryKeys.settings(), data.settings);
  void queryClient.invalidateQueries({ queryKey: ['instance'] });
}

export function clearSession(): void {
  queryClient.setQueryData(['me'], null);
  queryClient.removeQueries({ queryKey: ['settings'] });
  void queryClient.invalidateQueries({ queryKey: ['instance'] });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

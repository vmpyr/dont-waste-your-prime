import { useEffect, useRef, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { MeResponse } from '@prime/contracts';
import { IconSprite } from '../icons/sprite.tsx';
import { queryClient } from './queryClient.ts';
import { removePersistedCache, setupPersistence } from '../api/persist.ts';
import { startOutbox } from '../api/outbox.ts';
import { startSse } from '../api/sse.ts';
// Registers the shared task mutation actions (optimistic patches) at boot.
import '../api/optimistic/tasks.ts';
import { ToastHost } from '../ui/index.ts';
import { useKeymap } from '../hooks/useKeymap.ts';
import { useToasts } from '../state/toasts.ts';
import { useTimer } from '../state/timer.ts';

/**
 * App providers: persisted QueryClient, SSE, outbox runner, keymap, toasts, icons.
 * Persistence is keyed by user id once `/auth/me` resolves, and cleared on logout.
 */
export function Providers({ children }: { children: ReactNode }) {
  const lastUserId = useRef<string | undefined>(undefined);

  // Key/cache persistence to the signed-in user; clear on logout or user change.
  useEffect(() => {
    const resync = (me: MeResponse | null | undefined) => {
      const uid = me?.user.id;
      if (uid === lastUserId.current) return;
      lastUserId.current = uid;
      if (uid) {
        setupPersistence(queryClient, uid);
      } else {
        queryClient.clear();
        void removePersistedCache();
      }
    };

    resync(queryClient.getQueryData<MeResponse | null>(['me']));

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.query.queryKey[0] === 'me') {
        resync(event.query.state.data as MeResponse | null | undefined);
      }
    });
    return unsubscribe;
  }, []);

  // Live sync via SSE.
  useEffect(() => {
    const stop = startSse(queryClient, {
      onTimer: (taskId, startAt) => useTimer.getState().setTimer(startAt, taskId),
      onNotification: (notification) => {
        const n = notification as { title?: string };
        useToasts.getState().show({ variant: 'default', message: n.title ?? '', duration: 6000 });
      },
    });
    return stop;
  }, []);

  // Outbox FIFO sender.
  useEffect(() => {
    startOutbox(() => navigator.onLine);
  }, []);

  // Global keyboard map.
  useKeymap(['global']);

  return (
    <QueryClientProvider client={queryClient}>
      <IconSprite />
      <ToastHost />
      {children}
    </QueryClientProvider>
  );
}
import { useEffect, useReducer, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { MeResponse } from '@prime/contracts';
import { IconSprite } from '../icons/sprite.tsx';
import { queryClient } from './queryClient.ts';
import { createAuthSync } from './authSync.ts';
import { removePersistedCache, setupPersistence } from '../api/persist.ts';
import { dropOutbox, setOutboxUser, startOutbox } from '../api/outbox.ts';
import { startSse } from '../api/sse.ts';
// Registers the shared task mutation actions (optimistic patches) at boot.
import '../api/optimistic/tasks.ts';
// Registers the drawer feature's slot + actions at boot.
import '../features/drawer/register.tsx';
// Registers the sidebar feature's slot + actions + commands at boot.
import '../features/sidebar/register.tsx';
// Registers the scheduling feature (suggest/plan/drag hints) at boot.
import '../features/suggest/register.ts';
import { SuggestHost, PlanReviewHost } from '../features/suggest/index.ts';
// Feature boot registers: commands, slots and create actions.
import { register as registerCompletion } from '../features/completion/register.ts';
import { register as registerQuickAdd } from '../features/quickadd/register.ts';
import { register as registerPalette } from '../features/palette/register.ts';
import { register as registerTimer } from '../features/timer/register.tsx';
import { register as registerNotifications } from '../features/notifications/register.tsx';
import { CompletionHost } from '../features/completion/CompletionHost.tsx';
import { CompletionDeepLinkWatcher } from '../features/completion/CompletionDeepLinkWatcher.tsx';
import { QuickAddModal } from '../features/quickadd/QuickAddModal.tsx';
import { CommandPalette } from '../features/palette/CommandPalette.tsx';
import { ShortcutsSheet } from '../features/settings/ShortcutsSheet.tsx';
import { ToastHost } from '../ui/index.ts';
import { useKeymap } from '../hooks/useKeymap.ts';
import { useBreakpoint } from '../hooks/useBreakpoint.ts';
import { useMe } from '../hooks/useQueries.ts';
import { useToasts } from '../state/toasts.ts';
import { useTimer } from '../state/timer.ts';
import i18n from '../i18n/index.ts';

// Register feature commands/slots once at module scope (idempotent by id).
registerCompletion();
registerQuickAdd();
registerPalette();
registerTimer();
registerNotifications();

/**
 * App providers: persisted QueryClient, SSE, outbox runner, keymap, toasts, icons.
 * Persistence is keyed by user id once `/auth/me` resolves, and cleared on logout.
 */
export function Providers({ children }: { children: ReactNode }) {
  const breakpoint = useBreakpoint();
  // Re-render lever for the authSync effect: auth transitions (logout, session
  // expiry, user switch) can wipe the query cache, and surviving observers need
  // a re-render to re-attach (see the effect below).
  const [, bump] = useReducer((x: number) => x + 1, 0);

  // SW update notification: the service worker posts `PRIME_UPDATE` when a
  // new version is ready; offer a reload instead of silently swapping.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    // The first install also activates a worker; only a page that was already
    // controlled is running an older version.
    const hadController = navigator.serviceWorker.controller != null;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string } | null;
      if (data?.type !== 'PRIME_UPDATE' || !hadController) return;
      useToasts.getState().show({
        variant: 'default',
        message: i18n.t('sw.updateReady', { ns: 'mobile' }),
        duration: 0,
        actions: [{ label: i18n.t('sw.reload', { ns: 'mobile' }), onClick: () => window.location.reload() }],
      });
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  // Key/cache persistence to the signed-in user; clear on logout or user change.
  useEffect(() => {
    const sync = createAuthSync(
      {
        setupPersistence: (client, uid) => setupPersistence(client, uid),
        removePersistedCache,
        dropOutbox,
        setOutboxUser,
        clearQueries: () => queryClient.clear(),
        notifyLost: (count) =>
          useToasts.getState().show({
            variant: 'warning',
            message: i18n.t('outbox.lostChanges', { count }),
            duration: 8000,
          }),
      },
      queryClient,
    );

    // Auth transitions can wipe the query cache (logout, user switch). Queries
    // destroyed under a mounted component's observer never notify it again, so
    // a single re-render after a real transition lets the observers re-attach
    // to the current cache. The re-render must not be repeated for no-op
    // events (handle() only resolves true on actual transitions), otherwise
    // observer option updates would feed an endless render loop.
    const resync = (uid: string | undefined) => {
      void sync.handle(uid).then((changed) => {
        if (changed) bump();
      });
    };

    // Only signal once `/auth/me` has resolved — a pre-resolution `undefined`
    // would be read as "session lost" and wipe the cache mid-boot.
    const meData = queryClient.getQueryData<MeResponse | null>(['me']);
    // Only a `success` state is authoritative: an `error` (e.g. transient
    // offline network failure) must never be treated as "session lost".
    const meStatus = queryClient.getQueryState(['me'])?.status;
    if (meData !== undefined && meStatus === 'success') resync(meData?.user.id);

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.query.queryKey[0] === 'me' && event.query.state.status === 'success') {
        resync((event.query.state.data as MeResponse | null | undefined)?.user.id);
      }
    });
    // Catch a resolution that landed between the snapshot and the subscription.
    const resolved = queryClient.getQueryData<MeResponse | null>(['me']);
    if (resolved !== undefined && resolved !== meData) resync(resolved?.user.id);
    return () => {
      unsubscribe();
      sync.dispose();
    };
  }, []);

  // Live sync via SSE — only while a session exists (unauthenticated streams 401).
  useEffect(() => {
    let stop: (() => void) | null = null;
    const sync = () => {
      const hasSession = queryClient.getQueryData<MeResponse | null>(['me']) != null;
      if (hasSession && !stop) {
        stop = startSse(queryClient, {
          onTimer: (taskId, startAt) => useTimer.getState().setTimer(startAt, taskId),
          onNotification: (notification) => {
            const n = notification as { title?: string };
            useToasts.getState().show({ variant: 'default', message: n.title ?? '', duration: 6000 });
          },
        });
      } else if (!hasSession && stop) {
        stop();
        stop = null;
      }
    };
    sync();
    const unsubscribe = queryClient.getQueryCache().subscribe(sync);
    return () => {
      unsubscribe();
      stop?.();
    };
  }, []);

  // Outbox FIFO sender (reconnect listeners are cleaned up on unmount).
  useEffect(
    () =>
      startOutbox(() => navigator.onLine, {
        onOrphanSettled: () => {
          // After a page reload, per-mutation callbacks are gone and SSE ignores
          // own-origin events — invalidate persisted data roots so UI reconciles.
          for (const root of [
            'calendar',
            'tasks',
            'upcoming',
            'task',
            'event',
            'routines',
            'routine',
            'spaces',
            'settings',
            'timer',
            'targets',
            'reports',
          ]) {
            void queryClient.invalidateQueries({ queryKey: [root] });
          }
        },
        onUnauthorized: () => {
          // Re-verify session so authSync cleanly clears session + redirects on 401.
          void queryClient.invalidateQueries({ queryKey: ['me'] });
        },
      }),
    [],
  );

  // Global keyboard map.
  useKeymap(['global']);

  return (
    <QueryClientProvider client={queryClient}>
      <IconSprite />
      <ToastHost />
      <SessionScoped breakpoint={breakpoint} />
      {children}
    </QueryClientProvider>
  );
}

/** Session-scoped hosts: user-data-fetching surfaces only mount when signed in
 *  (their queries would 401 on public pages). */
function SessionScoped({ breakpoint }: { breakpoint: ReturnType<typeof useBreakpoint> }) {
  const { data: me } = useMe();
  if (me == null) return null;
  return (
    <>
      <CompletionHost />
      <CompletionDeepLinkWatcher />
      {/* MobileShell renders its own quick-add sheet — the desktop modal's
          scrim would intercept touches on the mobile shell. */}
      {breakpoint !== 'mobile' && <QuickAddModal />}
      <CommandPalette />
      <ShortcutsSheet />
      <SuggestHost />
      <PlanReviewHost />
    </>
  );
}

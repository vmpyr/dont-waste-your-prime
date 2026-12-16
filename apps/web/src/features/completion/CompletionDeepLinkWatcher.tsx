// Handles `?complete=1&item=task:<id>` deep links (notification links): opens the
// completion for the item, then drops the `complete` flag keeping `item`.
// Uses the router singleton so it can be mounted outside the RouterProvider.
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { router } from '../../app/router.tsx';
import { openCompletion } from './store.ts';

function subscribe(callback: () => void): () => void {
  return router.subscribe('onResolved', callback);
}

export function CompletionDeepLinkWatcher() {
  const location = useSyncExternalStore(subscribe, () => router.state.location);
  const handled = useRef<string | null>(null);

  const search = useMemo(() => (location.search ?? {}) as Record<string, unknown>, [location.search]);
  const item = typeof search.item === 'string' ? search.item: '';
  const complete = search.complete;

  const taskId = complete === '1' ? (/^task:([0-9a-fA-F-]{36})$/.exec(item)?.[1] ?? null): null;
  const key = taskId ? `task:${taskId}`: item;

  useEffect(() => {
    if (!taskId) return;
    if (handled.current === key) return;
    handled.current = key;
    router.navigate({ to: location.pathname, search: { ...search, complete: undefined } });
    openCompletion(taskId);
  }, [key, taskId, location.pathname, search]);

  return null;
}

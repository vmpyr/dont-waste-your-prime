// App service worker (workbox injectManifest): precache the app shell, SPA
// navigation fallback to index.html, /api/* and /ics/* network-only, push →
// showNotification and notificationclick per spec, plus skipWaiting /
// clientsClaim with an update message to clients. `self` is typed
// structurally so the worker compiles without pulling lib.webworker in.
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkOnly } from 'workbox-strategies';
import { clientsClaim, skipWaiting } from 'workbox-core';
import {
  handleNotificationClickEvent,
  handlePushEvent,
  type ClientsLike,
  type NotificationClickLike,
  type PushEventLike,
} from './sw/handlers.ts';

interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

interface ServiceWorkerSelf {
  __WB_MANIFEST: Array<{ url: string; revision: string | null } | string>;
  registration: {
    showNotification(title: string, options: NotificationOptions): Promise<void>;
  };
  clients: ClientsLike;
  skipWaiting(): void;
  addEventListener(type: string, listener: (event: never) => void): void;
}

declare const self: ServiceWorkerSelf;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Data endpoints never hit the cache — the app persists in IndexedDB itself.
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/') || url.pathname.startsWith('/ics/'),
  new NetworkOnly(),
);

// SPA navigation: network first, precached index.html when offline.
registerRoute(
  new NavigationRoute(async ({ request }) => {
    try {
      return await fetch(request);
    } catch {
      const cached =
        (await matchPrecache('/index.html')) ??
        (await caches.match('/index.html', { ignoreSearch: true }));
      return cached ?? new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  }, {
    denylist: [/^\/api(?:\/|$)/, /^\/ics(?:\/|$)/, /^\/healthz(?:\/|$)/],
  }),
);

self.addEventListener('push', (event: PushEventLike & ExtendableEventLike) => {
  event.waitUntil(handlePushEvent(event, self.registration));
});

self.addEventListener('notificationclick', (event: NotificationClickLike & ExtendableEventLike) => {
  event.waitUntil(
    handleNotificationClickEvent(event, {
      clients: self.clients,
      postNotifyAction: (token) =>
        fetch(`/api/v1/notify/action?t=${encodeURIComponent(token)}`, { method: 'POST' }),
    }),
  );
});

// Update flow: take over immediately and tell clients a new version is live
// (the app shows an update toast on `PRIME_UPDATE`).
skipWaiting();
clientsClaim();

self.addEventListener('activate', (event: ExtendableEventLike) => {
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        clients.forEach((client) => client.postMessage?.({ type: 'PRIME_UPDATE' }));
      }),
  );
});

// Fallback for pages that gate activation (register with updateViaCache).
self.addEventListener('message', (event: { data?: unknown }) => {
  if (event.data === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

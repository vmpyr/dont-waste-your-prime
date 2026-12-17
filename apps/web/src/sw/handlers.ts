// Pure service-worker handlers for push + notificationclick, factored out of
// sw.ts so they can be unit-tested with fakes for clients/registration.
// Types are structural (no lib.webworker dependency) so the code compiles
// whether or not the worker lib ends up in the program.

export interface PushPayload {
  nid: string;
  title: string;
  body?: string;
  url: string;
  actions?: Array<{ action: string; title: string }>;
  tokens?: Record<string, string>;
}

export function parsePushPayload(data: unknown): PushPayload | null {
  if (typeof data !== 'object' || data == null) return null;
  const p = data as Record<string, unknown>;
  if (typeof p.title !== 'string' || typeof p.nid !== 'string') return null;
  const actions = Array.isArray(p.actions)
    ? (p.actions as Array<Record<string, unknown>>)
        .filter((a) => typeof a.action === 'string' && typeof a.title === 'string')
        .map((a) => ({ action: a.action as string, title: a.title as string }))
    : undefined;
  return {
    nid: p.nid,
    title: p.title,
    body: typeof p.body === 'string' ? p.body : undefined,
    url: typeof p.url === 'string' && p.url !== '' ? p.url : '/',
    actions,
    tokens: (p.tokens ?? {}) as Record<string, string>,
  };
}

const DEFAULT_ACTIONS = [
  { action: 'done', title: 'Mark done' },
  { action: 'snooze', title: 'Snooze 10m' },
];

/** Notification options with the Web Notifications `actions` field. */
export interface PushNotificationOptions extends NotificationOptions {
  actions?: Array<{ action: string; title: string }>;
}

/** Notification options for a push payload: tag = nid, data = payload, 2 actions. */
export function pushNotificationOptions(payload: PushPayload): {
  title: string;
  options: PushNotificationOptions;
} {
  return {
    title: payload.title,
    options: {
      body: payload.body,
      tag: payload.nid,
      data: payload,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      actions: (payload.actions ?? DEFAULT_ACTIONS).slice(0, 2).map((a) => ({ action: a.action, title: a.title })),
    },
  };
}

export interface PushEventLike {
  data: { json(): unknown } | null;
}

export interface RegistrationLike {
  showNotification(title: string, options: NotificationOptions): Promise<void>;
}

/** `push` → showNotification(title, {body, tag: nid, data, actions}). */
export async function handlePushEvent(event: PushEventLike, registration: RegistrationLike): Promise<void> {
  const payload = payloadFromEventData(event.data);
  if (!payload) return;
  const { title, options } = pushNotificationOptions(payload);
  await registration.showNotification(title, options);
}

/** Append `complete=1` to the URL's query (keeps existing params). */
export function urlWithComplete(url: string): string {
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}complete=1`;
}

/** A push payload inside either a PushEvent or a NotificationEvent.data. */
export function payloadFromEventData(data: unknown): PushPayload | null {
  const json = (data as { json?: unknown } | null)?.json;
  const raw = typeof json === 'function' ? (json as () => unknown)() : data;
  return parsePushPayload(raw);
}

export interface WindowClientLike {
  url: string;
  navigate?(url: string): Promise<unknown>;
  focus(): Promise<unknown>;
  postMessage?(message: unknown): void;
}

export interface ClientsLike {
  matchAll(options: unknown): Promise<WindowClientLike[]>;
  openWindow(url: string): Promise<WindowClientLike | null>;
}

/**
 * Only same-origin URLs may be opened from a notification click (payload URLs
 * are server-built but defense in depth): relative paths pass through,
 * absolute http(s) URLs must match the worker origin, anything else falls back
 * to `/` (a misconfigured PRIME_PUBLIC_URL or a compromised sender must never
 * turn a click into an open-redirect/phishing vector).
 */
export function sameOriginUrl(url: string, origin: string): string {
  if (url.startsWith('/')) return url;
  try {
    return new URL(url).origin === origin ? url : '/';
  } catch {
    return '/';
  }
}

/** Open or focus a window for the URL (same-origin windows get focused). */
export async function openOrFocus(url: string, clients: ClientsLike): Promise<void> {
  const all = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const base = typeof location !== 'undefined' ? location.origin : '';
  const origin = new URL(url, base).origin;
  const existing = all.find((client) => {
    try {
      return new URL(client.url).origin === origin;
    } catch {
      return false;
    }
  });
  if (existing) {
    await existing.navigate?.(url);
    await existing.focus();
    return;
  }
  await clients.openWindow(url);
}

export interface NotificationClickLike {
  action?: string | null;
  data: unknown;
  close(): void;
}

export interface ClickDeps {
  clients: ClientsLike;
  postNotifyAction: (token: string) => Promise<unknown>;
}

/**
 * `notificationclick`: `done` → open/focus url&complete=1; `snooze` → POST the
 * signed token; body click (no action) → open/focus url.
 */
export async function handleNotificationClickEvent(event: NotificationClickLike, deps: ClickDeps): Promise<void> {
  event.close();
  const payload = payloadFromEventData(event.data);
  if (!payload) return;

  const origin = typeof location !== 'undefined' ? location.origin : '';
  const url = sameOriginUrl(payload.url, origin);

  if (event.action === 'done') {
    await openOrFocus(urlWithComplete(url), deps.clients);
    return;
  }
  if (event.action === 'snooze') {
    const token = payload.tokens?.snooze_10m;
    if (token) await deps.postNotifyAction(token);
    return;
  }
  await openOrFocus(url, deps.clients);
}

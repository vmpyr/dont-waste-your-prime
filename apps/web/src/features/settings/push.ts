// Web Push subscribe flow: permission → pushManager subscribe with the
// instance VAPID key → register the device channel.
// Shared by onboarding step 4 and Settings → Reminders & channels.
import { createWebPushChannel, type PushSubscription } from '@prime/contracts';
import { api } from '../../api/client.ts';

export type PushState = 'unsupported' | 'default' | 'granted' | 'denied';

/** Client-side heuristic: is this ntfy/gotify URL on a private/LAN network? */
export function looksLikePrivateServer(server: string): boolean {
  try {
    const url = new URL(server);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
    const host = url.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.lan') ||
      host.endsWith('.internal')
    )
      return true;
    const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (a === 10 || a === 127 || a === 0) return true;
      if (a === 192 && b === 168) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
    }
    return false;
  } catch {
    return true; // unparseable server → surface the hint, the test will fail anyway
  }
}

/** Live browser push permission state. */
export function pushPermissionState(): PushState {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return 'unsupported';
  }
  return Notification.permission as PushState;
}

/** Device name from the user agent ("Firefox on Linux"). */
export function deviceNameFromUA(ua: string): string {
  const browser = /(firefox|edg|chrome|safari)/i.exec(ua)?.[1] ?? 'browser';
  const pretty =
    browser.toLowerCase() === 'edg' ? 'Edge' : browser.charAt(0).toUpperCase() + browser.slice(1);
  const os = /\(([^)]+)\)/.exec(ua)?.[1]?.split(';')[0] ?? '';
  return `${pretty} on ${os}`.trim();
}

export interface SubscribeResult {
  ok: boolean;
  /** i18n key (reminders.* namespace) for the failure reason. */
  errorKey?: string;
  channelId?: string;
}

function urlBase64ToUint8Array(base64: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const base64Clean = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64Clean);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return buffer;
}

/**
 * Subscribe this device to Web Push and register it as a channel.
 * Returns `{ok:false, errorKey}` for denied/unsupported/missing VAPID.
 */
export async function subscribePush(opts: {
  vapidPublicKey: string | null;
}): Promise<SubscribeResult> {
  if (pushPermissionState() === 'unsupported') return { ok: false, errorKey: 'unsupported' };
  if (!opts.vapidPublicKey) return { ok: false, errorKey: 'unsupported' };

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') return { ok: false, errorKey: 'denied' };

  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const raw =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(opts.vapidPublicKey),
    }));

  const subscription: PushSubscription = {
    endpoint: raw.endpoint,
    expirationTime: raw.expirationTime,
    keys: raw.toJSON().keys as PushSubscription['keys'],
  };

  const { data } = await api(createWebPushChannel, {
    body: { subscription, deviceName: deviceNameFromUA(navigator.userAgent) },
  });
  return { ok: true, channelId: data.id };
}

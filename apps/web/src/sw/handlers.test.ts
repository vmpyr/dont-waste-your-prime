// Unit tests for the pure push/notificationclick handlers with fake
// registration/clients — no real service worker needed.
import { describe, expect, it, vi } from 'vitest';
import {
  handleNotificationClickEvent,
  handlePushEvent,
  openOrFocus,
  parsePushPayload,
  pushNotificationOptions,
  sameOriginUrl,
  urlWithComplete,
  type ClientsLike,
  type PushPayload,
  type WindowClientLike,
} from './handlers.ts';

const payload = {
  nid: 'nid-1',
  title: 'Math practice starts in 1h',
  body: 'Wed 16:00',
  url: '/calendar?date=2026-12-16',
  actions: [
    { action: 'done', title: 'Mark done' },
    { action: 'snooze', title: 'Snooze 10m' },
  ],
  tokens: { snooze_10m: 'signed-token' },
};

describe('parsePushPayload', () => {
  it('parses a valid payload', () => {
    expect(parsePushPayload(payload)).toEqual(payload);
  });

  it('returns null for garbage', () => {
    expect(parsePushPayload(null)).toBeNull();
    expect(parsePushPayload('x')).toBeNull();
    expect(parsePushPayload({})).toBeNull();
    expect(parsePushPayload({ title: 'x' })).toBeNull();
  });

  it('defaults missing url to /', () => {
    expect(parsePushPayload({ nid: 'n', title: 't' })?.url).toBe('/');
  });
});

describe('pushNotificationOptions', () => {
  it('uses the nid as the tag and stores the payload in data', () => {
    const { title, options } = pushNotificationOptions(parsePushPayload(payload) as PushPayload);
    expect(title).toBe(payload.title);
    expect(options.tag).toBe('nid-1');
    expect(options.data).toEqual(payload);
  });

  it('maps actions to the notification action shape', () => {
    const { options } = pushNotificationOptions(parsePushPayload(payload) as PushPayload);
    expect(options.actions).toEqual([
      { action: 'done', title: 'Mark done' },
      { action: 'snooze', title: 'Snooze 10m' },
    ]);
  });
});

describe('handlePushEvent', () => {
  it('calls showNotification with the payload title + options', async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    await handlePushEvent({ data: { json: () => payload } }, { showNotification });
    expect(showNotification).toHaveBeenCalledTimes(1);
    const [title, options] = showNotification.mock.calls[0] as [string, NotificationOptions];
    expect(title).toBe(payload.title);
    expect(options.tag).toBe('nid-1');
  });

  it('does nothing for an invalid payload', async () => {
    const showNotification = vi.fn();
    await handlePushEvent({ data: { json: () => ({ nope: true }) } }, { showNotification });
    expect(showNotification).not.toHaveBeenCalled();
  });
});

describe('urlWithComplete', () => {
  it('appends complete=1 to a bare url', () => {
    expect(urlWithComplete('/calendar')).toBe('/calendar?complete=1');
  });

  it('appends complete=1 to an existing query', () => {
    expect(urlWithComplete('/calendar?date=2026-12-16')).toBe('/calendar?date=2026-12-16&complete=1');
  });
});

describe('sameOriginUrl', () => {
  it('passes relative paths through unchanged', () => {
    expect(sameOriginUrl('/calendar?item=task:1', 'https://app.example')).toBe('/calendar?item=task:1');
    expect(sameOriginUrl('/', 'https://app.example')).toBe('/');
  });

  it('allows absolute URLs matching the worker origin', () => {
    expect(sameOriginUrl('https://app.example/calendar?item=task:1', 'https://app.example')).toBe(
      'https://app.example/calendar?item=task:1',
    );
  });

  it('falls back to / for cross-origin, javascript: and garbage', () => {
    expect(sameOriginUrl('https://evil.example/phish', 'https://app.example')).toBe('/');
    expect(sameOriginUrl('javascript:alert(1)', 'https://app.example')).toBe('/');
    expect(sameOriginUrl('', 'https://app.example')).toBe('/');
  });
});

describe('openOrFocus', () => {
  function fakeClients(existing: WindowClientLike[]): { clients: ClientsLike; opened: string[] } {
    const opened: string[] = [];
    const clients: ClientsLike = {
      matchAll: async () => existing,
      openWindow: async (url) => {
        opened.push(url);
        return null;
      },
    };
    return { clients, opened };
  }

  function fakeWindow(url: string): WindowClientLike & { navLog: string[]; focusLog: string[] } {
    const navLog: string[] = [];
    const focusLog: string[] = [];
    return {
      url,
      navigate: async (next) => {
        navLog.push(next);
      },
      focus: async () => {
        focusLog.push(url);
      },
      navLog,
      focusLog,
    };
  }

  it('focuses + navigates an existing same-origin window', async () => {
    const win = fakeWindow('https://app.example/calendar');
    const { clients } = fakeClients([win]);
    await openOrFocus('https://app.example/calendar?date=2026-12-16', clients);
    expect(win.navLog).toEqual(['https://app.example/calendar?date=2026-12-16']);
    expect(win.focusLog).toHaveLength(1);
  });

  it('opens a new window when none matches', async () => {
    const { clients, opened } = fakeClients([]);
    await openOrFocus('https://app.example/calendar', clients);
    expect(opened).toEqual(['https://app.example/calendar']);
  });
});

describe('handleNotificationClickEvent', () => {
  function deps() {
    const opened: string[] = [];
    const posted: string[] = [];
    const close = vi.fn();
    const clients: ClientsLike = {
      matchAll: async () => [],
      openWindow: async (url) => {
        opened.push(url);
        return null;
      },
    };
    return {
      close,
      opened,
      posted,
      deps: { clients, postNotifyAction: async (token: string) => void posted.push(token) },
    };
  }

  it('done action opens the url with complete=1', async () => {
    const d = deps();
    await handleNotificationClickEvent({ action: 'done', data: payload, close: d.close }, d.deps);
    expect(d.close).toHaveBeenCalled();
    expect(d.opened).toEqual(['/calendar?date=2026-12-16&complete=1']);
    expect(d.posted).toEqual([]);
  });

  it('snooze action POSTs the signed token and opens nothing', async () => {
    const d = deps();
    await handleNotificationClickEvent({ action: 'snooze', data: payload, close: d.close }, d.deps);
    expect(d.posted).toEqual(['signed-token']);
    expect(d.opened).toEqual([]);
  });

  it('snooze without a token is a no-op', async () => {
    const d = deps();
    await handleNotificationClickEvent(
      { action: 'snooze', data: { ...payload, tokens: {} }, close: d.close },
      d.deps,
    );
    expect(d.posted).toEqual([]);
    expect(d.opened).toEqual([]);
  });

  it('body click (no action) opens the plain url', async () => {
    const d = deps();
    await handleNotificationClickEvent({ action: undefined, data: payload, close: d.close }, d.deps);
    expect(d.opened).toEqual(['/calendar?date=2026-12-16']);
  });

  it('never opens a cross-origin url — falls back to /', async () => {
    const d = deps();
    const evil = { ...payload, url: 'https://evil.example/phish?steal=1' };
    await handleNotificationClickEvent({ action: undefined, data: evil, close: d.close }, d.deps);
    expect(d.opened).toEqual(['/']);
  });

  it('ignores invalid data', async () => {
    const d = deps();
    await handleNotificationClickEvent({ action: 'done', data: { nope: 1 }, close: d.close }, d.deps);
    expect(d.opened).toEqual([]);
    expect(d.posted).toEqual([]);
  });
});

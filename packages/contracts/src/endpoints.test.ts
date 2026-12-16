import { describe, expect, it } from 'vitest';
import { buildPath, PaginationQuery } from './endpoint.ts';
import { allEndpoints } from './endpoints/index.ts';
import { completeTask } from './endpoints/tasks.ts';
import { patchEvent } from './endpoints/events.ts';
import { listNotifications, notifyAction } from './endpoints/notifications.ts';
import { getSchedulingContext } from './endpoints/scheduling.ts';
import { getUpcoming } from './endpoints/calendar.ts';
import { listSpaces } from './endpoints/spaces.ts';

describe('endpoint contracts', () => {
  it('every endpoint has a unique method+path and a response schema', () => {
    const seen = new Set<string>();
    for (const ep of allEndpoints) {
      const key = `${ep.method} ${ep.path}`;
      expect(seen.has(key), `duplicate endpoint ${key}`).toBe(false);
      seen.add(key);
      expect(typeof ep.response.safeParse).toBe('function');
      expect(['public', 'read', 'rw', 'admin']).toContain(ep.scope);
      expect(['cookie', 'any', 'none']).toContain(ep.auth);
    }
    expect(allEndpoints.length).toBeGreaterThan(50);
  });

  it('resolves auth/idempotent defaults', () => {
    expect(completeTask.auth).toBe('any');
    expect(completeTask.idempotent).toBe(true);
    expect(notifyAction.auth).toBe('none');
    expect(notifyAction.idempotent).toBe(false);
  });

  it('buildPath interpolates params', () => {
    expect(buildPath(completeTask, { id: '019373b5-8c46-7000-a000-000000000001' })).toBe(
      '/tasks/019373b5-8c46-7000-a000-000000000001/complete',
    );
    expect(buildPath(patchEvent, { id: '019373b5-8c46-7000-a000-000000000001' })).toBe(
      '/events/019373b5-8c46-7000-a000-000000000001',
    );
  });

  it('buildPath accepts endpoints without params', () => {
    expect(buildPath(notifyAction)).toBe('/notify/action');
  });

  // Query params arrive as strings over the wire — numeric/boolean fields must coerce.
  it('coerces numeric query values from strings', () => {
    expect(listNotifications.query.safeParse({ cursor: 'c1', limit: '50' }).success).toBe(true);
    expect(PaginationQuery.parse({ limit: '25' }).limit).toBe(25);
    expect(PaginationQuery.parse({}).limit).toBe(50);
    expect(PaginationQuery.parse({ limit: '1' }).limit).toBe(1);

    const context = getSchedulingContext.query.safeParse({
      from: '1700000000000',
      to: '1700000009000',
    });
    expect(context.success).toBe(true);
    if (context.success) {
      expect(context.data.from).toBe(1_700_000_000_000);
      expect(context.data.to).toBe(1_700_000_009_000);
    }

    expect(getUpcoming.query.parse({ days: '7' }).days).toBe(7);
    expect(listSpaces.query.parse({ archived: '1' }).archived).toBe(1);
    expect(listSpaces.query.parse({}).archived).toBeUndefined();
  });

  it('rejects invalid numeric query strings', () => {
    expect(getSchedulingContext.query.safeParse({ from: 'abc', to: '1700000000000' }).success).toBe(false);
    expect(getSchedulingContext.query.safeParse({ from: '-5', to: '1700000000000' }).success).toBe(false);
    expect(PaginationQuery.safeParse({ limit: '0' }).success).toBe(false);
    expect(PaginationQuery.safeParse({ limit: '201' }).success).toBe(false);
    expect(PaginationQuery.safeParse({ limit: 'nope' }).success).toBe(false);
  });
});

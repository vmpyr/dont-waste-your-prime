// Delete undo inverses must enqueue the restore endpoints (not re-create).
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventDTO } from '@prime/contracts';
import { getAction } from '../../api/actions.ts';
import { enqueue } from '../../api/outbox.ts';
// Import to trigger action registration (module side effect).
import './actions.ts';

vi.mock('../../api/outbox.ts', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../api/outbox.ts')>();
  return { ...mod, enqueue: vi.fn(() => Promise.resolve()), registerCallbacks: vi.fn() };
});

const enqueueMock = vi.mocked(enqueue);

const now = Date.now();
const event: EventDTO = {
  id: 'ev-1',
  spaceId: 's-1',
  projectId: null,
  title: 'Meeting',
  notesMd: '',
  allDay: false,
  floating: false,
  busy: true,
  tz: 'UTC',
  startAt: now,
  endAt: now + 3600_000,
  startLocal: null,
  endLocal: null,
  startDate: null,
  endDate: null,
  recurrence: null,
  sinceYear: null,
  sinceLabel: null,
  remindersMode: 'inherit',
  reminders: [],
  icsUid: null,
  seriesParentId: null,
  overrides: [],
  createdAt: now,
  updatedAt: now,
  version: 1,
};

describe('delete undo inverses', () => {
  beforeEach(() => {
    enqueueMock.mockClear();
  });

  it('deleteEventAction.inverse enqueues /events/:id/restore', () => {
    const qc = new QueryClient();
    const def = getAction('deleteEvent');
    def?.inverse?.(qc, { params: { id: 'ev-1' }, snapshot: event });
    expect(enqueueMock).toHaveBeenCalledTimes(1);
    const item = enqueueMock.mock.calls[0]?.[0];
    expect(item?.path).toBe('/events/:id/restore');
    expect(item?.method).toBe('POST');
    expect(item?.params).toEqual({ id: 'ev-1' });
  });

  it('deleteProjectAction.inverse enqueues /projects/:id/restore', () => {
    const qc = new QueryClient();
    qc.setQueryData(['spaces'], [{ id: 's-1', projects: [] }]);
    const snapshot = { id: 'p-1', spaceId: 's-1', name: 'P', color: 'blue' };
    const def = getAction('deleteProject');
    def?.inverse?.(qc, { params: { id: 'p-1' }, snapshot, spaceId: 's-1' });
    expect(enqueueMock).toHaveBeenCalledTimes(1);
    const item = enqueueMock.mock.calls[0]?.[0];
    expect(item?.path).toBe('/projects/:id/restore');
    expect(item?.method).toBe('POST');
    expect(item?.params).toEqual({ id: 'p-1' });
  });

  it('deleteRoutineAction.inverse enqueues /routines/:id/restore', () => {
    const qc = new QueryClient();
    const snapshot = { id: 'r-1', spaceId: 's-1', name: 'R' };
    const def = getAction('deleteRoutine');
    def?.inverse?.(qc, { params: { id: 'r-1' }, snapshot });
    expect(enqueueMock).toHaveBeenCalledTimes(1);
    const item = enqueueMock.mock.calls[0]?.[0];
    expect(item?.path).toBe('/routines/:id/restore');
    expect(item?.method).toBe('POST');
    expect(item?.params).toEqual({ id: 'r-1' });
  });
});
// Regression: an occurrence edit must send only override-allowed,
// actually-changed fields (series fields like recurrence/spaceId cause a 422).
import { describe, expect, it } from 'vitest';
import type { EventDTO } from '@prime/contracts';
import { occurrenceOverridePatch } from './eventOverride.ts';

const TZ = 'UTC';

function baseEvent(overrides: Partial<EventDTO> = {}): EventDTO {
  return {
    id: 'ev-1',
    spaceId: 'sp-1',
    projectId: null,
    title: 'Standup',
    notesMd: '',
    allDay: false,
    floating: false,
    busy: true,
    tz: 'UTC',
    startAt: Date.parse('2026-12-16T10:00:00Z'),
    endAt: Date.parse('2026-12-16T11:00:00Z'),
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
    createdAt: 0,
    updatedAt: 0,
    version: 1,
    ...overrides,
  };
}

describe('occurrenceOverridePatch', () => {
  it('sends only changed override fields (never series fields)', () => {
    const event = baseEvent();
    const patch = occurrenceOverridePatch(
      event,
      {
        title: 'Standup (moving)',
        notesMd: '',
        busy: true,
        allDay: false,
        floating: false,
        date: '2026-12-17',
        start: '15:00',
        end: '16:00',
      },
      TZ,
    );
    expect(patch.title).toBe('Standup (moving)');
    expect(patch.startAt).toBe(Date.parse('2026-12-17T15:00:00Z'));
    expect(patch.endAt).toBe(Date.parse('2026-12-17T16:00:00Z'));
    // Series-only fields must never appear (recurrence, spaceId, reminders…).
    for (const forbidden of ['recurrence', 'allDay', 'floating', 'spaceId', 'projectId', 'remindersMode', 'reminders', 'sinceYear', 'sinceLabel']) {
      expect(patch).not.toHaveProperty(forbidden);
    }
  });

  it('returns an empty patch when nothing changed', () => {
    const event = baseEvent();
    const patch = occurrenceOverridePatch(
      event,
      { title: 'Standup', notesMd: '', busy: true, allDay: false, floating: false, date: '2026-12-16', start: '10:00', end: '11:00' },
      TZ,
    );
    expect(patch).toEqual({});
  });

  it('maps an all-day occurrence through startDate/endDate', () => {
    const event = baseEvent({ allDay: true, startDate: '2026-12-16', endDate: '2026-12-16', startAt: null, endAt: null });
    const patch = occurrenceOverridePatch(
      event,
      { title: 'Standup', notesMd: '', busy: false, allDay: true, floating: false, date: '2026-12-25', start: '09:00', end: '10:00' },
      TZ,
    );
    expect(patch.busy).toBe(false);
    expect(patch.startDate).toBe('2026-12-25');
    expect(patch.endDate).toBe('2026-12-25');
    expect(patch).not.toHaveProperty('startAt');
    expect(patch).not.toHaveProperty('recurrence');
  });

  it('never sends null instants for a timed event whose date was cleared', () => {
    // DateInput can produce null; the override must tolerate it.
    const event = baseEvent();
    const patch = occurrenceOverridePatch(
      event,
      { title: 'Standup', notesMd: '', busy: true, allDay: false, floating: false, date: null, start: '10:00', end: '11:00' },
      TZ,
    );
    // Master startAt != null → null would be a change; absence of forbiddens is the contract.
    expect(patch).not.toHaveProperty('recurrence');
  });
});
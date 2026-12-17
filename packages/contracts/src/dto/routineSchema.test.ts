// Routine draft/body schema tests (projectId is nullable on create).
import { describe, expect, it } from 'vitest';
import { createRoutine } from '../endpoints/routines.ts';
import { RoutineDraftSchema } from '../dto/routine.ts';

describe('RoutineDraftSchema projectId', () => {
  it('accepts null (no project picked in the drawer)', () => {
    const draft = {
      spaceId: '2f9d5e51-0000-4000-8000-000000000001',
      title: 'Gym',
      mode: 'fixed',
      projectId: null,
      schedule: [
        {
          effectiveFrom: '2026-12-16',
          mode: 'fixed',
          rule: {
            preset: 'weekly',
            freq: 'weekly',
            interval: 1,
            rows: [{ weekdays: [1, 3], slots: [{ start: '09:00', end: '10:00' }] }],
            startsOn: '2026-12-16',
            ends: { type: 'never' },
            exceptions: [],
          },
        },
      ],
    } as const;
    expect(RoutineDraftSchema.safeParse(draft).success).toBe(true);
  });

  it('createRoutine endpoint body accepts projectId null', () => {
    const body = {
      id: '2f9d5e51-0000-4000-8000-000000000002',
      baseVersion: 0,
      spaceId: '2f9d5e51-0000-4000-8000-000000000001',
      title: 'Gym',
      mode: 'fixed',
      projectId: null,
      schedule: [],
    };
    expect(createRoutine.body?.safeParse(body).success).toBe(true);
  });
});
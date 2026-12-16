// Plan-review store flow: ghosts, selection, rejection ("Not this time"),
// exclusions and reset on endReview — plus the accept placement computation.
import { beforeEach, describe, expect, it } from 'vitest';
import { usePlan } from '../../state/plan.ts';
import { acceptAllPlacements, acceptPlacements, type PlanRow } from './planSession.ts';

const row = (taskId: string, startAt: number, endAt: number): PlanRow => ({
  taskId,
  startAt,
  endAt,
  quality: 'good',
  reasons: [],
  title: taskId,
  color: 'indigo',
  projectColor: null,
  durationMin: 60,
  routine: false,
});

describe('state/plan review flow', () => {
  beforeEach(() => {
    usePlan.getState().endReview();
  });

  it('starts and ends review mode with the scope', () => {
    const st = usePlan.getState();
    st.startReview('week');
    expect(usePlan.getState().reviewMode).toBe(true);
    expect(usePlan.getState().scope).toBe('week');
    usePlan.getState().endReview();
    expect(usePlan.getState().reviewMode).toBe(false);
    expect(usePlan.getState().scope).toBeNull();
  });

  it('tracks ghosts, selection and rejection independently', () => {
    const st = usePlan.getState();
    st.startReview('week');
    st.setGhosts([
      { taskId: 'a', startAt: 1000, endAt: 2000 },
      { taskId: 'b', startAt: 3000, endAt: 4000 },
    ]);
    st.toggleSelected('a');
    st.reject('b');
    const s = usePlan.getState();
    expect(s.ghosts).toHaveLength(2);
    expect(s.selected.has('a')).toBe(true);
    expect(s.rejected.has('b')).toBe(true);
  });

  it('undoes a rejection ("Not this time")', () => {
    const st = usePlan.getState();
    st.startReview('day');
    st.toggleSelected('a');
    st.reject('a');
    st.unReject('a');
    const s = usePlan.getState();
    expect(s.rejected.has('a')).toBe(false);
    expect(s.selected.has('a')).toBe(true);
  });

  it('adds an exclusion and clears everything on endReview', () => {
    const st = usePlan.getState();
    st.startReview('day');
    st.addExclusion('a', 5000, 6000);
    st.reject('b');
    st.toggleSelected('c');
    expect(usePlan.getState().exclusions.a).toEqual([{ from: 5000, to: 6000 }]);
    usePlan.getState().endReview();
    const s = usePlan.getState();
    expect(s.ghosts).toEqual([]);
    expect(s.selected.size).toBe(0);
    expect(s.rejected.size).toBe(0);
    expect(s.exclusions).toEqual({});
  });
});

describe('acceptPlacements', () => {
  it('returns checked, not-rejected rows only', () => {
    const rows = [row('a', 1000, 2000), row('b', 3000, 4000), row('c', 5000, 6000)];
    const selected = new Set(['a', 'c']);
    const rejected = new Set(['c']);
    expect(acceptPlacements(rows, selected, rejected)).toEqual([{ taskId: 'a', startAt: 1000, endAt: 2000 }]);
  });

  it('acceptAll skips rejected rows', () => {
    const rows = [row('a', 1000, 2000), row('b', 3000, 4000)];
    const rejected = new Set(['b']);
    expect(acceptAllPlacements(rows, rejected)).toEqual([{ taskId: 'a', startAt: 1000, endAt: 2000 }]);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { undoLast, useUndo } from './undo.ts';

beforeEach(() => {
  useUndo.getState().clear();
});

describe('undo store', () => {
  it('pushes and pops LIFO', () => {
    const a = { label: 'a', inverse: vi.fn() };
    const b = { label: 'b', inverse: vi.fn() };
    useUndo.getState().push(a);
    useUndo.getState().push(b);
    expect(useUndo.getState().entries).toHaveLength(2);
    expect(useUndo.getState().pop()?.label).toBe('b');
    expect(useUndo.getState().pop()?.label).toBe('a');
  });

  it('caps at 20 entries', () => {
    for (let i = 0; i < 25; i++) useUndo.getState().push({ label: `e${i}`, inverse: () => {} });
    expect(useUndo.getState().entries).toHaveLength(20);
    expect(useUndo.getState().entries[0]?.label).toBe('e5');
  });

  it('undoLast runs the inverse of the last entry', async () => {
    const inverse = vi.fn();
    useUndo.getState().push({ label: 'x', inverse });
    const done = await undoLast();
    expect(done).toBe(true);
    expect(inverse).toHaveBeenCalledTimes(1);
  });

  it('undoLast returns false when empty', async () => {
    expect(await undoLast()).toBe(false);
  });
});
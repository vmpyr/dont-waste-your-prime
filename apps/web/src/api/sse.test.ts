import { describe, expect, it } from 'vitest';
import { newId } from '@prime/contracts';
import { parseSseFrame } from './sse.ts';

// EventSource delivers only the `data:` payload to listeners — build it the
// same way the server's `encodeEvent` serializes the typed event.
function dataLine(data: unknown): string {
  return JSON.stringify(data);
}

describe('parseSseFrame', () => {
  it('accepts invalidate frames carrying the full typed payload', () => {
    const event = parseSseFrame(
      'invalidate',
      dataLine({ type: 'invalidate', keys: ['tasks'], origin: 'c1' }),
    );
    expect(event).toEqual({ type: 'invalidate', keys: ['tasks'], origin: 'c1' });
  });

  it('accepts timer frames for start and stop', () => {
    expect(
      parseSseFrame('timer', dataLine({ type: 'timer', taskId: newId(), startAt: 123 })),
    ).toEqual({
      type: 'timer',
      taskId: expect.any(String),
      startAt: 123,
    });
    expect(
      parseSseFrame('timer', dataLine({ type: 'timer', taskId: null, startAt: null })),
    ).toEqual({
      type: 'timer',
      taskId: null,
      startAt: null,
    });
  });

  it('accepts notification frames and surfaces the notification payload', () => {
    const notification = {
      id: newId(),
      kind: 'reminder',
      title: 'QAN3-sse',
      body: 'Starts in 1m',
      itemKind: 'task',
      itemId: newId(),
      occurrenceKey: null,
      createdAt: 123,
      readAt: null,
    };
    expect(parseSseFrame('notification', dataLine({ type: 'notification', notification }))).toEqual(
      {
        type: 'notification',
        notification,
      },
    );
  });

  it('returns null when the payload type disagrees with the frame hint', () => {
    expect(parseSseFrame('timer', dataLine({ type: 'invalidate', keys: ['tasks'] }))).toBeNull();
  });

  it('returns null for type-less payloads (pre-fix server frames are dropped, not mis-handled)', () => {
    expect(parseSseFrame('invalidate', dataLine({ keys: ['tasks'] }))).toBeNull();
  });

  it('returns null for malformed JSON', () => {
    expect(parseSseFrame('invalidate', 'not-json')).toBeNull();
  });
});

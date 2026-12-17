import { describe, expect, it } from 'vitest';
import { SseEventSchema, newId, type SseEvent } from '@prime/contracts';
import { encodeEvent, encodeHeartbeat } from './sse.ts';

/** Pull the `data:` line out of one frame and JSON-parse it. */
function parseFrame(frame: string): unknown {
  const line = frame
    .split('\n')
    .find((l) => l.startsWith('data: '))
    ?.slice('data: '.length);
  expect(line, `frame has a data line: ${frame}`).toBeDefined();
  return JSON.parse(line ?? '');
}

describe('SSE frame encoding', () => {
  it('keeps `type` in the data payload so contract schemas parse it', () => {
    const events: SseEvent[] = [
      { type: 'invalidate', keys: ['tasks'], origin: 'client-1' },
      { type: 'timer', taskId: newId(), startAt: 1_700_000_000_000 },
      { type: 'timer', taskId: null, startAt: null },
      {
        type: 'notification',
        notification: {
          id: newId(),
          kind: 'reminder',
          title: 'QAN3-sse',
          body: 'Starts in 1m',
          itemKind: 'task',
          itemId: newId(),
          occurrenceKey: null,
          createdAt: 1_700_000_000_000,
          readAt: null,
        },
      },
    ];
    for (const event of events) {
      const frame = encodeEvent(event);
      expect(frame).toContain(`event: ${event.type}`);
      const data = parseFrame(frame);
      const parsed = SseEventSchema.safeParse(data);
      expect(parsed.success, `data parses for ${event.type}: ${frame}`).toBe(true);
      expect(parsed.data).toEqual(event);
    }
  });

  it('emits a heartbeat comment', () => {
    expect(encodeHeartbeat()).toBe(': ping\n\n');
  });
});

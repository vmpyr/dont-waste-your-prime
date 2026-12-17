import { afterEach, describe, expect, it } from 'vitest';
import {
  MAX_FILES_PER_USER,
  pendingIcsCount,
  storeIcsFile,
  takeIcsFile,
} from '../../src/services/ics/fileStore.ts';

const taken = new Set<string>();

afterEach(() => {
  // Single-use entries: clean up whatever the test did not consume.
  for (const id of taken) takeIcsFile(id, '*');
  taken.clear();
});

describe('ICS upload file store', () => {
  it('binds entries to the uploading user', () => {
    const id = storeIcsFile('BEGIN:VCALENDAR', 'user-a');
    expect(id).not.toBeNull();
    taken.add(id as string);
    expect(takeIcsFile(id as string, 'user-b')).toBeNull();
    expect(takeIcsFile(id as string, 'user-a')).toBe('BEGIN:VCALENDAR');
  });

  it('is single-use and rejects unknown ids', () => {
    const id = storeIcsFile('x', 'user-a') as string;
    taken.add(id);
    expect(takeIcsFile(id, 'user-a')).toBe('x');
    expect(takeIcsFile(id, 'user-a')).toBeNull();
    expect(takeIcsFile('nope', 'user-a')).toBeNull();
  });

  it('caps pending files per user and frees capacity on take', () => {
    const ids: string[] = [];
    for (let i = 0; i < MAX_FILES_PER_USER; i++) {
      const id = storeIcsFile(`file-${i}`, 'user-a');
      expect(id).not.toBeNull();
      ids.push(id as string);
    }
    // The per-user cap is reached.
    expect(storeIcsFile('overflow', 'user-a')).toBeNull();
    // Another user is unaffected.
    const bId = storeIcsFile('b-file', 'user-b');
    expect(bId).not.toBeNull();
    taken.add(bId as string);
    // Taking one file frees a slot for user-a.
    expect(takeIcsFile(ids[0] as string, 'user-a')).toBe('file-0');
    const again = storeIcsFile('after-take', 'user-a');
    expect(again).not.toBeNull();
    taken.add(again as string);
    for (const id of ids.slice(1)) taken.add(id);
    expect(pendingIcsCount('user-a')).toBeLessThanOrEqual(MAX_FILES_PER_USER);
  });
});

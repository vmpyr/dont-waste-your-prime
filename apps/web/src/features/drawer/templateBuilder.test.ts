// Tests: note-template builder pure helpers — add / move / remove / update
// and default field shapes.
import { describe, expect, it } from 'vitest';
import type { TemplateField } from '@prime/contracts';
import { addField, moveField, removeField, updateField } from './template.ts';

const fields: TemplateField[] = [
  { id: 'a', label: 'Chapter', type: 'text' },
  { id: 'b', label: 'Problems', type: 'number', unit: 'problems' },
  { id: 'c', label: 'Difficulty', type: 'rating' },
];

describe('template builder helpers', () => {
  it('adds a field with the right default shape', () => {
    const text = addField([], 'text');
    expect(text[0]).toMatchObject({ type: 'text', label: '', required: false });

    const multi = addField([], 'multi_select');
    expect(multi[0]).toMatchObject({ type: 'multi_select', options: [''] });

    const number = addField([], 'number');
    expect(number[0]).toMatchObject({ type: 'number', unit: '' });
  });

  it('moves a field up and down', () => {
    expect(moveField(fields, 1, -1).map((f) => f.id)).toEqual(['b', 'a', 'c']);
    expect(moveField(fields, 0, 1).map((f) => f.id)).toEqual(['b', 'a', 'c']);
    // Clamped at the edges.
    expect(moveField(fields, 0, -1)).toEqual(fields);
    expect(moveField(fields, 2, 1)).toEqual(fields);
  });

  it('removes a field by index', () => {
    expect(removeField(fields, 1).map((f) => f.id)).toEqual(['a', 'c']);
  });

  it('updates a field in place', () => {
    const next = updateField(fields, 0, { label: 'Ch.' });
    expect(next[0]?.label).toBe('Ch.');
    expect(next[1]?.id).toBe('b'); // untouched
  });

  it('keeps ids stable across reorders', () => {
    const next = moveField(fields, 2, -1);
    expect(next.map((f) => f.id)).toEqual(['a', 'c', 'b']);
  });
});

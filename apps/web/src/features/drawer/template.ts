// Pure note-template helpers (testable; used by the template builder).
import { newId, type TemplateField } from '@prime/contracts';

export type TemplateFieldType = TemplateField['type'];

export function addField(fields: TemplateField[], type: TemplateFieldType): TemplateField[] {
  return [...fields, defaultField(type)];
}

export function removeField(fields: TemplateField[], index: number): TemplateField[] {
  return fields.filter((_, i) => i !== index);
}

export function moveField(fields: TemplateField[], index: number, dir: -1 | 1): TemplateField[] {
  const target = index + dir;
  if (target < 0 || target >= fields.length) return fields;
  const next = [...fields];
  const [item] = next.splice(index, 1);
  if (item) next.splice(target, 0, item);
  return next;
}

export function updateField(fields: TemplateField[], index: number, patch: Partial<TemplateField>): TemplateField[] {
  return fields.map((f, i) => (i === index ? ({ ...f, ...patch } as TemplateField) : f));
}

function defaultField(type: TemplateFieldType): TemplateField {
  const base = { id: newId(), label: '', required: false };
  switch (type) {
    case 'text':
    case 'long_text':
    case 'checkbox':
    case 'rating':
    case 'duration':
      return { ...base, type };
    case 'number':
      return { ...base, type, unit: '' };
    case 'select':
    case 'multi_select':
      return { ...base, type, options: [''] };
    default:
      throw new Error(`unknown template field type: ${type as string}`);
  }
}

export { newId };

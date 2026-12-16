import { z } from 'zod';

const templateFieldBase = { id: z.string(), label: z.string(), required: z.boolean().optional() };

// Routine note-template fields.
export const TemplateFieldSchema = z.discriminatedUnion('type', [
  z.object({ ...templateFieldBase, type: z.literal('text') }),
  z.object({ ...templateFieldBase, type: z.literal('long_text') }),
  z.object({ ...templateFieldBase, type: z.literal('number'), unit: z.string().optional() }),
  z.object({ ...templateFieldBase, type: z.literal('select'), options: z.array(z.string()).min(1) }),
  z.object({ ...templateFieldBase, type: z.literal('multi_select'), options: z.array(z.string()).min(1) }),
  z.object({ ...templateFieldBase, type: z.literal('checkbox') }),
  z.object({ ...templateFieldBase, type: z.literal('rating') }),
  z.object({ ...templateFieldBase, type: z.literal('duration') }),
]);
export type TemplateField = z.infer<typeof TemplateFieldSchema>;

// Values keyed by field id; type varies per field type.
export const TemplateValuesSchema = z.record(z.string(), z.unknown());
export type TemplateValues = z.infer<typeof TemplateValuesSchema>;
